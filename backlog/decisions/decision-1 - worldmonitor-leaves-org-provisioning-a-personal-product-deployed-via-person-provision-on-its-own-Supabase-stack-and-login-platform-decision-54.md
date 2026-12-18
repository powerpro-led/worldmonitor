---
id: decision-1
title: >-
  worldmonitor leaves org-provisioning: a personal product deployed via
  person-provision, on its own Supabase stack and login (platform decision-54)
date: '2026-12-18T12:37:00Z'
status: accepted
---
## Context

On 2026-12-18 the user decided to productize the platform for a public launch: platform decision-54, design page `platform/backlog/docs/designs/2026-12-18-productization.html`. Until then, worldmonitor was deployed per org through org-provisioning:

- `provision-org.yml` there called this repo's `.github/workflows/deploy-org.reusable.yml`, once per org, with that org's GitHub Environment secrets.
- Each org's worldmonitor schema lived in that org's Supabase project, which platform shared (platform doc-101).
- Login went through org-provisioning's `github-identity-bridge` (`custom:github-bridge`).
- The local dev stack was org-provisioning's: `supabase/config.toml` here still says `project_id = "org-provisioning"`.

The cloud side no longer exists:

- The Supabase projects for biovita (`ixuezudybhjptisexgxx`) and mosiq (`lntyjouahofgewtkmpyi`) were deleted on 2026-12-18.
- The GCP projects `apps-453107` and `biovita-508205` were deleted the same day; `mosiq-508205` was already pending deletion.
- Nothing in this repo had to be saved first (checked 2026-12-18): no GCS buckets of ours, the deploy secrets live in GitHub Environments, and local dev used local Supabase.

## Decision

- worldmonitor is personal productivity, not org productivity. It leaves org-provisioning.
- Personal deploys go through person-provision, the single repo for personal deploys. worldmonitor provides the entry point; person-provision owns the caller.
- worldmonitor gets its own Supabase stack and its own login. The identity bridge stays in org-provisioning, because platform uses it.
- platform doc-101 (worldmonitor sharing each org's Supabase project with platform) is obsolete.
- Order, as agreed in `org-provisioning/docs/PRODUCTIZATION_ASSESSMENT_2026-12-18.md`:
  1. worldmonitor builds its own stack, login and deploy path (milestone m-0).
  2. Only then does org-provisioning trim worldmonitor out, local first, then the registry and workflow, with a heads-up to worldmonitor before it pushes.
- worldmonitor does not change org-provisioning, platform or person-provision. Changes there go through their own sessions.

## Consequences

- There is no cloud data to migrate. Phase 4 of the assessment (inventory and dump of the biovita project) is moot.
- The per-org deploy contract no longer has a caller once org-provisioning removes its worldmonitor job. Affected here: `deploy-org.reusable.yml`, the per-org GitHub Environments it expects, the `mosiq`/`biovita` org names in code and docs, and the GCP/Nitric org-stack config (`nitric.gcp.yaml`, `nitric.ais-shared.yaml`, `nitric.data-shared.yaml`, `deploy/shared/`, `scripts/generate-nitric-org-stack.mjs`, `deploy-ais-shared.yml`, `deploy-data-shared.yml`, `nitric-deploy.yml`). It is replaced or removed under m-0.
- The cross-org shared-data design (doc-5) and most of the multi-tenant tracker (doc-4) describe a model this retires. Their open items are triaged, not carried over wholesale.
- Login is open: native GitHub OAuth, or worldmonitor's own copy of the bridge. That choice is the user's (TASK-1).
