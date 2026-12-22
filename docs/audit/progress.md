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
| 3     | Approved clean-up and merges                            | Approved, not started                   |
| 4     | UI/UX pass, navigation, copy, flows timed again         | Approved, not started                   |
| 5     | Approved additions                                      | Approved, not started                   |
| 6     | Final QA, after screenshots, final report, Phase 0 list | Not started                             |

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

## Waiting for the owner

- **Support contact:** an email address, a WhatsApp number, or both, to replace "coming soon" (Stage 4).
- An Android emulator or phone (cold start, install size, scrolling, restart mid-flow, the lock over open sheets).
