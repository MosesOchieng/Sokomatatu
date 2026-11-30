---
name: Workspace manifest rewrites
description: pnpm package additions can normalize the workspace manifest and alter guarded configuration.
---

After adding a package in this pnpm workspace, inspect `pnpm-workspace.yaml` before proceeding. Package installation may reformat the file, strip security comments, or rewrite platform-specific override keys. Restore any changed release-age protections and override mappings before running more package operations.

**Why:** An install can make unrelated changes to supply-chain protections even when the dependency and lockfile updates are correct.

**How to apply:** Compare the workspace manifest with its prior contents after `pnpm add`; retain intended dependency and lockfile changes, but restore unrelated configuration changes.
