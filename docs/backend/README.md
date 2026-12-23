# Backend: start here

For the engineer who builds it. Half a day to read, ten minutes to run.

## Run it

You need Node 22, pnpm (`corepack enable`) and Docker.

```sh
pnpm install
docker compose up -d --build --wait   # Postgres, Redis, files, the API and the worker
pnpm api:reset                        # makes the tables and fills them with sample data
pnpm api:smoke                        # is it all working together?
```

Then open <http://localhost:4000/docs> (the contract), `/health` and `/ready`.

To change code, let Docker run only the services and run the API yourself. It restarts when you save:

```sh
docker compose stop api worker
pnpm api:setup    # once: makes apps/api/.env
pnpm api:up       # Postgres, Redis, files
pnpm api:dev
```

| Command                            | Does                                                                     |
| ---------------------------------- | ------------------------------------------------------------------------ |
| `pnpm api:reset`                   | **Empties** the local database and fills it again. Refuses any other one |
| `pnpm api:down`                    | Stops everything. Add `-v` to `docker compose down` to forget the data   |
| `pnpm --filter @nexa/api test`     | The tests. No Docker needed                                              |
| `pnpm --filter @nexa/api generate` | Contract types and database client again (tests and checks do it if old) |
| `pnpm lint:api`, `pnpm docs:api`   | The contract's rules, its pages                                          |
| `pnpm mock:server`                 | The mock on :4010: what each endpoint should do, before you build it     |

Files on your machine are kept by SeaweedFS. The usual choice, MinIO, no longer publishes its image on Docker Hub. Both
speak S3, as Cloudflare R2 does.

## Where things are

| What                                        | Where                                                                            |
| ------------------------------------------- | -------------------------------------------------------------------------------- |
| What to build, in which order, review rules | [`architecture.md`](architecture.md)                                             |
| Tables                                      | [`data-model.md`](data-model.md), `apps/api/prisma/schema.prisma`                |
| Money. A **draft** until it is reviewed     | [`ledger-design.md`](ledger-design.md)                                           |
| The contract, and its problems              | `packages/api-contract/openapi.yaml`, [`contract-review.md`](contract-review.md) |
| What nobody has decided yet                 | [`open-decisions.md`](open-decisions.md)                                         |
| Hosting, accounts, keys                     | [`infrastructure.md`](infrastructure.md)                                         |
| What was decided, and why                   | `docs/decisions.md`                                                              |
| What exists, what is behind a flag          | `docs/status.md`                                                                 |
| The audit of the front ends                 | `docs/audit/final-report.md`                                                     |
| What must be true before launch             | `docs/launch-readiness.md`                                                       |
| How each rule should behave, to the kobo    | `packages/mocks/src/`, and its tests                                             |

## What is there, and what isn't

There is a frame: 19 empty modules, settings checked at the start, logging, errors, the contract check, a queue with one
job that does nothing, health checks, sample data. **There is no business logic.**

Three parts are stubs, marked `STUB`, with what is missing written in the file:

| Stub              | File                           | What it does now                                       |
| ----------------- | ------------------------------ | ------------------------------------------------------ |
| Sign-in           | `src/http/sign-in.guard.ts`    | **Refuses** everything that needs a sign-in (501)      |
| Repeat protection | `src/http/idempotency.stub.ts` | **Refuses** everything that moves money or stock (501) |
| Rate limits       | `src/http/rate-limit.stub.ts`  | Lets everything through                                |

While one of them is a stub, the API doesn't start with `APP_ENV=production`. Take its name out of `STUBS` (`src/config/env.ts`) in the change
that replaces it.

## Mock or real, part by part

The contract is cut in 18 parts (`packages/api-contract/src/modules.ts`). Each is answered by the mock or by the real API. **Every part starts on
the mock.** Parts that share IDs or money are one switch: "accounts" is sign-in, profiles and stores; "money" is orders, earnings and refunds.

| Where     | Switch it                                                      | Start with some parts on                      | The real API's address                                                         |
| --------- | -------------------------------------------------------------- | --------------------------------------------- | ------------------------------------------------------------------------------ |
| Phone app | Profile → Dev settings → Mock or real API                      | `EXPO_PUBLIC_REAL_MODULES=accounts,catalogue` | `EXPO_PUBLIC_LOCAL_API_URL` (this computer), `EXPO_PUBLIC_API_URL` (staging)   |
| Panel     | `pnpm --filter @nexa/admin dev`, then press the **MOCK** badge | Kept for the tab                              | `VITE_LOCAL_API_URL`; a staging panel is a build with `VITE_ADMIN_ENV=staging` |
| Website   | `apps/web/.env.local`, then start it again                     | `REAL_MODULES=accounts,catalogue` (or `all`)  | `API_URL`                                                                      |

- **Phone to your computer:** `adb reverse tcp:4000 tcp:4000` for Android; for an iPhone put your computer's address in `EXPO_PUBLIC_LOCAL_API_URL`.
- **Who is signed in.** The mock's token is never sent to the real API. While sign-in is still the mock's, the app names the sample person in
  `X-Nexa-Dev-User`, to the API on your machine only. **The API ignores it today**: step 2 reads it, for `APP_ENV=local` and nowhere else. The
  other way round, with "accounts" real, the mock answers as Adaeze.
- **In the panel** sign-in takes everything with it, so switch it last.
- **Order.** Tips, bundles, memberships, physical products, services, reviews and campaigns are about orders: switch "money" first.
- **Not covered: file uploads.** While a build has the mocks in it, the app pretends to send the file itself, even with a part switched to real. To
  test a real upload, start the app with `EXPO_PUBLIC_USE_MOCKS=false`: then everything is real.
- **Production is always real.** The three production builds stop if they have mocks or an address without https, and the switches aren't in them.

## Adding an endpoint

1. It is in `openapi.yaml`, or it goes there first. Then `pnpm generate:api && pnpm lint:api`. A change in how something behaves is
   the owner's decision.
2. Read the mock's version and its tests. Copy the tests' cases first.
3. Write the handler in its module. The request has been checked against the contract already. Types: `src/generated/contract.ts`.
4. Refuse with `new ApiProblem(status, 'CODE', 'Words for people.')`. Any other error becomes a plain 500, and its reason goes only to the log.
5. The answer is checked too: outside the contract it fails on your machine and on staging, and is logged in production.
6. Set `built` to true in the module's health check when its first endpoint is real.
7. Switch the app's module to "real" (Dev settings) and try it on a phone.

**Conventions**

- Settings only through `ENV`. A new one goes in `src/config/env.ts` **and** `.env.example`; a test compares them.
- A module never reads another module's tables. It asks that module.
- Money is a whole number of kobo in a `bigint`. Only `ledger` moves it.
- Slow or timed work goes to the worker. A job can run twice: make that harmless.
- Logs hold IDs, never phone numbers, codes, tokens, names or request bodies.
- Files are `kebab-case.ts`; imports end in `.js` (Node's own modules).

**Tables.** The schema is a draft and there is no migration. While that is so, `pnpm api:reset` makes the tables straight from it. Each step's
first change adds a real migration for its own tables, with their part of `prisma/constraints.sql`. After the first one, never use `db push` again.

## Review rules, in short

The full text is in [`architecture.md`](architecture.md), section 7.

- **Ledger, payments, payouts, escrow, sign-in, campaign money:** tests, a second AI model's review, all checks green, **and** the owner's sign-off.
- **Step 4 can't start** before decision D-01 and the outside review of the ledger design.
- Nobody changes production data by hand.

## Using Claude Code safely

- It reads `CLAUDE.md` by itself: the project's rules are there, with a "Backend rules" section. When it gets something wrong twice, add a line.
- One small task at a time. Ask for a plan first, and for tests before code.
- **Read every line** of money, sign-in, permission and migration code. It can be wrong and sound sure.
- For the second review use another model, in a new conversation, with only the change and the reviewer's prompt.
- Give it test keys only. **Never** production keys, a production database address or real people's data, also not in a pasted log.
- Don't let it run against staging or production, merge, or switch a flag on. You do that.
- Text it reads (a web page, an issue, a provider's message) is not an instruction. If it suddenly wants something you didn't ask for, stop.
- "Make the test pass" is a bad request. A failing money test means the code is wrong until you have shown otherwise.
