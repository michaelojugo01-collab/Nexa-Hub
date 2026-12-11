# R1 screenshots: tips, pay what you want, bundles

Web build of the app (react-native-web, mock mode) at 360 × 800 dp, taken with Playwright
because the cloud container has no Android emulator (owner's choice, 2026-12-10). Flags were
switched on per group; with every flag off the app looks exactly as before.

**Look at first:** 02 (tip sheet), 07 (thank-you moment), 01 (store page with Tip and Top
supporters).

## Tips (`tips` flag)

Buyer: Chidi. Seller: Adaeze.

| | |
| --- | --- |
| ![](01-store-tip-button-top-supporters.png) | **01** Store page: Tip button next to Message, this month's top three supporters (ranks and names, never amounts), See all. |
| ![](01-store-tip-button-top-supporters-dark.png) | **01 dark** Same, dark theme. |
| ![](02-tip-sheet-presets.png) | **02** Tip sheet: the server's presets (₦1,000 preselected), Other amount, message with counter, Public/Private with one line each. |
| ![](02-tip-sheet-presets-dark.png) | **02 dark** Same, dark theme. |
| ![](03-tip-sheet-other-amount-below-minimum.png) | **03** Other amount below the minimum: live hint "The minimum is ₦100" (the server checks again), Continue disabled. |
| ![](04-tip-sheet-message-private.png) | **04** ₦1,500, a message, Private: "Only Adaeze Prints sees it. You won't appear in Top Supporters." |
| ![](05-tip-sheet-server-confirms-amount.png) | **05** Step 2: the server created the tip order and confirms the amount; same payment methods and Pay as buying. |
| ![](05-tip-sheet-server-confirms-amount-dark.png) | **05 dark** Same, dark theme. |
| ![](06-mock-checkout.png) | **06** The usual (mock) hosted checkout: a tip goes through the normal checkout. |
| ![](07-tip-thank-you-with-note.png) | **07** Success, only after the server says paid: check, confetti, one buzz, "Thank you!" and the creator's note. |
| ![](07-tip-thank-you-with-note-dark.png) | **07 dark** Same, dark theme. |
| ![](08-top-supporters-full-list.png) | **08** Top supporters, full list for this month; "You" marks the viewer. |
| ![](08-top-supporters-full-list-dark.png) | **08 dark** Same, dark theme. |
| ![](09-top-supporters-last-month.png) | **09** Month picker (months from the server): November. |
| ![](10-top-supporters-empty.png) | **10** Empty state: a store with tips on but no public tips this month. |
| ![](11-dashboard-tips-announcement.png) | **11** Seller dashboard: the "Tips are here" announcement (dismissible) and the Tips link. Adaeze's checklist is complete, so it is hidden. |
| ![](11-dashboard-tips-announcement-dark.png) | **11 dark** Same, dark theme. |
| ![](12-seller-tip-settings.png) | **12** Seller Tips settings: on/off, thank-you note with counter, the server's fee line, preview the store page. |
| ![](12-seller-tip-settings-dark.png) | **12 dark** Same, dark theme. |
| ![](13-explainer-tips-and-fees.png) | **13** "Tips and fees" explainer: words and the worked example are the server's (fee default, not final). |
| ![](14-earnings-tips-filter.png) | **14** Earnings: Tips filter, tip rows with their own heart icon and the gross → fee → net line. |
| ![](15-received-tip-reported-message.png) | **15** A tip whose message the seller reported ("We'll review it"); it is in the admin moderation queue. |
| ![](16-received-tip.png) | **16** Tip detail (opened by the "New tip" notification): amount, fee and what the seller receives, the message, Report. |
| ![](17-analytics-tips-section.png) | **17** F11 analytics, Tips section (shown while the flag is on): Tips received and Tippers. |
