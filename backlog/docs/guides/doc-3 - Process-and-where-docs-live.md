---
id: doc-3
title: Process and where docs live
type: guide
created_date: '2026-12-18T12:35:00Z'
updated_date: '2026-12-18T12:38:00Z'
---
Read this first in a new session. Adapted from the platform repo's doc-100 on 2026-12-18.

## What to read first

1. **What is being worked on:** `backlog task list --plain`, or `backlog task list -m m-0 --plain` for the move out of org-provisioning. Tasks, dependencies and unfinished work live there.
2. **Work in progress:** `backlog doc view doc-2 --plain`, the one handoff doc. It is empty when nothing is half done.
3. **Pitfalls and conventions:** `backlog doc view doc-1 --plain`.
4. **Decisions and rejected approaches:** `backlog decision list --plain`. A `proposed` decision is waiting for the user.
5. **The code itself:** `AGENTS.md`, `ARCHITECTURE.md` and `CONCEPTS.md` in the repo root describe the current code.

## Where things go

| Content | Where | How it changes |
| --- | --- | --- |
| Tasks, dependencies, leftovers | `backlog/tasks`, `drafts`, `milestones` | `backlog task ...` |
| Designs: the overall approach and why | `backlog/docs/designs` | `backlog doc create ... -p designs`, then `backlog doc update` |
| Plans: steps, checks, implementation notes | `backlog/docs/plans` | `backlog doc create ... -p plans`, then `backlog doc update` |
| Half-done work | `backlog/docs/handoff` (doc-2) | Rewritten whole at the end of a session |
| Single decisions and rejected approaches | `backlog/decisions` | `backlog decision create`; the CLI cannot set the body, so fill in Context / Decision / Consequences in the file |
| Pitfalls, conventions, guides | `backlog/docs/guides` | `backlog doc update` |
| Superseded or finished | Not archived: deleted | History stays in git: `git show <commit>:<path>` |
| Description of the current code | `AGENTS.md`, `ARCHITECTURE.md`, `CONCEPTS.md`, `README.md` | Written after checking the code |

## Rules

1. When a step is done, update its task in the same commit.
2. Unfinished work is a task, not a paragraph in a doc. Each thing is written in one place.
3. A new design or plan: `backlog doc create "Title" -t specification -p plans` (or `-p designs`), then `backlog doc update <id> --content`. Tasks point at it with `--doc`.
4. A new decision or a rejected approach gets a decision record with its reasons. Do not repeat what a design already says.
5. A superseded or finished doc is deleted, not archived: first extract its value (decisions, pitfalls, tasks), turn references into plain text, and delete it in the same commit. A doc cited from code comments is current; to delete it, change the comments first.
6. Docs describing the code are checked against the code before they are written. No process notes, handoffs or plans in them.
7. Only one handoff doc (doc-2). It is rewritten each session, with "New session starts here" first.
8. No process documents (handoffs, plans, trackers, notes for an agent) in the repo root or next to code.
9. Done tasks are archived after acceptance (`backlog task archive`). The board holds only To Do and In Progress.
10. `docs/plans/` is not used. Plans are backlog docs.

## Legacy documents

On 2026-12-18 the root process docs moved verbatim into backlog: doc-4 (PLATFORM_ARCHITECTURE.md), doc-5 (CROSS_ORG_SHARED_DATA_PROPOSAL.md), doc-6 (TASKS.md), doc-7 (LOCAL_APP_INITIATIVE.md), doc-8 (ORG_PROVISIONING_BRIDGE_HANDOFF.md) and doc-9 (consumer-prices-core/plans/scraper-stability.md).

Code comments cite them as `backlog doc-N (was X.md)`. Applied SQL migrations and the `deploy-data-shared.yml` workflow name were left with the old file names on purpose: migrations are history, and the workflow name shows in the GitHub UI.

These docs are not re-checked. Triage is TASK-7.
