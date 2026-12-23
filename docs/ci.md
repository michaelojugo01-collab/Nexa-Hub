# Automatic checks (CI)

`.github/workflows/ci.yml` runs on every push and pull request. It holds no secret and publishes nothing.

| Job            | What fails it                                                                                                                  | By hand                                           |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------- |
| Code           | A secret in a file, a contract that breaks its rules, generated types that don't match `openapi.yaml`, formatting, types, lint | `pnpm check:secrets`, `lint:api`, `check:api`…    |
| Servers        | Tests of the mock server (with the contract check), the website and the panel, or their builds                                 | `pnpm --filter @nexa/mocks test`                  |
| App tests      | A test on either platform. Six parts at once                                                                                   | `npx jest --shard=1/6` in `apps/mobile`           |
| Release bundle | Mock data, test tools or a secret in the app's release code, on Android or iOS                                                 | `pnpm --filter @nexa/mobile check:release-bundle` |

**For the owner, once:** GitHub only warns until the default branch is protected. Settings → Branches → Add rule for
`claude/expo-react-native-setup-seo81t` → "Require status checks to pass" → choose the jobs above.

Never skip or switch off a test to make a run green.
