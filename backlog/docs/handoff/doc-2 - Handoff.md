---
id: doc-2
title: Handoff
type: other
created_date: '2026-12-18T12:35:00Z'
updated_date: '2026-12-18T12:47:00Z'
---
**2026-12-18. Backlog.md set up; the move out of org-provisioning (decision-1, platform decision-54) is planned as milestone m-0. No code changed apart from reference rewrites. PAUSED: the user is working on org-provisioning and platform first and will come back here much later.**

## New session starts here

0. Run `backlog instructions overview` and `git status --short`, then read doc-3 (rules) and doc-1 (pitfalls).
1. **Re-check before acting.** This was parked on 2026-12-18 while org-provisioning and platform did their decision-54 work first. Before starting:
   - Read the git logs and backlogs of `../org-provisioning` and `../platform`. Their plans may have changed what m-0 needs.
   - Check `../person-provision`: it had no worldmonitor support on 2026-12-18.
   - Confirm with the user that the order below still holds.
2. **Then TASK-1.** The user picks the login: native GitHub OAuth (recommended: it ends the two-user-ids problem) or worldmonitor's own bridge copy. Present both options before doing anything else. TASK-2 (own local Supabase stack, avoiding ports 543xx and 553xx) does not depend on it and can start in parallel.
3. Order after that:
   - TASK-3: login.
   - Then TASK-4 (deploy entry point for person-provision) and TASK-5 (the go message to org-provisioning).
   - Then TASK-6: remove dead GCP and per-org config.
   - TASK-7 (triage legacy docs doc-4 to doc-9) is independent.
4. **Other repos are not ours to edit.** org-provisioning, platform and person-provision each have their own session. Coordinate with SendMessage and find names with ListAgents.

## What is waiting on others

- The user: the login choice (TASK-1).
- org-provisioning (session org-provisioning-77 on 2026-12-18):
  - Its TASK-1 (local trim) waits for our TASK-5 go.
  - Its TASK-2 (registry, workflow, docs; deletes its three worldmonitor ops scripts) waits for our TASK-6 to confirm "delete, don't hand over".
  - It sends a heads-up before pushing deletions.
- person-provision has no worldmonitor support yet. Its session adds the caller in TASK-4.
- Cloud: none. The biovita and mosiq Supabase projects and the GCP projects apps-453107, biovita-508205 and mosiq-508205 were all deleted on 2026-12-18.
