# Document runs

For the chief, in a run whose result is a document. Everything in `SKILL.md` holds except what this file changes: steps 1 and 2 stay, with the sources gathered first; steps 3 to 5 become "The spec" and "The result" below, with no gate and no builders; steps 6 and 7 are done as written here. The owner is needed for the org, the calls and the verdict, and for sources only they can give.

## Files and git
All in `docs/specs/`, in the repo or, without one, in the current folder:

| File | What |
|---|---|
| `<slug>.md` | the spec, with `Run: document` under its `Status:` (`what`, `spec`, `qa`, `done`) |
| `<slug>.decisions.md` | the decision record |
| `<slug>.sources/index.md` | the list of sources; copies are beside it |
| `<slug>.result.md` | the result |
| `<slug>.check.md` | QA's report |

- **In a repo:** commit on `org/<slug>` (or the session's working branch): the spec, the record, the index, the copies outside `private/` and the result before QA; the check file after it. Name the files you add; never `git add -A` or `git add -f`. There is no `qa/` branch.
- **Without a repo:** the same files, no branches, no commits, no `git init`. Run the plugin's scripts from the folder the chat started in, always the same one: the timer finds the run by it.

## Sources, before the leads start
1. Gather what the brief points to, and only that: local files, web pages, and what the chat's connectors reach (look for connector tools before you say there are none). Ask before you search the owner's mail, files or tickets wider than the brief does.
2. Give each source an id, `S1`, `S2`... that never changes. A local text file or image stays where it is and is listed by its path. Save everything else in `docs/specs/<slug>.sources/` as `S<n>-<short-name>.md` (or `.png`, `.csv`), with its origin, its own date and the date you saved it at the top. Copy the passages that matter word for word: a fetch tool may return a summary, so ask for the exact text or download the page. Leave out passwords, keys and personal details the work does not need.
3. **Private copies.** A copy from a connector, from a page behind a login or from a file outside the repo goes in `docs/specs/<slug>.sources/private/`. Create that folder first, with a `.gitignore` in it holding the one line `*`. In a repo, if there are any, add a call to the first round: keep the copies out of git (your pick), or commit them; and say in it that the index names these sources and the result and QA's report quote them. Until the owner agrees, they stay out, and nothing that names or quotes them is committed.
4. Write the index: `| Id | File | Origin | Its date | Saved | Whole or extract |`, then `## Could not open`, one line each with the reason. Tell the owner what you could not open in one line; wait for it only if the run cannot do without it.
5. Give the leads the index and the paths (step 2, job 1). Tell them, and QA, to search `private/` one file at a time by its full name: a search over a folder that git ignores finds nothing and says so without a warning.
6. When the leads return, check their claims against the sources as step 2 says. If the result will use a page a lead found, save it as a source too.

## A UI or UX review
Work from the real screens, never from the code or a description alone.
1. If the chat has a browser tool, take the screenshots yourself: each screen in the brief, in each state you can reach (empty, loading, error, long text, many items, no permission) and at phone and desktop widths, plus any other device the brief or the sources mention. Save each as a file, one source per screenshot, with its address, state and width in the index. Do not sign in, submit, buy or delete anything without the owner's OK.
2. Otherwise, or if the tool cannot save a file, ask the owner for the screenshots before the leads start: list the screens and states you need in one short post.
3. Each finding has a stable id (`F1`...), and names: the screen and state with its source id, the problem, who it affects, its severity and a proposed fix. Severity: **blocker** (a user cannot finish the task, or loses data or money), **major** (many are slowed, misled or shut out), **minor** (the rest). Order by severity.
4. Every screen or state nobody saw goes under `## Not reviewed`, by name.

## The spec (no owner)
Set `Status: spec`. In the layout of `spec-format.md`, only these: `## Brief` (the owner's words; leave out anything private), Purpose, Customer value, Spec, Assumptions, Out of scope. The statements say what the result must do:
- **Every call the result must follow is a statement**, whoever made it, with its number at the end: `s4 The result must limit exports to 10,000 rows. (C3)`. QA never sees the decision record, so a call that is not here is not checked. State the call only: no reason, no rejected option, nothing on how the work went.
- Every part of the brief is covered by a statement.
- Always: every claim names its source; every requirement or finding has the parts its kind needs (below, or above for a UI review); no two parts contradict each other; what was not opened or not reviewed is listed.

## The result
1. **Distinct areas:** start every lead at once (`agent-org:lead`, job 4) with the spec, the record, its specialty and `adjust:` lines, the section it drafts, and the paths of the sources. Each returns its section as text. **One area:** write it yourself from the leads' views.
2. Merge the sections into `docs/specs/<slug>.result.md` in one voice: one term for one thing, nothing said twice, the reader's most important point first. Where two sections disagree, settle it from the sources and the calls; if they do not settle it, it is a call for the owner. A draft that is weak goes back to its lead once, with what is wrong.
3. **Requirements** have ids `R1`, `R2`..., given once at the merge and never changed or reused; a dropped one stays, struck through. Each is one sentence with "must", an observable result with its number or exact value, how it is checked, and its trace: `[S2, section 3]` or `[C4]`. One that rests on neither is a call for the owner or an open question, not a requirement.
4. Every other claim carries its trace in the same form. End with `## Open questions` (only those whose answer would change the document, the most important first), `## Not reviewed` (for a UI review), `## Decisions` (each call the document traces to, in one line: the call only, no reason) and `## Sources` (each id used, its origin and date, and what could not be opened).
5. Before QA, check that every trace leads to a passage that says it, and that every statement of the spec is met. Set `Status: qa`, and commit if there is a repo.

## QA (replaces step 6)
Start one fresh `agent-org:qa-document` (not `agent-org:qa`; its file sets its model too). Give it only: QA's specialty, the paths of the spec, the result, the index and each source, and the path of the check file. Nothing else: no decision record, no account of how the work went, no claim that anything passes.

It reports pass, fail or could not check for each statement, and its findings. Fix what fails in the result yourself; what is wrong in a lead's area beyond its wording goes to a fresh lead (job 4). Then start a new `agent-org:qa-document` with the same paths, which keeps the criteria in the check file and checks everything again. At most two fix rounds; what still fails goes to the owner as it is. Fix the result, never a statement: a call you have to make while fixing is recorded, added to the spec as a new statement and named in the verdict. Never change QA's criteria or results either: if you think QA is wrong, say so in the verdict.

## The verdict (replaces step 7's block)
Stop the timer as in step 7, then show:

```
<Document>: <what it says, in at most three lines>
Result: docs/specs/<slug>.result.md
QA: <n> of <m> statements pass. <Fails, by id and in a few words each, or "none">. <Could not check: ids and why, or nothing.>
Open calls: <calls you made that the owner may want to revisit, and open questions; or "none">
Not opened or not reviewed: <or "nothing">
<In a repo:> Branch: org/<slug>. Left for you: review, merge.
Your time: <active> active (<raw> elapsed).
Did it deliver the value: yes, partly or no, and why?
```

Write the owner's answer, the totals and the open calls at the end of the check file, set `Status: done`, and commit if there is a repo. If the owner then wants it built, that is a build: go to step 3 of `SKILL.md` with the calls already made. It needs git.
