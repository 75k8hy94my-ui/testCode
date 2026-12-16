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
- [ ] Add shared entry regression for Home, account, desktop/mobile nav, unlock and media add. Observe RED.
- [ ] Remove retired entrypoints from shared UI; run regression and commit.
- [ ] Add regression requiring retired routes absent and data files for retained services unchanged. Observe RED.
- [ ] Remove retired surfaces and isolated code/tests/tooling; preserve shared image/cryptographic compatibility. Check no dangling references; commit.
- [ ] Exercise tests, static/architecture/diff checks, and isolated browser guest/passkey/VPN checks; checkpoint any environmental limits.
