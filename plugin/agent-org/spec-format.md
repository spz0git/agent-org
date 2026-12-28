# The run's files

All three go in `docs/specs/` on the run's branch; a document run adds its result and its sources (`document-runs.md`), and needs no branch where there is no repo. The owner reads none of them in full: the chief shows the gate and the verdict.

## The spec: `<slug>.md`
Leads, builders and QA read all of it except the last section.

```markdown
# <Feature name>
Status: what | spec | build | qa | done
Org: <org name>

## Purpose
The goal in one sentence.

## Customer value
Who it is for and what changes for them. Two or three sentences.

## Spec
- s1 [autonomy] The robot must stop at least 0.5 m before a sensed person. — verified by: test
- s2 [explainer] The panel must show why the robot stopped within 1 s. — verified by: the acceptance check
- s3 [autonomy, explainer] ...

## Assumptions
What the chief assumed, one per line. The owner's calls are in the decision record, not here.

## Out of scope
What this feature does not do, one per line.

## Requirements by area
### Autonomy
**s1**
- r1 The stop distance must be ... — verified by: test
- r2 ...
Details for the builder: files, exact numbers with units, formulas, test names. One per line.

## Interfaces between areas
What crosses from one area to another, with units, frames and types, and which area owes it.

## Build order
Only where one area needs another's interface first.

## For the owner only: cost and time
The chief's expectation and what it rests on. Leads, builders and QA: ignore this section.
```

How to write a statement or a requirement:
- One checkable sentence with "must", the observable result and its number or exact value.
- It ends with how it is verified: ` — verified by: ` test, the acceptance check, or review.
- No longer than about 30 words. No "fast", "robust", "user-friendly", "appropriate" or "as needed" without a number.
- Statement ids (`s1`...) never change. A dropped statement keeps its number, struck through.

## The decision record: `<slug>.decisions.md`
Every call of the "what" session, and the chief's own calls, one line each, in order:

```markdown
# Decisions: <feature>
C1 Use the existing three.js scene, not a new canvas. Why: one renderer to keep (owner). Rejected: new canvas (doubles the drawing code); WebGPU (not in Safari).
C2 ... Why: ... (chief). Rejected: ...
```

`(owner)` or `(chief)` says whose call it was; the build may add chief's calls, and the verdict lists them as open calls. Builders get this file unless the owner chose "spec only". QA never reads it.

## The check: `<slug>.check.md`
QA's; its layout is in the QA agent. After the verdict the chief adds the owner's answer to "did it deliver the value?", the owner's active and elapsed minutes, and the open calls.
