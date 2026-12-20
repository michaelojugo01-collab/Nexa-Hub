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

# Part B: posts, drip, broadcast, subscribers

Web build (approved fallback) at phone size, light and dark. **Still owed on a real phone:** the
PDF reader for post files (the web build shows "Open this in the app" instead of the reader).

## Creator (Adaeze)

| Screen                                                             | What it shows                                                                                         |
| ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| ![](31-tiers-hub.png) ![](31-tiers-hub-dark.png)                   | **31** Memberships hub: Tiers, Posts, Members, Broadcasts (behind `broadcast`).                       |
| ![](32-posts-list.png) ![](32-posts-list-dark.png)                 | **32** Posts: published and drafts, who can see each, drip days, a removed post's notice.             |
| ![](33-post-composer.png) ![](33-post-composer-dark.png)           | **33** Composer: who can see it (public, followers, a tier and up), drip on, file, Publish.           |
| ![](34-post-preview-drip-locked.png)                               | **34** Preview as a tier: a VIP on day 0 sees the drip lock with the server's unlock date.            |
| ![](35-members.png) ![](35-members-dark.png)                       | **35** Members: first name or username only, tier, status with icon and words (never phone or email). |
| ![](36-broadcasts-sent.png) ![](36-broadcasts-sent-dark.png)       | **36** Sent broadcasts: "Sent … · Read by N of M" from the server.                                    |
| ![](37-broadcast-composer.png) ![](37-broadcast-composer-dark.png) | **37** Broadcast composer: audience chips (all members or a tier and up), message, optional link.     |
| ![](38-broadcast-confirm.png)                                      | **38** Confirm: the server's recipient count; sends once (idempotency key).                           |
| ![](52-posts-empty.png)                                            | **52** Posts with none yet.                                                                           |
| ![](53-broadcasts-empty.png)                                       | **53** Broadcasts with none sent yet.                                                                 |
| ![](54-store-tab-announcement.png)                                 | **54** Store tab: the memberships announcement ("Create a tier").                                     |

## Fans

| Screen                                                                           | What it shows                                                                                 |
| -------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| ![](39-store-posts-tab.png) ![](39-store-posts-tab-dark.png)                     | **39** Store Posts tab: open posts and the server's teasers for locked ones.                  |
| ![](40-post-member-grace.png) ![](40-post-member-grace-dark.png)                 | **40** Member in grace (Chidi) reading a post: "Payment needed" with Pay now (failure first). |
| ![](41-post-locked-upgrade.png) ![](41-post-locked-upgrade-dark.png)             | **41** Locked: tier too low, Change tier.                                                     |
| ![](42-post-locked-drip.png) ![](42-post-locked-drip-dark.png)                   | **42** Locked by drip: the server's unlock date, ⓘ explains drip.                             |
| ![](43-post-file-image.png)                                                      | **43** Post file (image), view only, secure screen.                                           |
| ![](44-post-report-sheet.png)                                                    | **44** Report a post: spam, scam, harassment, inappropriate, other.                           |
| ![](45-home-creators-you-support.png) ![](45-home-creators-you-support-dark.png) | **45** Home: From creators you support (never kept in the saved Home copy).                   |
| ![](46-messages-creators.png) ![](46-messages-creators-dark.png)                 | **46** Messages → Creators folder with unread counts (primary contrast, not red).             |
| ![](47-channel-read-only.png) ![](47-channel-read-only-dark.png)                 | **47** A creator's channel: read only, no replies (the server's line at the bottom).          |
| ![](48-drip-explainer.png)                                                       | **48** Drip explainer with the server's numbers.                                              |
| ![](49-post-locked-join.png)                                                     | **49** Not a member: Join from the locked post.                                               |

## Admin panel (moderator: Kemi)

| Screen                               | What it shows                                                                                     |
| ------------------------------------ | ------------------------------------------------------------------------------------------------- |
| ![](50-admin-reports-membership.png) | **50** Reports filtered to members' posts and broadcasts.                                         |
| ![](51-admin-report-post.png)        | **51** A reported post: the reporter's words (phone number hidden) and the post itself.           |
| ![](55-admin-remove-post-dialog.png) | **55** Remove: reason goes in the audit log; the creator sees that we removed it, not the reason. |
