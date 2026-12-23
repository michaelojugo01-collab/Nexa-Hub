# Final front-end pass: progress

Read this first in every session. The full brief is the owner's (2026-12-22); its rules are repeated here.

## Rules for this pass

- Money rules, fee logic, state machines, access rules and API behaviour never change silently: list them in the
  audit and wait for the owner. Only mechanical contract fixes (names, shared schemas, examples) go without asking.
- No feature, screen or flag is deleted without approval. Dead code goes once the removal list is approved.
- No major library upgrades. Ask before adding any library.
- Every bug fix gets a regression test. Every commit is small; typecheck, lint and tests pass after each.
- Before and after screenshots for every changed screen (`docs/screenshots/audit/before/` and `after/`).
- R13 isn't built: leave it out.

## Stages

| Stage | What                                                    | Status                                  |
| ----- | ------------------------------------------------------- | --------------------------------------- |
| 0     | Baseline (`baseline.md`, screenshots)                   | Done, 2026-12-22                        |
| 1     | Audit (`audit-report.md`)                               | Done, 2026-12-22                        |
| 2     | Fix P0 and P1, with regression tests                    | Done, 2026-12-22: waiting for the owner |
| 3     | Approved clean-up and merges                            | Done, 2026-12-23                        |
| 4     | UI/UX pass, navigation, copy, flows timed again         | Done, 2026-12-23: waiting for the owner |
| 5     | Approved additions                                      | Done, 2026-12-23: waiting for the owner |
| 6     | Final QA, after screenshots, final report, Phase 0 list | Done, 2026-12-23: waiting for the owner |

## How the checks were run

- App: web build in Chromium with Playwright (360 × 800). No emulator can run in the cloud container.
- Admin: production build against `pnpm mock:server`. Web: `next build` and `next start`.
- Full mobile tests take about 25 minutes here: run `npx jest --shard=n/8 --maxWorkers=2`.

## Approved by the owner (2026-12-22)

"Approved, go with all your recommendations and start Stage 2": the plan, the removal list (Stage 3), and additions
1 (crash screen), 2 (offline rule), 3 (maintenance and forced update), 4 (crash reporting hooks) and 8 (CI).

- **Payment keys (M-02):** an idempotency key is required on every action that moves money or stock.
- **"Module is off" (C-02):** one answer, 404 `FEATURE_OFF`.
- **Tap targets:** the first-purchase trust sheet stays. Two taps to pay after the first purchase; report form open in 3.
- **Navigation:** one Rankings page and the grouped Store tab (audit section 7), in Stages 3 and 4.
- **Proposed endpoints:** taken as the backend's starting contract.

## Stage 2 list

- [x] B-01, B-02 offline screens and taps
- [x] S-01, S-02, S-03 app lock
- [x] S-04 what stays after signing out
- [x] M-01 one payment key per attempt
- [x] B-03, B-04 screens stuck when a module is off, or for guests
- [x] B-05, B-06 links and reserved names
- [x] B-07 crash screen and "page not found"
- [x] S-05 update safety
- [x] M-02 idempotency keys in the contract, mock and app

## Stage 3 list

- [x] Removal list (dead code, starter files, one unused admin library, the double screenshots rule)
- [x] D-01 one Rankings page; D-02 badge order; D-03 one timeline, progress bar, summary row, share path; D-04 one
      order row and one status wording
- [x] C-01, C-04 errors and the two product lists in the contract; C-02 `FEATURE_OFF`; C-06 one domain
- [x] S-08 release builds without the mocks (`pnpm --filter @nexa/mobile check:release-bundle`)
- [x] T-02 the slow paging tests use less data (1.5 s to 0.3 s); timers a test file leaves running are stopped when it ends
- [x] X-01 launch tracker, `docs/status.md`, one screenshots rule

Screenshots: `docs/screenshots/audit/after/stage-3/`.

## Stage 4 list

- [x] B-08 to B-15 links, dead ends, hidden errors (B-08: the Help row still says "coming soon" until there is a contact)
- [x] S-06 https only; S-07; M-03 numbers from the server; M-04 role checks
- [x] U-01 to U-14, A-01, O-01 to O-04, grouped Store tab and Profile
- [x] Copy: `docs/audit/copy-changes.md`
- [x] The four flows timed again: `docs/audit/baseline.md`
- [x] Found while checking: when modules switched on with Home open, the list jumped past what was added at the top

Screenshots: `docs/screenshots/audit/after/stage-4/`.

Found on the way, **not changed**:

- The mock's referral and ambassador endpoints (`/v1/referrals/*`, `/v1/ambassador/*`) still answer when their flags
  are off (the app hides the screens). Suggested for the backend: `FEATURE_OFF` too, except the endpoint that takes a
  sign-up code, which must keep accepting codes (D3).

## Stage 5 list

- [x] Addition 8, C-03: checks on GitHub for every push (`docs/ci.md`); the mock's answers are checked against the contract
      in every mock test (517 of 535 operations)
- [x] Addition 3: maintenance and forced-update pages (`GET /v1/app-status`, proposed)
- [x] Addition 4: crash reporting hooks, nothing sent yet (`docs/crash-reporting.md`)
- [x] F-01 smaller app; lazy start ready but off until measured on a phone (`docs/audit/start-up.md`)
- [x] F-02 the admin panel fetches each section when opened (first load 1,066 to 645 KB)
- [x] W-01 store addresses in capitals; R-01 permission texts
- [x] T-03 tests: app lock and its settings, share kit, cropper, supporters, received tip, email sign-in, referral lists
- [x] Found while testing: a server error at start-up was an uncaught error

Additions 1 and 2 were done in Stage 2. Screenshots: `docs/screenshots/audit/after/stage-5/`.

For the backend, **not changed**: `Error.details.fields` has three shapes in the contract (one would be better).

## Stage 6 list

- [x] Every screen as every kind of user, each module alone, offline, slow network, every admin role
- [x] Sizes, load times and the four flows against the baseline
- [x] `docs/screenshots/audit/after/`: every main screen, light and dark, next to the before picture
- [x] S-09 secure device ID (`expo-crypto`, on the owner's word)
- [x] `docs/audit/final-report.md`, with what is open and the Phase 0 list
- [x] Found and fixed: Leaderboard privacy for guests, search alignment, a missing test for S-05

**The pass is finished** and merged to the default branch on the owner's word (2026-12-23). What is left needs the owner or a phone.

## Waiting for the owner

- **Protect the default branch** on GitHub so nothing merges with a failing check (steps in `docs/ci.md`).
- **Sentry** (or another crash service): a new library and account, so it needs a yes.
- **Support contact:** an email address, a WhatsApp number, or both, to replace "coming soon" (Stage 4).
- An Android emulator or phone (cold start, install size, scrolling, restart mid-flow, the lock over open sheets).
