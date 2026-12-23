# Automatic checks (CI)

`.github/workflows/ci.yml` runs on every push and pull request. It holds no secret and publishes nothing.

| Job            | What fails it                                                                                                                  | By hand                                           |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------- |
| Code           | A secret in a file, a contract that breaks its rules, generated types that don't match `openapi.yaml`, formatting, types, lint | `pnpm check:secrets`, `lint:api`, `check:api`…    |
| Servers        | Tests of the mock server (with the contract check), the website and the panel, or their builds                                 | `pnpm --filter @nexa/mocks test`                  |
| App tests      | A test on either platform. Six parts at once                                                                                   | `npx jest --shard=1/6` in `apps/mobile`           |
| API            | A draft table that isn't valid, an answer outside the contract, a broken build                                                 | `pnpm --filter @nexa/api test`                    |
| API image      | The image doesn't build, or `docker compose up`, the sample data or the smoke check fails                                      | `docs/backend/README.md`                          |
| Known holes    | A package with a serious known hole. Accepted ones are in `pnpm-workspace.yaml`, each with its reason                          | `pnpm check:audit`                                |
| Release bundle | Mock data, test tools or a secret in the app's release code, on Android or iOS                                                 | `pnpm --filter @nexa/mobile check:release-bundle` |

A hole found in a package can turn a run red without any change of ours. Take the fixed version; accept it only if it truly can't
reach us, and write why.

**For the owner, once:** GitHub only warns until the default branch is protected.

1. GitHub → the repository → Settings → Rules → Rulesets → New branch ruleset.
2. Name it "Main", set it to Active, and choose "Default branch" as the target.
3. Tick "Require a pull request before merging", "Require status checks to pass" and "Block force pushes".
4. Under the status checks, add every job from the newest run: the ones above, all 6 app parts and both release bundles.

GitHub offers this for free on a public repository. For a private one the account needs a paid plan (GitHub Pro).

Never skip or switch off a test to make a run green.
