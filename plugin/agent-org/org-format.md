# Orgs, specialists and lenses

An org says who looks at the work, never how much they may spend: the chief's lens, two to four leads, QA, and what builders get by default.

## Three places, most specific first
| Layer | Orgs | Specialists | Lenses |
|---|---|---|---|
| This repo | `.claude/orgs/*.yaml` | `.claude/orgs/jobs/*.yaml` | `.claude/orgs/lenses/*.yaml` |
| The owner's own | `~/.claude/agent-org/orgs/` | `~/.claude/agent-org/jobs/` | `~/.claude/agent-org/lenses/` |
| The plugin | none | `library/jobs/` | `library/lenses/` |

On a clash of ids the more specific layer wins, and listings say where each entry lives. The owner's folder is used in every repo and never touched by plugin updates. `scripts/library.mjs` reads all three; save into the owner's folder only through it.

## An org file
```yaml
name: nav-3d-view
summary: One line on the kind of work this org is for.
chief:
  lens: robotics                    # a lens id, or {title, description}
  specialty: robot-systems-engineer # optional: a specialty id, or {title, description}
leads:
  - id: autonomy
    area: What this lead sees or owns, in one line.
    specialty: robot-autonomy-engineer  # an id, or {title, description}
    builder: robot-simulation-engineer  # optional: who builds this area; else the lead's specialty
    adjust:                             # optional: this org's changes to the specialty
      - Stricter on evidence: every claim about behaviour needs a recorded or simulated run.
  - id: explainer
    area: What the viewer sees and learns.
    specialty:
      title: Interactive 3D explainer designer
      description: |-
        Written in the library's style (below).
qa: robot-validation-engineer       # required: an id, or {title, description}
builders: a                         # optional: the gate's default; a (spec + decision record), b (spec only), c (both, compared)
```

Rules: ids are short, lowercase, with hyphens; not `owner`, `coordinator`, `all` or `everyone`. Two to four leads is normal: a lead exists because it sees the work in a way no other lead does. QA is required.

## Agent Org org files
A file with `agents:` and `teams:` loads as it is. Job titles and descriptions are used word for word; models, budgets, caps, tools, network, communication and run settings are ignored.
- The chief is the agent named by `peer`; its lens is `peerLens`, its specialty its `job`.
- Each team's lead, other than the chief, is a lead; its area is the team's name and mission (a mission starting "Fill in" is skipped). Its first member is its builder.
- An agent with `instructions: {file}` and no `job` uses that file's text.

What the method adds goes under one key, leaving the rest as it is:
```yaml
method:
  qa: software-qa-engineer          # an id, or {title, description}
  builders: a
  adjust:
    robot-autonomy-lead:
      - Stricter on evidence: ...
```

## Writing a specialist in the library's style
A specialty says what a field knows, never what the agent does in the org (lead, builder and QA are roles that the plugin's agents carry). A file:
```yaml
id: safety-engineer
title: Safety engineer
summary: At most 90 characters, what the field is and how it works
description: |-
  You own ... You answer for ...
  How it decides, in a few lines: what it checks first, what it measures, what it will not assume.
  You hand ...; you need ...
  Refuse to ship ...
  Done means ...
```
- 120 to 200 words; every agent pays for each one on every turn.
- It says all six: You own, You answer for, You hand, you need, Refuse to, Done means.
- No level words (staff, principal, senior, junior), no recruiting words, no tool or vendor names, nothing about assigning, reviewing others or escalating.

A lens is shorter (at most 120 words, usually 60 to 80): the domain's first concerns, laid over the chief. `id`, `title`, `summary` and `description`, nothing else.

Show the text to the owner before saving it; save it on their OK with `library.mjs save-job <file>` or `save-lens <file>`.
