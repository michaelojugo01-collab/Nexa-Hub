# R3 Part A screenshots: memberships (tiers, joining, renewals, Manage, admin)

Web build of the app (react-native-web on the Metro dev server, mock mode) at 360 × 800 dp and
the admin panel at 1280 × 800, taken with Playwright. The cloud container has no Android
emulator; the owner approved the web build for R3. The `memberships` flag was switched on;
with it off there is no trace (no tiers, no Subscriptions tab, no banners). Dark versions of
the main screens end in `-dark`.

**Look at first:** 07 (a failed renewal on Home, one tap to Pay now), 11 (Manage in grace),
17 and 18 (after grace: access ended, Re-join), 22 and 23 (joining through the normal
checkout), 25 (upgrade: the server's charge), 05 (price change: existing members keep theirs),
28 and 29 (admin).

## Creator: tiers (Adaeze)

| Screen                                               | What it shows                                                                                                                                                |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| ![](01-tiers.png) ![](01-tiers-dark.png)             | **01** Tiers in the server's order: price, members, what the creator receives (the server's fee line), the old-price note, reorder arrows, Edit and Archive. |
| ![](02-tiers-limit-and-count.png)                    | **02** At three live tiers: the limit line, the public member-count switch (on by default, R3-14) and "See my page as a fan".                                |
| ![](03-archive-sheet.png)                            | **03** Archive sheet: nobody new can join, members keep it at their price.                                                                                   |
| ![](04-tier-editor.png) ![](04-tier-editor-dark.png) | **04** Tier editor: name, monthly price (₦100 minimum, checked by the server), the fee preview, description and up to 8 benefits.                            |
| ![](05-price-change-confirm.png)                     | **05** A new price on a tier with members: the server's impact message before saving (existing members keep their price, R3-3).                              |
| ![](06-dashboard-link.png)                           | **06** The Memberships entry on the store dashboard (only while the flag is on).                                                                             |
| ![](20-tiers-empty.png)                              | **20** A creator with no tiers (Amaka): empty state and Add a tier.                                                                                          |

## Fan: a renewal that didn't go through (Chidi)

| Screen                                                                                 | What it shows                                                                                                                 |
| -------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| ![](07-home-renewal-failed.png) ![](07-home-renewal-failed-dark.png)                   | **07** Home banner: the server's words (no shaming), Pay by date, Pay now and Details.                                        |
| ![](08-pay-now-sheet.png)                                                              | **08** Pay now: the open invoice's amount from the server, the method, then the hosted checkout.                              |
| ![](09-creator-page-member-past-due.png) ![](09-creator-page-member-past-due-dark.png) | **09** Creator page: the same banner for this creator, "You're a member", Payment needed; no Join buttons while access lasts. |
| ![](10-library-subscriptions.png) ![](10-library-subscriptions-dark.png)               | **10** Library → Subscriptions: banner on top, each membership with its state and the one date that matters.                  |
| ![](11-manage-past-due.png) ![](11-manage-past-due-dark.png)                           | **11** Manage in grace: the notice, Pay by date, card; Pay now is the one primary action, Update card next to it.             |
| ![](12-manage-payments-failed-retry.png)                                               | **12** Payments: the failed renewal with the bank's reason and the next try date; earlier renewals paid.                      |
| ![](16-dev-renewal-tools.png)                                                          | **16** Dev settings → Memberships: the two flags, the next card outcome, Renew now, End grace.                                |
| ![](17-manage-lapsed-rejoin.png)                                                       | **17** After grace (End grace): Ended, access gone, Re-join is the action.                                                    |
| ![](18-home-ended-rejoin.png)                                                          | **18** Home after the lapse: Membership ended, Re-join.                                                                       |

## Fan: transfer member, cancel and resume (Chidi, Study Smart)

| Screen                              | What it shows                                                                        |
| ----------------------------------- | ------------------------------------------------------------------------------------ |
| ![](13-manage-active-transfer.png)  | **13** Active, pays by bank transfer (a reminder each month); "Pay by card instead". |
| ![](14-cancel-sheet.png)            | **14** Cancel: access to the end of the paid period, nothing more charged.           |
| ![](15-manage-cancelled-resume.png) | **15** Cancelled with access until 28 Dec; Keep my membership is the action.         |

## Fan: joining and changing tier (Amaka)

| Screen                                                                               | What it shows                                                                                           |
| ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| ![](19-library-subscriptions-empty.png) ![](19-library-subscriptions-empty-dark.png) | **19** Subscriptions tab with no memberships yet.                                                       |
| ![](21-creator-page-tiers.png) ![](21-creator-page-tiers-dark.png)                   | **21** Creator page Membership section: the server's tiers, public count, Join.                         |
| ![](22-join-sheet.png) ![](22-join-sheet-dark.png)                                   | **22** Join: the tier's price, renews monthly, how each method renews, then the F6 hosted checkout.     |
| ![](23-membership-welcome.png) ![](23-membership-welcome-dark.png)                   | **23** Paid (the server said so): the purchase moment, Manage membership, Back to the creator, receipt. |
| ![](24-manage-new-member.png)                                                        | **24** Manage as a new member: next renewal, card, Change tier, payment history.                        |
| ![](25-change-tier-upgrade.png)                                                      | **25** Upgrade to VIP: the server's charge for the rest of the month and the new price (R3-4).          |
| ![](26-change-tier-downgrade.png)                                                    | **26** Downgrade to Supporter: nothing now, starts at the next renewal.                                 |

## Admin panel (support: Bisi)

| Screen                                | What it shows                                                                                                      |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| ![](27-admin-user-memberships.png)    | **27** A user's memberships as a member: creator, tier, price, status, next renewal (names only).                  |
| ![](28-admin-subscription-detail.png) | **28** One membership: dates, history, invoices with attempts and failure reasons; Cancel at period end / End now. |
| ![](29-admin-end-now-dialog.png)      | **29** End now: reason (audited), typed name, "the member sees our notice, never your reason".                     |
| ![](30-admin-creator-memberships.png) | **30** A creator's tiers and members in every state.                                                               |
