# ADR-001 — Foundation runtime and CI
Status: proposed / pending WP-02.01 review
Context: approved stack + repository Alcatraz006/travel-planner (private, empty before setup).

- Pin Node 24.24.0 and pnpm 11.25.0 to match available local versions; package versions exact in package.json; lockfile generated with pnpm if installation succeeds.
- Next App Router, strict TS, React, Tailwind PostCSS, ESLint, Vitest and Playwright. TypeScript 5.9.3 selected inside eslint-config-next peer <6.1.0; do not change stack. No shadcn/ui generation until WP-02.02.
- CI workflow initially manual only, repository owner must approve Actions quota; no cloud deployment or provider credentials.
- Minimal homepage and mock-only guard, not a production user-facing design. Full UI begins WP-02.02.
- Rollback: uncommitted local files can be reviewed; repository remains unchanged until explicit approval.

Resolution notes (local evidence):
- Playwright 1.66.1 failed strict minimum release age on first resolution; pinned 1.65.1, regenerated lockfile without release-age exclusions; minimumReleaseAgeStrict remains true.
- ESLint 9.39.5 is deprecated in registry metadata; selected temporarily for compatibility because eslint-plugin-import, eslint-plugin-jsx-a11y and eslint-plugin-react peers exclude ESLint 10. Tool is dev-only; revisit lint stack compatibility before beta (no suppressions). No assertion of security audit completion.
- Browser smoke depends on executable Chromium; local stub missing actual binary and approved Playwright CDN unreachable. CI workflow manual, not triggered.
