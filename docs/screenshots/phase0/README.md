# Backend Phase 0 screenshots

Part A, 2026-12-23. The contract's own pages, made with `pnpm docs:api --serve` and opened in Chromium at 1440×900.
Look at 02 first. In this container the "API docs by" logo is missing: it is the only thing the page asks another website for.

![Start](01-api-docs-start.png)

01: the first page: version 0.19.0, the conventions, and every domain on the left.

![Create an order](02-api-docs-create-order.png)

02: starting a purchase: the rules in words, the sign-in it needs, the required repeat protection, and an example.

![Payout actions](03-api-docs-admin-payouts.png)

03: an admin action on a payout: it names the panel's own sign-in and requires a reason and a version.

## Part B, 2026-12-23

The empty API, the mock/real switches and CI. The app is the Expo web build in Chromium at 360×800, because this container has no Android
emulator. Look at 07 and 10 first.

![Health](04-api-health.png)

04: `/health`: the API is alive, and says where it runs and which contract it follows.

![Ready](05-api-ready.png)

05: `/ready`: it also reaches its database and Redis.

![App, all mock](06-app-all-mock-light.png)

06: the app, Dev settings → Mock or real API: every part starts on the mock.

![App, one real](07-app-one-real-light.png)

07: products and library switched to the real API; the connection check succeeded.

![App, dark](08-app-one-real-dark.png)

08: the same in dark.

![Panel, all mock](09-panel-all-mock-light.png)

09: the panel's switches, opened with the MOCK badge; development only.

![Panel, one real](10-panel-one-real-light.png)

10: orders and earnings on the real API; the connection check succeeded, and the badge counts the real parts. The panel has only a light theme.

![Not built](11-panel-part-not-built-light.png)

11: error state: Payouts asks the real API, which says that part isn't built yet.

![CI](12-ci-run.png)

12: a CI run in which every job passed. Drawn from GitHub's own data: GitHub's page needs a host that this container can't reach.
