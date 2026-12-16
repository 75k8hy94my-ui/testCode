# Video and manga-only surface Implementation Plan

**Goal:** Retire separate images, Drive gallery, statutes, definition cards/FSRS, and City Days; retain current video and manga operation and legacy data.

**Architecture:** First remove shared UI links and route affordances; then delete retired pages and only modules demonstrated to be exclusive to them. Existing release and data services are unchanged; no production action. The authenticated Vault unlock must remain usable and fall back to the retained home page rather than obsolete post-unlock next values.

**Tech Stack:** Static HTML/CSS/JS, Node test runner, Playwright.
**Spec:** Approved plan in chat 2026-12-16, based on upstream main 58ed315d6073acb85c47dc7e77b2fb9a74f3c8fc.

## Global constraints
- Isolated branch only; do not change existing checkout, push, deploy, or touch actual data.
- Keep Vault keys/backup/crypto and conflict/permission systems; never erase retired data or introduce a migration.
- Keep video and manga including register, player, Reader, progress, filters, and current broken-link logic.

## Steps
- [x] Add shared entry regression for Home, account, desktop/mobile nav, unlock and media add. Observe RED.
- [x] Remove retired entrypoints from shared UI; run regression and commit.
- [x] Add regression requiring retired routes absent and data files for retained services unchanged. Observe RED.
- [x] Remove retired surfaces and isolated code/tests/tooling; preserve shared image/cryptographic compatibility. Check no dangling references; commit.
- [x] Run static/architecture/diff checks, Node tests including auth and VPN fixtures, and isolated Chromium guest and legacy-route checks; record environmental limits.

## Isolation and verification

- Each implementation phase has its own local commit. No database change, storage migration, network authentication, deployment or release.
- Node suite, syntax, dependency inventory and Reader architecture checks operate on the isolated branch. Chromium uses a fresh profile, fixture-only hosts, and a loopback static server.
- Verify on a deployment preview only when separately approved: a real passkey/VPN-authorized session and production cache propagation; the local tests do not assert either.
- The obsolete FSRS worker retires at its original scoped URL when the browser checks for an update. Existing storage is not touched.
- Two preserved Chromium expectations can fail on the baseline (video editor width immediately after viewport resize and Reader image URL after a blob conversion); neither runtime was modified.
