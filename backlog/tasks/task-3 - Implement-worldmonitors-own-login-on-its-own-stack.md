---
id: TASK-3
title: Implement worldmonitor's own login on its own stack
status: To Do
assignee: []
created_date: '2026-12-18T12:38:00Z'
labels:
  - decision-54
milestone: m-0
dependencies:
  - TASK-1
  - TASK-2
ordinal: 3000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Carries out the login decided in TASK-1 on the stack from TASK-2, so worldmonitor no longer depends on org-provisioning's github-identity-bridge or its auth config. org-provisioning's supabase/config.toml currently holds worldmonitor's redirect URLs (:46123, :46124); those must exist on worldmonitor's own stack before org-provisioning removes them.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Browser dashboard, VS Code panel and the worldmonitor-local CLI login all sign in against worldmonitor's own stack
- [ ] #2 No code path calls org-provisioning's bridge issuer or relies on its auth config
- [ ] #3 The redirect URLs worldmonitor needs are configured in this repo
- [ ] #4 Auth tests updated (tests/admin-panel-cloud-gate.test.mjs and the auth-provider tests)
<!-- AC:END -->
