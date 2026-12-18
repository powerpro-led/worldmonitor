---
id: TASK-5
title: Tell org-provisioning it can trim worldmonitor from its local stack
status: To Do
assignee: []
created_date: '2026-12-18T12:38:00Z'
updated_date: '2026-12-18T12:43:00Z'
labels:
  - decision-54
  - coordination
milestone: m-0
dependencies:
  - TASK-2
  - TASK-3
ordinal: 5000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Phase 2 of org-provisioning/docs/PRODUCTIZATION_ASSESSMENT_2026-12-18.md waits for worldmonitor's confirmation. org-provisioning will then:

- trim steps 2 and 4 of bootstrap-local-stack.sh;
- remove worldmonitor's redirect URLs and S3 notes from its config.toml;
- drop the worldmonitor migration and run `supabase migration repair --status reverted 20260907000000`;
- drop the Kong patch;
- drop the `worldmonitor`/`consumer_prices` schemas and the `dev-operator@example.test` user from the shared DB.

Any worldmonitor data on that shared DB that is worth keeping must be on worldmonitor's own stack first.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Checked that nothing worldmonitor still needs lives only on the shared stack (data, users, edge functions)
- [ ] #2 org-provisioning-77 (or its successor session) told it can proceed, with the list of what can go
- [ ] #3 After its re-bootstrap, worldmonitor still runs on its own stack
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-18: org-provisioning-77 acked. Its TASK-1 (local trim, with the drop list above) is blocked on this task's go message.
<!-- SECTION:NOTES:END -->
