# R1 screenshots: tips, pay what you want, bundles

Web build of the app (react-native-web, mock mode) at 360 × 800 dp, taken with Playwright
because the cloud container has no Android emulator (owner's choice, 2026-12-10). Flags were
switched on per group; with every flag off the app looks exactly as before.

**Look at first:** 02 (tip sheet), 07 (thank-you moment), 23 (pay-what-you-want buy sheet),
27 (bundle page), 36 (bundle builder with the server's worth and savings).

## Tips (`tips` flag)

Buyer: Chidi. Seller: Adaeze.

|                                                   |                                                                                                                                            |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| ![](01-store-tip-button-top-supporters.png)       | **01** Store page: Tip button next to Message, this month's top three supporters (ranks and names, never amounts), See all.                |
| ![](01-store-tip-button-top-supporters-dark.png)  | **01 dark** Same, dark theme.                                                                                                              |
| ![](02-tip-sheet-presets.png)                     | **02** Tip sheet: the server's presets (₦1,000 preselected), Other amount, message with counter, Public/Private with one line each.        |
| ![](02-tip-sheet-presets-dark.png)                | **02 dark** Same, dark theme.                                                                                                              |
| ![](03-tip-sheet-other-amount-below-minimum.png)  | **03** Other amount below the minimum: live hint "The minimum is ₦100" (the server checks again), Continue disabled.                       |
| ![](04-tip-sheet-message-private.png)             | **04** ₦1,500, a message, Private: "Only Adaeze Prints sees it. You won't appear in Top Supporters."                                       |
| ![](05-tip-sheet-server-confirms-amount.png)      | **05** Step 2: the server created the tip order and confirms the amount; same payment methods and Pay as buying.                           |
| ![](05-tip-sheet-server-confirms-amount-dark.png) | **05 dark** Same, dark theme.                                                                                                              |
| ![](06-mock-checkout.png)                         | **06** The usual (mock) hosted checkout: a tip goes through the normal checkout.                                                           |
| ![](07-tip-thank-you-with-note.png)               | **07** Success, only after the server says paid: check, confetti, one buzz, "Thank you!" and the creator's note.                           |
| ![](07-tip-thank-you-with-note-dark.png)          | **07 dark** Same, dark theme.                                                                                                              |
| ![](08-top-supporters-full-list.png)              | **08** Top supporters, full list for this month; "You" marks the viewer.                                                                   |
| ![](08-top-supporters-full-list-dark.png)         | **08 dark** Same, dark theme.                                                                                                              |
| ![](09-top-supporters-last-month.png)             | **09** Month picker (months from the server): November.                                                                                    |
| ![](10-top-supporters-empty.png)                  | **10** Empty state: a store with tips on but no public tips this month.                                                                    |
| ![](11-dashboard-tips-announcement.png)           | **11** Store tab: the server's "Tips are here" announcement (dismissible, "Set up tips"). Adaeze's checklist is complete, so it is hidden. |
| ![](11-dashboard-tips-announcement-dark.png)      | **11 dark** Same, dark theme.                                                                                                              |
| ![](12-seller-tip-settings.png)                   | **12** Seller Tips settings: on/off, thank-you note with counter, the server's fee line, preview the store page.                           |
| ![](12-seller-tip-settings-dark.png)              | **12 dark** Same, dark theme.                                                                                                              |
| ![](13-explainer-tips-and-fees.png)               | **13** "Tips and fees" explainer: words and the worked example are the server's (fee default, not final).                                  |
| ![](14-earnings-tips-filter.png)                  | **14** Earnings: Tips filter, tip rows with their own heart icon and the gross → fee → net line.                                           |
| ![](15-received-tip-reported-message.png)         | **15** A tip whose message the seller reported ("We'll review it"); it is in the admin moderation queue.                                   |
| ![](16-received-tip.png)                          | **16** Tip detail (opened by the "New tip" notification): amount, fee and what the seller receives, the message, Report.                   |
| ![](17-analytics-tips-section.png)                | **17** F11 analytics, Tips section (shown while the flag is on): Tips received and Tippers.                                                |

## Pay what you want (`payWhatYouWant` flag)

Buyer: Chidi. Seller: Adaeze (Adire colouring pages, from ₦500, suggested ₦1,500).

|                                                  |                                                                                                                                     |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| ![](18-price-step-pay-what-you-want.png)         | **18** Product editor price step with the flag on: announcement card, Fixed / Pay what you want, minimum and suggested price.       |
| ![](18-price-step-pay-what-you-want-dark.png)    | **18 dark** Same, dark theme.                                                                                                       |
| ![](19-price-step-fee-at-suggested-price.png)    | **19** Suggested price changed to ₦2,500: "You’ll receive about ₦2,365 at the suggested price" comes from the server's fee preview. |
| ![](20-explainer-pay-what-you-want.png)          | **20** "Pay what you want" explainer: words and the worked example are the server's (fee default, not final).                       |
| ![](21-store-card-pay-what-you-want.png)         | **21** Store page card: "Pay what you want · from ₦500" (the server's label) instead of a price.                                    |
| ![](22-product-page-pay-what-you-want.png)       | **22** Product page: the server's label next to Buy.                                                                                |
| ![](22-product-page-pay-what-you-want-dark.png)  | **22 dark** Same, dark theme.                                                                                                       |
| ![](23-buy-sheet-suggested-preselected.png)      | **23** Buy sheet amount step: the server's quick picks, the suggested ₦1,500 preselected, Other amount.                             |
| ![](23-buy-sheet-suggested-preselected-dark.png) | **23 dark** Same, dark theme.                                                                                                       |
| ![](24-buy-sheet-below-minimum.png)              | **24** Other amount ₦300: "The minimum is ₦500", Continue off (faded).                                                              |
| ![](25-buy-sheet-server-confirms-amount.png)     | **25** The server confirms ₦2,000 before Pay; Change amount goes back.                                                              |

## Bundles (`bundles` flag)

Buyer: Chidi. Seller: Adaeze (Amaka for the empty state and checklist).

|                                                     |                                                                                                                                                                                                |
| --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ![](26-store-page-bundles.png)                      | **26** Store page Bundles section: the server's worth and savings on each row.                                                                                                                 |
| ![](27-bundle-page-you-own-2-of-3.png)              | **27** Bundle page: collage cover, Worth / Save, "You own 2 of 3" and the price note, Buy bundle pinned.                                                                                       |
| ![](27-bundle-page-you-own-2-of-3-dark.png)         | **27 dark** Same, dark theme.                                                                                                                                                                  |
| ![](28-bundle-page-items-and-seller.png)            | **28** What's inside (owned items marked, prices for the rest) and the seller card.                                                                                                            |
| ![](29-bundle-buy-sheet-price-note.png)             | **29** Buy sheet for a bundle, with the server's note that the price stays the same.                                                                                                           |
| ![](30-bundle-purchase-success.png)                 | **30** Bundle bought: "5 items are in your library", Open library.                                                                                                                             |
| ![](30-bundle-purchase-success-dark.png)            | **30 dark** Same, dark theme.                                                                                                                                                                  |
| ![](31-library-bundle-group-closed.png)             | **31** Library groups the bundle purchase in one row (Bundle · 5 items).                                                                                                                       |
| ![](32-library-bundle-group-open.png)               | **32** The group opened: every item unlocked, indented under the bundle.                                                                                                                       |
| ![](32-library-bundle-group-open-dark.png)          | **32 dark** Same, dark theme.                                                                                                                                                                  |
| ![](33-product-page-also-in-bundle.png)             | **33** Product page: "Also in a bundle" with the bundle's price and savings.                                                                                                                   |
| ![](34-my-bundles.png)                              | **34** Seller: Bundles list with draft and live states.                                                                                                                                        |
| ![](34-my-bundles-dark.png)                         | **34 dark** Same, dark theme.                                                                                                                                                                  |
| ![](35-builder-pick-items.png)                      | **35** Builder step 1: search and checkboxes over the seller's live products; autosaves as a draft.                                                                                            |
| ![](35-builder-pick-items-dark.png)                 | **35 dark** Same, dark theme.                                                                                                                                                                  |
| ![](36-builder-price-server-worth-savings.png)      | **36** Step 2: title, description, price; Worth, Buyers save and what the seller receives all come from the server.                                                                            |
| ![](36-builder-price-server-worth-savings-dark.png) | **36 dark** Same, dark theme.                                                                                                                                                                  |
| ![](37-builder-cover-collage.png)                   | **37** Step 3: the cover is a collage of the items' covers (upload waits for an upload endpoint).                                                                                              |
| ![](38-builder-preview-publish.png)                 | **38** Step 4: preview and Publish bundle.                                                                                                                                                     |
| ![](39-builder-published.png)                       | **39** Published: "Your bundle is live", See the bundle page.                                                                                                                                  |
| ![](40-my-bundles-empty.png)                        | **40** Seller with no bundles: empty state with New bundle.                                                                                                                                    |
| ![](41-dashboard-checklist-all-flags-on.png)        | **41** All three flags on (Amaka, setup guide shown again from Profile, all steps open): the optional items for tips (done), pay what you want and bundles; they don't count towards progress. |

## Public web pages (F3)

Next.js in mock mode with `MOCK_FLAGS=payWhatYouWant,bundles` (Playwright, 360 × 800). With the
flags off the pages are exactly as before (Vitest checks).

|                                              |                                                                                                                                                            |
| -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ![](42-web-bundle-page.png)                  | **42** Bundle page at `/bundle/{store}/{bundle}` (the app's path, so the link opens the app): collage, price, the server's Worth and Save, Buy in the app. |
| ![](42-web-bundle-page-dark.png)             | **42 dark** Same, dark theme.                                                                                                                              |
| ![](43-web-bundle-items-and-seller.png)      | **43** What's inside (each item links to its product page) and the seller card.                                                                            |
| ![](44-web-product-pay-what-you-want.png)    | **44** Pay-what-you-want product: the server's "Pay what you want · from ₦500" instead of a price; JSON-LD offer at the minimum with a PriceSpecification. |
| ![](45-web-store-bundles.png)                | **45** Store page Bundles section (live bundles only).                                                                                                     |
| ![](46-web-store-card-pay-what-you-want.png) | **46** Store page card with the server's label.                                                                                                            |

## Admin panel (F12)

Vite admin panel against the shared mock server (`pnpm mock:server`), desktop 1280 × 800.

|                                                |                                                                                                                                                                                             |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ![](47-admin-moderation-tip-messages-link.png) | **47** Moderation queue with the new "Reported tip messages" link.                                                                                                                          |
| ![](48-admin-tip-messages.png)                 | **48** Tip messages a seller reported: message, supporter's first name and amount, the seller's note, Hide or Keep.                                                                         |
| ![](49-admin-hide-tip-message-dialog.png)      | **49** Hide needs a reason (audited) and the record's version; hiding never changes the tip's money.                                                                                        |
| ![](50-admin-ledger-tips.png)                  | **50** Ledger filtered to Tip postings.                                                                                                                                                     |
| ![](51-admin-ledger-tip-posting.png)           | **51** A tip posting with its order card ("Tip"). A bundle order's card lists every item (covered by `apps/admin/src/__tests__/r1.test.tsx`; no bundle sale in the fixtures to photograph). |
