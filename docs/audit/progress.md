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
| 1     | Audit (`audit-report.md`)                               | Done, 2026-12-22: waiting for the owner |
| 2     | Fix P0 and P1, with regression tests                    | Not started: needs approval             |
| 3     | Approved clean-up and merges                            | Not started: needs approval             |
| 4     | UI/UX pass, navigation, copy, flows timed again         | Not started: needs approval             |
| 5     | Approved additions                                      | Not started: needs approval             |
| 6     | Final QA, after screenshots, final report, Phase 0 list | Not started                             |

## How the checks were run

- App: web build in Chromium with Playwright (360 × 800). No emulator can run in the cloud container.
- Admin: production build against `pnpm mock:server`. Web: `next build` and `next start`.
- Full mobile tests take about 25 minutes here: run `npx jest --shard=n/8 --maxWorkers=2`.

## Waiting for the owner

- **Approval of `audit-report.md`:** the plan, the removal list, the additions and the 6 new decisions.
  Nothing in Stages 2 to 6 starts before that. After approval: Stage 2, starting with B-01 and B-02 (offline).
- An Android emulator or phone (cold start, install size, scrolling, Android text rendering).
