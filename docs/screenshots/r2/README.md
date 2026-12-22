# R2 screenshots: moving from another platform (CSV import)

Web build of the app (react-native-web, mock mode) at 360 × 800 dp and the admin panel at
1280 × 800, taken with Playwright (the cloud container has no Android emulator; the owner
approved the web build for R2). Flags were switched on per group; with every flag off the app
looks exactly as before. Sample files: the mock fixtures (a messy Gumroad-style export, a
foreign-price file, a 600-row file, a customer list).

**Look at first:** 17 (report with fix buttons), 20 (suggested price only on a tap), 24 (publish
through the usual checks), 28 and 36 (the two consents), 35 (invite preview), 41 (admin cancel).

## Product import (`imports` flag) — seller: Amaka

|                                 |                                                                                                          |
| ------------------------------- | -------------------------------------------------------------------------------------------------------- |
| ![](01-start.png)               | **01** Start: “Your listings in about a minute. Files you re-upload.”, source presets, template, limits. |
| ![](01-start-dark.png)          | **01 dark** Same, dark theme.                                                                            |
| ![](02-source-unconfirmed.png)  | **02** Gumroad chosen: “Unconfirmed preset” note (Selar, Gumroad, Patreon are guesses until confirmed).  |
| ![](03-how-to-sheet.png)        | **03** How to get the file: the server's guessed steps, marked unconfirmed.                              |
| ![](04-uploading.png)           | **04** Uploading with progress.                                                                          |
| ![](05-error-too-many-rows.png) | **05** Error state: the server's words for a 600-row file, “Choose another file”.                        |
| ![](06-map-fields.png)          | **06** Match columns: the server's matches, encoding and separator, sample values.                       |
| ![](06-map-fields-dark.png)     | **06 dark** Same, dark theme.                                                                            |
| ![](07-column-sheet.png)        | **07** Column sheet for a field (Not in my file is an option).                                           |
| ![](08-map-categories.png)      | **08** Categories: “Betting tips” will be skipped (prohibited), “Crafts” has no match.                   |
| ![](09-category-sheet.png)      | **09** Choosing a category for “Crafts” (or leave for later).                                            |
| ![](10-map-first-rows.png)      | **10** First rows as they will come across, with the server's outcome.                                   |
| ![](11-check.png)               | **11** Check: the server's counts (ready / need a look / skipped); every product lands as a draft.       |
| ![](11-check-dark.png)          | **11 dark** Same, dark theme.                                                                            |
| ![](12-check-rows.png)          | **12** Rows to know about, with the server's reasons.                                                    |
| ![](13-running.png)             | **13** Running: progress from the server, “You can leave this screen…”, Cancel.                          |
| ![](13-running-dark.png)        | **13 dark** Same, dark theme.                                                                            |
| ![](14-cancel-sheet.png)        | **14** Cancel sheet: drafts already made stay.                                                           |
| ![](15-finished.png)            | **15** Finished, before the report loads (summary from the server).                                      |
| ![](15-finished-dark.png)       | **15 dark** Same, dark theme.                                                                            |

## Report and “Finish your products”

|                                   |                                                                                                                     |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| ![](16-report-attention.png)      | **16** Report: summary, “0 of 7 ready to publish”, tabs Imported / To fix / Skipped, footer Finish your products.   |
| ![](16-report-attention-dark.png) | **16 dark** Same, dark theme.                                                                                       |
| ![](17-report-rows.png)           | **17** To fix: each row's reason and fix button; a USD price is shown as in the file, never converted.              |
| ![](18-report-skipped.png)        | **18** Skipped: the server's reasons (below ₦100, memberships, prohibited, duplicate…); no fix buttons.             |
| ![](19-finish-list.png)           | **19** Finish your products: “Still to do” per draft (each opens the editor at the right step).                     |
| ![](19-finish-list-dark.png)      | **19 dark** Same, dark theme.                                                                                       |
| ![](20-finish-suggested.png)      | **20** Foreign price: the file's price, the server's labelled suggestion and “Use ₦20,800” (applied only on a tap). |
| ![](21-finish-selected.png)       | **21** Two drafts selected: Set price and Set category apply to both.                                               |
| ![](22-price-sheet.png)           | **22** One naira price for the selection (the server checks the minimum).                                           |
| ![](23-bulk-result.png)           | **23** The server's result: “2 products updated”.                                                                   |
| ![](24-publish-result.png)        | **24** Publish selected goes through the normal F4 checks: “2 not ready yet — Upload the file buyers get.”          |
| ![](25-editor-from-fix.png)       | **25** “Upload the file” opened the product editor at the Content step.                                             |

## Customers (`importCustomers`) and the invite (`importInvites`)

|                                        |                                                                                                                      |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| ![](26-store-tab-link.png)             | **26** Store tab: “Move from another platform” (only while `imports` is on).                                         |
| ![](26-store-tab-link-dark.png)        | **26 dark** Same, dark theme.                                                                                        |
| ![](27-fast-path-link.png)             | **27** Seller fast path: “Moving from another platform? Import a CSV” (sellers with a store).                        |
| ![](28-customers-consent.png)          | **28** Consent before any upload: the server's versioned words, DRAFT banner, Continue disabled until ticked.        |
| ![](28-customers-consent-dark.png)     | **28 dark** Same, dark theme.                                                                                        |
| ![](29-consent-ticked.png)             | **29** Ticked: Continue enabled.                                                                                     |
| ![](30-customers-start.png)            | **30** Customers start: “Bring the people who already buy from you.” Nobody is messaged.                             |
| ![](31-customers-map.png)              | **31** Customer columns matched (email, name, phone).                                                                |
| ![](32-customers-check.png)            | **32** The server's counts: 5 customers, 2 skipped (invalid and duplicate email); “Nobody is messaged.”              |
| ![](32-customers-check-dark.png)       | **32 dark** Same, dark theme.                                                                                        |
| ![](33-customers-report.png)           | **33** Report: “Only you can see this list.”, the optional invite card, Delete this customer list.                   |
| ![](33-customers-report-dark.png)      | **33 dark** Same, dark theme.                                                                                        |
| ![](34-customers-rows.png)             | **34** Imported customers with their emails (the seller's own list).                                                 |
| ![](35-invite-preview.png)             | **35** Invite preview: from “Amaka Skincare (via Nexa)”, subject, body, the unsubscribe line, “Goes to 5 customers”. |
| ![](35-invite-preview-dark.png)        | **35 dark** Same, dark theme.                                                                                        |
| ![](36-invite-second-consent.png)      | **36** Second consent before sending (DRAFT words); Send disabled until ticked.                                      |
| ![](36-invite-second-consent-dark.png) | **36 dark** Same, dark theme.                                                                                        |
| ![](37-invite-sent.png)                | **37** The server's result: 4 sent, 1 didn't arrive, 0 unsubscribed. It can be sent once.                            |
| ![](37-invite-sent-dark.png)           | **37 dark** Same, dark theme.                                                                                        |
| ![](38-delete-list-sheet.png)          | **38** Delete the customer list: what goes and what it means for the invite.                                         |
| ![](39-history.png)                    | **39** Import history with the server's status and summary; new product or customer import.                          |
| ![](39-history-dark.png)               | **39 dark** Same, dark theme.                                                                                        |

## Admin panel (support, super-admin; the panel is light only)

|                                    |                                                                                       |
| ---------------------------------- | ------------------------------------------------------------------------------------- |
| ![](40-admin-imports.png)          | **40** Imports list: store, kind, status, result, failures (filters live in the URL). |
| ![](41-admin-import-stuck.png)     | **41** A stuck import: progress, counts and reasons; Cancel import.                   |
| ![](42-admin-cancel-dialog.png)    | **42** Cancel takes a reason (audited) and the record's version.                      |
| ![](43-admin-import-cancelled.png) | **43** Cancelled; the drafts already made stay with the seller.                       |
| ![](44-admin-import-reasons.png)   | **44** A finished import: reason counts only, never row contents or customer details. |
| ![](45-admin-audit-cancel.png)     | **45** Audit log: import.cancel with before → after and the reason.                   |
| ![](46-admin-flags.png)            | **46** Feature flags: imports, importCustomers, importInvites (all off by default).   |
