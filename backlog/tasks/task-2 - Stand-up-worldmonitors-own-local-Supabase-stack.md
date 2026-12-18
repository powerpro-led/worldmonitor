---
id: TASK-2
title: Stand up worldmonitor's own local Supabase stack
status: To Do
assignee: []
created_date: '2026-12-18T12:38:00Z'
labels:
  - decision-54
milestone: m-0
dependencies: []
ordinal: 2000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
worldmonitor runs on org-provisioning's shared local Supabase stack: `supabase/config.toml` has `project_id = "org-provisioning"` and port 54321. org-provisioning bootstraps worldmonitor's pieces into it: step 2 (the worldmonitor schema migration) and step 4 (consumer-prices-core's `consumer_prices` schema) of its `scripts/bootstrap-local-stack.sh`, plus the `local-config` edge function that owns the edge runtime and forces a Kong patch there. org-provisioning cannot trim any of this until worldmonitor runs on a stack of its own (decision-1).
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 This repo's supabase/config.toml has its own project_id and ports that do not collide with org-provisioning's 543xx or sample-org-b's 553xx
- [ ] #2 One documented command brings up the stack from this repo with the worldmonitor and consumer_prices schemas, the local-config function and a local dev user
- [ ] #3 Dashboard, worldmonitor-local service and VS Code extension run against it with org-provisioning's stack stopped
- [ ] #4 The local env files point at the new stack and nothing in the repo assumes project_id org-provisioning
<!-- AC:END -->
