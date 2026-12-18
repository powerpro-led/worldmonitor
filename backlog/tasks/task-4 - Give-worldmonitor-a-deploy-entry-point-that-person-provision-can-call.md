---
id: TASK-4
title: Give worldmonitor a deploy entry point that person-provision can call
status: To Do
assignee: []
created_date: '2026-12-18T12:38:00Z'
updated_date: '2026-12-18T12:40:00Z'
labels:
  - decision-54
milestone: m-0
dependencies:
  - TASK-2
  - TASK-3
ordinal: 4000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
worldmonitor's only deploy entry point today is `.github/workflows/deploy-org.reusable.yml`:

- it is `workflow_call` only;
- its single caller is org-provisioning's `provision-org.yml`;
- it expects a per-org GitHub Environment (`mosiq`/`biovita`) and a cloud Supabase project ref.

Under decision-1, personal deploys go through person-provision. Today person-provision has workstation-run scripts with per-member env files (`.env.<name>`) and nothing for worldmonitor. Cloud is dormant until the platform's batch 3, so the first target is a local, personal install on worldmonitor's own stack, with cloud later.

The deploy secrets org-provisioning's biovita/mosiq Environments held can't be read back. The local `.env.biovita`/`.env.mosiq` in org-provisioning are the copies, and most of them point at resources deleted on 2026-12-18.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The contract (inputs, required secrets and env, what gets deployed) is agreed with the person-provision session and written down in this repo
- [ ] #2 This repo exposes the entry point; person-provision adds its own caller (this repo does not edit person-provision)
- [ ] #3 A local personal install runs end to end through the entry point against worldmonitor's own stack
- [ ] #4 The list of secrets the entry point needs says which ones are still live and which pointed at deleted resources
<!-- AC:END -->
