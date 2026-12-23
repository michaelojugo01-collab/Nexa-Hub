# Final front-end pass: final report (Stage 6)

2026-12-23. The pass ran from Stage 0 (`baseline.md`) and the audit (`audit-report.md`) to this report. Pictures of every main
screen, before and after: `docs/screenshots/audit/after/README.md`.

## In short

- **All 5 P0 and all 9 P1 findings are fixed**, each with a regression test. Of the 51 smaller ones, 49 are done and two are
  open: B-08 waits for a support contact, S-09 for a yes to a small library.
- **Nothing was measured on a phone.** Cold start, install size, 60 fps scrolling, screen readers and a real app restart
  can't be checked in the cloud container. The Part 8 budgets are therefore **not confirmed**. This is the main gap.
- Everything is merged to the default branch (2026-12-23, on the owner's word).

## What was found and fixed

| Priority | Found | Fixed | Open     |
| -------- | ----- | ----- | -------- |
| P0       | 5     | 5     | 0        |
| P1       | 9     | 9     | 0        |
| P2       | 36    | 35    | 1 (B-08) |
| P3       | 15    | 14    | 1 (S-09) |

The ones that mattered most:

- **Offline (B-01, B-02):** screens loaded for ever and taps could be sent later. Now a screen says it is offline at once,
  and a tap is refused with a message and never sent later. Only chat and uploads wait and retry.
- **App lock and signing out (S-01 to S-04):** three ways round the lock are closed, and private files are gone after sign-out.
- **Paying twice (M-01, M-02):** one key per payment attempt, and a required key on every action that moves money or stock.
- **Updates (S-05):** an over-the-air update only reaches builds with the same native code.
- **Closed modules, guests and links (B-03 to B-06):** no stuck screens, and every link opens the right page.
- **Crashes (B-07):** a broken screen says so and offers a way Home.

Three more were found and fixed in Stage 6:

- Leaderboard privacy showed a guest "Something went wrong". It now asks for an account.
- Search: the tabs and the results line sat 8 points outside the cards' edge, and the clear button hung over the box.
- S-05 had no regression test. It has one now.

## Removed, with your approval

- Nine unused starter pictures and a folder of icons, a command that no longer worked, one unused admin library, unused code,
  and the second copy of the screenshots rule. No feature, screen or flag was removed.
- From release builds: the mock server, its test people, Dev settings and the pretend checkout (S-08).

## Merged and improved

- One Rankings page instead of separate boards; the old addresses still open the right tab.
- One timeline, progress bar, summary row, share path, order row and set of status words.
- The Store tab and Profile are grouped. The Store tab starts with what needs the seller, then their products.
- One announcement or card at a time, instead of one on nearly every tab.
- Limits, prices and day counts inside sentences come from the server.
- Every wording change is in `copy-changes.md`.

## Added, with your approval

- A crash screen and a "page not found" screen.
- One offline rule for the whole app.
- Maintenance and forced-update pages, switched by the server (`GET /v1/app-status`, proposed).
- Crash reporting hooks with nothing personal in them. They send nothing yet.
- Checks on GitHub for every push, including a check of the mock's answers against the contract.

## Before and after, in numbers

| Measure                                               | Before                    | After                       |
| ----------------------------------------------------- | ------------------------- | --------------------------- |
| App tests                                             | 2,188                     | 2,618, all pass             |
| Mock server tests                                     | 672                       | 772, all pass               |
| Admin tests                                           | 159                       | 163, all pass               |
| Website tests                                         | 76                        | 84, all pass                |
| App test coverage, lines                              | 81.2%                     | 82.3% (app lock 18% to 97%) |
| Automatic checks on a push                            | None                      | Yes                         |
| Android JavaScript, release                           | 7.7 MB (start of Stage 5) | 6.7 MB                      |
| Android JavaScript with the mocks                     | 14.1 MB                   | 13.2 MB                     |
| Fonts and pictures in the Android bundle              | 4.2 MB (start of Stage 5) | 0.5 MB                      |
| Admin panel, first load                               | 1,063 kB (294 zipped)     | 645 kB (196 zipped)         |
| Admin sign-in page, slowed computer and line          | 2.5 s                     | 2.1 s                       |
| App in a browser to Welcome                           | 0.95 s                    | 0.92 s                      |
| Same, computer slowed 4 times                         | 2.1 s                     | 1.8 s                       |
| Same, computer slowed 6 times                         | 2.4 s                     | 2.6 s                       |
| Website speed score: home / store / product / profile | 93 / 95 / 90 / 96         | 97 / 96 / 97 / 97           |
| Website accessibility, best practice, search scores   | 100                       | 100                         |

The load times are the middle of five runs, old and new build measured minutes apart on the same computer. They are lower than
in `baseline.md` for both builds because the computer was quieter. Differences this small, the slower one included, are close
to the normal spread: read them as "about the same". The website scores are one run each.

### The four main flows

Old and new build, one after the other, tapped by a script. The taps are exact; the seconds only compare the two builds.

| Flow                                                | Before          | After           |
| --------------------------------------------------- | --------------- | --------------- |
| Buyer: Get started to verified account              | 4 taps, 3.4 s   | 4 taps, 3.4 s   |
| Buyer: Get started to Home                          | 8 taps, 6.7 s   | 8 taps, 6.7 s   |
| First purchase: Buy to the payment page             | 3 taps, 2.9 s   | 3 taps, 2.8 s   |
| Paid to the content open                            | 1.2 s           | 1.2 s           |
| Seller: Get started to the first product's editor   | 11 taps, 10.3 s | 11 taps, 10.3 s |
| Seller: Get started to the Publish button, no files | 14 taps, 13.0 s | 14 taps, 13.1 s |
| Seller: a sale on Home to Earnings                  | 1 tap, 1.3 s    | 1 tap, 1.3 s    |
| Library to the open report form                     | 3 taps, 3.7 s   | 3 taps, 3.7 s   |

## The last full check

| What                  | How                                                                                                                                                  | Result                                                   |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| Every screen, by user | Guest, buyer, seller, physical seller, student and two ambassadors with every module on; buyer and seller with every module off. 369 screen openings | No crash, no console error, no stuck screen              |
| Each module alone     | 32 modules, plus none, on the main buyer and seller screens                                                                                          | No stuck screen, no error                                |
| Offline               | 124 screens opened with the phone offline                                                                                                            | None loads for ever                                      |
| Slow network          | 2.5 seconds for every answer: sign-in, purchase, search, leaving screens before they load                                                            | Works. Three quick taps on Pay made one order            |
| Admin roles           | Moderator, finance, support and super-admin opened every section they see (87)                                                                       | No error; the ledger is refused to moderator and support |
| Restart in the middle | Automated tests: during a payment, an upload, reading and with the lock on                                                                           | Pass. A real restart needs a phone                       |
| Accessibility         | Automated rules for names, touch areas and contrast in both themes                                                                                   | Pass. Screen readers need a phone                        |

Not walked by hand to the end, only by their automated tests: a service order, a campaign, a brand account and a student order.

## Still open

| What                                                                                                                                                 | Why it is open                                                                                          | Who                |
| ---------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- | ------------------ |
| Cold start (under 3 s), install size (under 60 MB), 60 fps scrolling, screen readers, screenshot blocking, the lock over open sheets, a real restart | Need a phone or an emulator, and a first build of the app: none has been made                           | Owner, then Claude |
| Lazy start, which should make the app open faster                                                                                                    | Ready but off until it is measured on a phone (`start-up.md`)                                           | Same               |
| B-08: Help still says support is "coming soon"                                                                                                       | Needs an email address or a WhatsApp number                                                             | Owner              |
| S-09: the phone's device ID comes from an ordinary random number                                                                                     | A secure one needs `expo-crypto`, a new library. Worth doing before real accounts exist                 | Owner              |
| Android copies the app's files, downloads included, to the phone's cloud backup                                                                      | Your decision since the security review; I suggest switching it off (`docs/app-security-review.md`, 11) | Owner              |
| Crash reports aren't sent anywhere                                                                                                                   | Needs a service, such as Sentry: a library and an account                                               | Owner              |
| The default branch isn't protected                                                                                                                   | A GitHub setting (`docs/ci.md`)                                                                         | Owner              |
| Automated phone tests (addition 5), analytics event list (6), store readiness (9)                                                                    | Not approved yet; suggested in the audit                                                                | Owner              |
| App lock settings allow unlimited tries at the current PIN                                                                                           | The phone is already unlocked at that point, so the risk is small. Noticed, not changed                 | Owner              |

For the backend, noticed and **not changed**:

- The mock's referral and ambassador endpoints still answer when their flags are off. The real ones should answer
  `FEATURE_OFF`, except the one that takes a sign-up code.
- `Error.details.fields` has three shapes in the contract. One would be better.
- The admin panel has no switch for maintenance or a forced update. It would be a new feature.

## Ready for backend Phase 0?

Ready:

- [x] The contract covers every call the apps make: 536 operations, with the errors they can give. The proposed ones were accepted
      as the starting point.
- [x] The mock server follows the contract and shows the expected behaviour; its tests can be read as the backend's rules.
- [x] Every action that moves money or stock carries an idempotency key.
- [x] A closed module has one answer: 404 `FEATURE_OFF`.
- [x] The server can put the app into maintenance or ask for an update.
- [x] A release build holds no mocks and no secrets, and takes its server address from the build settings.
- [x] Checks run on every push.

Before or during Phase 0:

- [x] Merge this branch into the default branch.
- [ ] Protect the default branch (`docs/ci.md`).
- [ ] Decide the payment provider, how funds are held and the identity provider (`docs/launch-readiness.md`).
- [ ] Set the real domain and store identifiers in `packages/config/site.ts`.
- [ ] Choose a support contact.
- [ ] Make a first Android build and measure it on a cheap phone.

Before real money moves: your money reviews (R1, R3, R5, R6, R7, R8, R12, R14, F12, F13) and the lawyer's texts. `campaigns`
stays off until its reviews are done.
