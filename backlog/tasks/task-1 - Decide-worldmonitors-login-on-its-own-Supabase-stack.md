---
id: TASK-1
title: Decide worldmonitor's login on its own Supabase stack
status: To Do
assignee: []
created_date: '2026-12-18T12:38:00Z'
updated_date: '2026-12-18T12:40:00Z'
labels:
  - decision-54
  - needs-user
milestone: m-0
dependencies: []
documentation:
  - backlog/decisions (decision-1)
ordinal: 1000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
worldmonitor signs in through org-provisioning's github-identity-bridge today: `src/services/auth-provider.ts` uses `custom:github-bridge` to turn the GitHub token VS Code already holds into a Supabase session without a browser OAuth round trip. The bridge stays in org-provisioning because platform uses it, so worldmonitor's own stack needs its own login.

The options:

- (A) Native Supabase GitHub OAuth only. `worldmonitor-local login` already uses the plain `github` provider.
- (B) worldmonitor's own copy of the bridge edge function.

Known cost of the current mix: the same GitHub account maps to two Supabase user ids, `github` vs `custom:github-bridge` (confirmed live 2026-09-25; see the reconcile comment in auth-provider.ts). The assessment (org-provisioning/docs/PRODUCTIZATION_ASSESSMENT_2026-12-18.md, decision 0(c)) leaves the proposal to worldmonitor and the choice to the user.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Options A and B written up with their effect on the VS Code panel sign-in, the CLI login and the two-user-id problem
- [ ] #2 The user's choice is recorded as a backlog decision with its reasons
<!-- AC:END -->
