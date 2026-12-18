---
id: TASK-6
title: Remove dead per-org and GCP deploy config
status: To Do
assignee: []
created_date: '2026-12-18T12:38:00Z'
updated_date: '2026-12-18T12:43:00Z'
labels:
  - decision-54
  - cleanup
milestone: m-0
dependencies:
  - TASK-4
ordinal: 6000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The per-org/multi-tenant deploy machinery targets resources deleted on 2026-12-18: the GCP projects apps-453107, biovita-508205 and mosiq-508205, and the cloud Supabase projects for biovita and mosiq. Once TASK-4 has replaced the entry point, the config is dead weight and misleads anyone reading it.

Known files: nitric.gcp.yaml, nitric.ais-shared.yaml, nitric.data-shared.yaml, deploy/shared/, docker-compose.data-shared.yml, scripts/generate-nitric-org-stack.mjs (and its test), .github/workflows/{deploy-org.reusable,deploy-ais-shared,deploy-data-shared,nitric-deploy}.yml, and the org-stack parts of gcp/scheduler/main.ts and gcp/api/main.ts.

org-provisioning also asked whether worldmonitor wants its three ops scripts: ais-relay-toggle.sh, biovita-scheduler-toggle.sh and check-org-secrets.sh. Their targets are gone.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Each listed file is either removed or rewritten for the person-provision model, with tests and typecheck passing
- [ ] #2 No reference to apps-453107, biovita-508205 or mosiq-508205 remains outside the legacy docs
- [ ] #3 org-provisioning told whether to hand over or delete its three worldmonitor ops scripts
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-18: org-provisioning's TASK-2 (registry/workflow/docs) removes ais-relay-toggle.sh, biovita-scheduler-toggle.sh and check-org-secrets.sh once this task confirms 'delete, don't hand over'. apps-453107 and biovita-508205 were deleted 2026-12-18 (mosiq-508205 was already pending deletion), so this config cannot be deployed anywhere.
<!-- SECTION:NOTES:END -->
