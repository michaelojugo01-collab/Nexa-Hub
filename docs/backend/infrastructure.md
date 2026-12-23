# Hosting, keys and running it

Part of the backend's Phase 0. **Nothing here exists yet:** no account was opened and nothing was bought. The owner opens the accounts, the
engineer sets things up. Prices and limits change: check them on the day.

One engineer has to run all of this, so every choice is a managed service, and there are few of them.

## 1. Three environments

|                | Your machine             | Staging                                    | Production                                               |
| -------------- | ------------------------ | ------------------------------------------ | -------------------------------------------------------- |
| What for       | Building                 | Testing, the owner's checks, app previews  | Real people and money                                    |
| Runs on        | `docker compose up`      | **Render** (Railway if it doesn't suit)    | **AWS**, behind Cloudflare                               |
| API and worker | The same image           | The same image, one of each                | ECS Fargate: at least two API tasks, one or more workers |
| Database       | Postgres 16              | Render Postgres, 16                        | RDS Postgres 16, in two zones                            |
| Queues         | Redis 7                  | Render Key Value                           | ElastiCache, in two zones, saved to disk                 |
| Files          | SeaweedFS                | Its own R2 bucket                          | Its own R2 bucket                                        |
| Providers      | None, or their test mode | Test mode only                             | Live                                                     |
| Data           | Sample data              | Sample data. **Never a copy of real data** | Real                                                     |
| `APP_ENV`      | `local`                  | `staging`                                  | `production`                                             |
| Contract pages | Yes                      | Yes, behind Cloudflare Access              | No                                                       |

Why Render for staging: it takes the same Docker image, has Postgres, Redis and a worker type built in, and needs no upkeep. It is not where money
lives, so moving away later costs a day.

**Website and panel:** both on Cloudflare or Vercel, decided in step 1. The panel is on its own address, behind Cloudflare Access (only staff
emails), as well as its own sign-in.

## 2. Production

```
 phones · website · panel
        │
   Cloudflare     firewall, rate limits, cache, R2 files, Stream video
        │         (only Cloudflare may reach AWS)
   Load balancer
        │
   ECS Fargate    api ×2+      worker ×1+         private network
        │
   RDS Postgres · ElastiCache Redis              no public address
```

- **Region: measure, then choose.** The candidates are Cape Town (`af-south-1`), London (`eu-west-2`), Ireland (`eu-west-1`) and Paris
  (`eu-west-3`). Distance on a map says little: traffic from Lagos often goes by sea cable to Europe first. **How:** from Lagos, on MTN, Airtel, Glo and one
  office line, open a connection to `https://dynamodb.<region>.amazonaws.com/ping` 50 times, morning and evening, and compare the middle and the
  slowest tenth. Then check that the region has everything above and its price (Cape Town usually costs more). Where personal data may be stored is a
  question for the lawyer (NDPA). Write the numbers in `docs/decisions.md`.
- **Database:** encrypted, automatic backups with point-in-time recovery for 35 days, protected from deletion, slow queries logged.
- **Redis:** `noeviction`, or queued jobs get lost. Losing all of it must be survivable (`architecture.md`, section 1).
- **Scaling:** API tasks by processor use, workers by how long the oldest job has waited. Start small.
- **Written down as code** (Terraform or AWS CDK) from the first day, in this repository. Nothing by hand in the console, except looking.
- **Not now:** Kubernetes, several regions, a data warehouse.

**Cloudflare:** WAF with the managed rules; rate limits on sign-in codes, checkout and webhooks on top of our own; cache only for the website and public images; R2
with **no public bucket** for product files, papers and chats; Stream with signed links. Webhook addresses skip bot checks, because the signature is
their check.

## 3. Secrets

- Production: **AWS Secrets Manager**. Staging: Render's secret settings. Your machine: `apps/api/.env`, test keys only.
- Never in git, an image, a log, a chat, an AI prompt or a CI variable that every branch can read. CI checks files (`pnpm check:secrets`).
- Each program gets only its own keys. Payment and payout keys are for the worker and API tasks that use them, and only in production.
- Payment keys: limit them to our outgoing addresses if the provider can.
- The list of names is `apps/api/.env.example`. **Changing a key:** put in the new one, deploy, switch off the old one. At least once a year, and at once when someone leaves
  or a key was seen anywhere.

## 4. Who may do what

- Everybody has their own account with two-step sign-in, preferably a hardware key. No shared logins. Two people can open the owner's accounts:
  the owner, and a sealed recovery code.
- The AWS root account is locked away and used for nothing. Work goes through short-lived roles: `read` for daily use, `deploy` for CI only,
  `admin` for rare changes, with an alert.
- Database: the API's user can't change tables, and can only **add** to ledger entries, never change or delete them. Migrations run as another user. People read
  through a read-only user, and the access is logged.
- CI signs in to AWS with GitHub's OIDC, so there is no lasting key.

## 5. Backups, and proving they work

| What     | How                                                                      | Lose at most | Back within |
| -------- | ------------------------------------------------------------------------ | ------------ | ----------- |
| Database | Point-in-time recovery, 35 days. A daily copy in another AWS account     | 5 minutes    | 2 hours     |
| Files    | R2, with a daily copy of papers and product files to a second bucket     | 1 day        | 1 day       |
| Redis    | Not needed: queues are filled again from the database                    | –            | Minutes     |
| Secrets  | Secrets Manager keeps old versions; how to get a new key is written down | –            | 1 hour      |

These are targets, to be shown by a drill. **A backup that was never restored is not a backup.** Every month before launch, then every three months:
restore into a new database, run the ledger's balance check, compare the row counts, open the API on it, write down the time it took. A restore
must also delete the accounts again that were deleted since the backup.

## 6. From a change to production

1. A pull request. CI runs everything in `docs/ci.md`; the review rules apply (`architecture.md`, 7).
2. Merge → one image is built, scanned, marked with the commit, and stored in ECR.
3. Migrations run, then **staging** gets the image, then the smoke check.
4. The owner or the engineer presses approve → **the same image** goes to production, a few tasks at a time. It goes back by itself when
   health checks fail.
5. Never change the ledger, payments or payouts on a Friday, or on a payout day.

**Tables change in two steps,** so that the old and new versions both work: add, deploy, fill, and remove in a later release. Going back means the
previous image; a migration is never undone by hand.

**Switches are faster than deploys.** Every new module is behind its flag, and checkout, payouts and sign-ups each have a kill switch.

## 7. Knowing that something is wrong

- **Sentry** for errors, with no personal data. **CloudWatch** for logs (30 days; audit records stay in the database) and numbers. **An outside
  check** on `/health`, the website and checkout, from Africa if possible.
- **Wake someone:** the API is down; checkouts or webhooks fail; the ledger doesn't balance; a payout ran twice or not at all; the database is nearly full.
- **Next morning:** slow answers, a queue that waits, failed emails, odd costs.
- Alerts go to a phone. With one engineer, agree who answers when that person sleeps or is away.
- **Budget alerts** on every account from the first day, at 50, 80 and 100 % of the month's amount.

## 8. Accounts and keys

The full list, with an owner and status for each, is in [`docs/launch-readiness.md`](../launch-readiness.md), section 3.
Open them in the **company's** name with a company email address, never a person's own.
