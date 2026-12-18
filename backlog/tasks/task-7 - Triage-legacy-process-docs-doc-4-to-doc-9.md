---
id: TASK-7
title: Triage legacy process docs (doc-4 to doc-9)
status: To Do
assignee: []
created_date: '2026-12-18T12:38:00Z'
updated_date: '2026-12-18T12:40:00Z'
labels:
  - cleanup
dependencies: []
ordinal: 7000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
On 2026-12-18 the root process docs moved verbatim into backlog when Backlog.md was set up:

- doc-4: PLATFORM_ARCHITECTURE.md (2.5k lines);
- doc-5: CROSS_ORG_SHARED_DATA_PROPOSAL.md;
- doc-6: TASKS.md (8.3k lines);
- doc-7: LOCAL_APP_INITIATIVE.md;
- doc-8: ORG_PROVISIONING_BRIDGE_HANDOFF.md;
- doc-9: consumer-prices-core/plans/scraper-stability.md.

They mix done work, superseded designs (much of it the multi-tenant model decision-1 retires) and still-open items. By the process rules in doc-3, open work belongs in tasks, pitfalls in doc-1 and decisions in backlog decisions, and a superseded doc is deleted once its value has been extracted. About 110 code comments now cite these docs as "backlog doc-N (was X.md)". A doc stays while comments cite it.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Every still-open item in doc-4 to doc-9 is either a backlog task or explicitly dropped, with a reason
- [ ] #2 Durable pitfalls are in doc-1 and still-relevant decisions are backlog decisions
- [ ] #3 Docs with nothing left are deleted, and code comments citing them are rewritten or removed in the same commit
<!-- AC:END -->
