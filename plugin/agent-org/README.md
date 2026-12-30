# Agent Org

Run a feature through an org of expert agents, from a rough brief to a checked result, in one Claude Code chat. The result can also be a document: a spec, requirements, an analysis of requirements, a UI review, a decision.

You pick an org: two to four leads, each an expert in one field, and a QA. The leads look at your brief in parallel; a chief (your main chat) checks their claims against the code and brings you the decisions that are yours, as numbered calls with each lead's view in one line. The leads write the spec, you approve it on one screen, builders build it on branches, an independent QA that knows nothing about the build checks it, and you get a verdict with the minutes you actually spent.

For a feature, you are needed five times: to pick the org, to make the calls, at the gate, for a first look at the build, and for the verdict. Nothing is merged for you.

## Install
An install on your computer and one on your Claude account are separate, so pick the one for where you work, or do both.

**On your computer**, for the terminal and local sessions in the desktop app's Code tab. In Claude Code:
```
/plugin marketplace add spz0git/agent-org
/plugin install agent-org@agent-org
```

**On your Claude account**, for Claude Code on the web and cloud sessions in the desktop app:
1. Open [claude.ai/customize/plugins](https://claude.ai/customize/plugins).
2. Choose **Add > Add marketplace** and enter `spz0git/agent-org`.
3. Install **Agent Org** from it.

Do this once for each account you use. The commands above do not add the plugin to your account.

Either way, start a new chat so it loads. It does not work in a regular Claude chat, which does not run the plugin's agents. Cowork uses the plugins on your account, but Agent Org has not been tested there.

Needs `node` (18 or later) on the PATH, for the plugin's two small scripts.

## Your first feature
Open Claude Code in the git repo you want to work on, on a clean branch, and type:
```
/agent-org:org add a dark mode toggle to the settings page
```
Plugin commands always carry the plugin's name, so the command is `/agent-org:org`. The first thing you see is always the choice of org, before any work on the brief. With no saved org that fits, the chief proposes one from the library (a lens, the leads and QA) as a short table; say "go", or change it by talking ("add a security engineer", "drop the designer"). From there:

1. **The "what"**: you answer the numbered calls ("1a, 2 yours, 3: neither, keep it local"). Repeat until the goal, the value and the scope are clear.
2. **Spec**: the leads write it to `docs/specs/<slug>.md`, without you.
3. **Gate**: one screen with the goal, the value, your calls, what is out of scope and the chief's cost expectation. Reply "go".
4. **Build**: one builder per area, each on its own branch. The area you can see builds a thin slice first and you get an early look; your comments become calls.
5. **QA**: a fresh agent writes its own scenarios from the spec, on `qa/<slug>`, and reports pass, fail or could not check per statement.
6. **Verdict**: how many statements pass, open calls, branches, your active minutes, and one question: did it deliver the value?

Review and merge are yours. Save an org you like ("save this org") and name it first next time to skip the choice: `/agent-org:org web-app add CSV export`.

## Your first document
When the result is a text and not code, open Claude Code in any folder (it does not need to be a git repo) and type, for example:
```
/agent-org:org write the requirements for the refund flow from notes/interviews.md and https://example.com/refund-policy
```
or `/agent-org:org review the UI of our sign-up screens`, or `/agent-org:org should we move to usage-based pricing?`. You pick the org as always; the chief says in one line that this is a document run. If your brief could mean a document or a build, it asks which. From there:

1. **Sources**: the chief gathers what the brief points to (files, web pages, and what the connectors in your chat reach) and saves what the team needs as local files with their origin and date. It tells you what it could not open. For a UI review it takes screenshots if your chat has a browser tool, and otherwise asks you for them.
2. **The "what"**: numbered calls, as for a feature.
3. **The document**: with no gate and no build, each lead drafts the section that is its own and the chief merges them into one text. Requirements have ids that do not change, can be tested, and trace to a source or to a call of yours. UI findings name the screen, the problem, who it affects, its severity and a fix; screens and states nobody saw are listed as not reviewed.
4. **QA**: a fresh agent that never sees the decision record checks the document against its spec and the sources, and reports pass, fail or could not check with the quoted passages. It looks for unsupported claims, contradictions, gaps against your brief, requirements no test could fail, and missing states and edge cases.
5. **Verdict**: what the document says in a few lines, its path, what QA found, and your active minutes.

All of it is in `docs/specs/`: `<slug>.md` (the spec), `.decisions.md`, `.sources/`, `.result.md` and `.check.md`. In a git repo the run commits them on `org/<slug>`; without one it only writes the files, and never runs `git init`. A run that builds code still needs git.

## The library: specialties and lenses
A **specialty** says what an expert knows (what it owns, answers for, refuses to ship, and what done means); the plugin's agents add the role (lead, builder, QA). A **lens** is a domain's first concerns, held by the chief. The plugin ships 24 specialties and 5 lenses:

- Software: full-stack engineer, mobile engineer, UI/UX designer, software QA engineer, end-to-end quality engineer, security and privacy engineer, real-time engineer.
- Product and research: product manager, requirements analyst, user researcher.
- Data and AI: data engineer, data scientist, ML/AI engineer, agent systems engineer.
- Robotics: systems, autonomy, simulation, full-stack and validation engineers.
- Trading: quantitative researcher, trading systems engineer.
- Writing and people: technical writer, visual educator, engineering manager expert.
- Lenses: software products, AI and agent systems, robotics, trading and investment, coaching and management.

Ask for "show specialists" in a run to see them all with one line each.

**Adding your own.** Describe the expert you need in the chat ("add a payments engineer who is strict on idempotency"); the chief writes it in the library's style, shows it, and on your OK saves it. Or write the file yourself; `org-format.md` has the layout and the rules (120 to 200 words, six set parts, no level words). The library has three layers, and the more specific wins on a clash of ids:

| Layer | Where | Notes |
|---|---|---|
| This repo | `.claude/orgs/` (orgs), `.claude/orgs/jobs/`, `.claude/orgs/lenses/` | Commit it to share with the repo's team. |
| Yours | `~/.claude/agent-org/orgs/`, `jobs/`, `lenses/` | Used in every repo; plugin updates never touch it. |
| The plugin | `library/jobs/`, `library/lenses/` | Replaced on update. |

## What the plugin runs, sends and fetches
**The plugin's scripts send and fetch nothing.** They use only Node's built-in modules, with no packages, and the plugin has no MCP servers. The agents do fetch, with your Claude Code's own tools and under its permission settings:
- **Leads** can search the web and fetch pages, in any run. Search terms and addresses leave your machine; leads are told to put nothing private in them.
- **The chief**, in a document run, fetches the web pages your brief points to, reads through the connectors your chat has (for example a drive, a ticket tracker or a design tool) what the brief points to, and takes screenshots with a browser tool if there is one.
- **Copies** go in `docs/specs/<slug>.sources/`. Those from connectors, from pages behind a login and from files outside the repo go in its `private/` folder, which has a `.gitignore` that keeps it out of git; they are committed only if you agree. The document and QA's report may quote them: read both before you push.

The leads, builders and QA are ordinary Claude Code sub-agents, so their model calls go through your own Claude Code like any other chat, on your plan or API key.

What runs:
- `scripts/library.mjs`, when the chief lists, loads or saves orgs, specialties and lenses. It reads the three library layers above and writes only when you agree to save or import: into `~/.claude/agent-org/` (or `.claude/orgs/` in the repo for a repo org), plus a one-line marker `~/.claude/agent-org/.import-offered`.
- `scripts/minutes.mjs`, the timer, through two hooks (`Stop` and `UserPromptSubmit`). They run in every chat where the plugin is enabled, but each one only checks whether `~/.claude/agent-org/runs/active/<session-id>.json` exists and stops if it does not: outside an `/org` run they write nothing and print nothing.
- Both scripts run `git rev-parse --show-toplevel` to find the repo they are in. Nothing else is started.

What the timer writes, under `~/.claude/agent-org/runs/` (`AGENT_ORG_HOME` moves the folder):
- `active/<session-id>.json` while a run is open: the run's key and slug, the repo's path and the start time. It is removed when the run stops.
- `<repo>-<hash>-<slug>.jsonl`, one line per event: the run's start (time, slug, repo path, session id), each hand-back to you and each reply from you (the time and a **word count only**, never the text), and the stop. It stays after the run so a later chat can continue the count; delete it when you like.

What a run that builds changes in your repo: the spec, decision record and QA report in `docs/specs/`, and commits on local branches (`org/<slug>`, `org/<slug>-<area>`, `qa/<slug>`) made by the agents. Builders and QA run your repo's own commands (tests, builds, installs) under your Claude Code permission settings, and those commands fetch whatever they fetch. The chief never merges, never touches `main`, never pushes unless you ask for a pull request, and never bumps a version or publishes. A document run writes only the files in `docs/specs/` listed above.

## Models and spend
Leads, builders and QA run on Sonnet (`model: sonnet` in `agents/`); the chief is the model of your chat. Each fix round starts a fresh builder rather than resuming one, and QA stops at 100 steps with its report kept current. A feature with three leads starts about a dozen sub-agents (the leads twice, a builder per area plus the first slice, QA, and any fix rounds); the chief gives a cost expectation at the gate. A document run starts fewer (the leads once or twice, QA, and any fix rounds) and has no gate, so no cost expectation either. There are no caps: stop the chat to stop the run.

## Known limits
- The gate, never merging, and cost staying with you and the chief are instructions to the model, not enforced. What is enforced: leads have no editing and no connector tools, the document QA can write files but has no shell, web or connector tools, sub-agents run on Sonnet, and QA has a step limit.
- Leads do have a shell, to read history and measure. That they change nothing with it, and that the document QA writes only its check file, are instructions.
- The document QA compares the text with the sources it is given. It cannot tell whether a source is itself true or up to date, and a source saved as an extract is only as good as the extract.
- A UI review covers what the screenshots show: not motion, keyboard or screen-reader use, or speed, unless you give evidence of them. Some browser tools cannot save a screenshot to a file; the chief then asks you for it.
- Web pages can refuse to be fetched, and each new site may ask for your permission, depending on your settings. While a lead waits for that answer, so does the run.
- Without git there is no history: a document run leaves only the latest version of each file.
- The timer counts the words of each turn's last message, not text earlier in the same turn, and does not count the verdict's own reading time.
- Prompts that begin with a tag (a background agent's report, another session's message) are not counted as your replies.

## Files
- `skills/org/SKILL.md`: the flow; your main chat is the chief.
- `agents/lead.md`, `agents/builder.md`, `agents/qa.md`, `agents/qa-document.md`: the sub-agents.
- `document-runs.md`: what the chief does differently when the result is a document; read only in those runs.
- `org-format.md`: org files, the library's layers, how to write a specialty. `spec-format.md`: the spec, the decision record, the QA report.
- `library/`: the specialties and lenses. `scripts/`: the two scripts and a small YAML reader. `hooks/hooks.json`: the timer's hooks.

## License
MIT. See `LICENSE`.
