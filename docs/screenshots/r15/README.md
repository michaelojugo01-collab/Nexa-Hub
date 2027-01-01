# R15 screenshots (events and tickets, Part A)

Web build of the app in Chromium at 360 × 800, light and dark. Mock data; flags `events`, `eventTransfers` and
`studentMarketplace` on. Guests: Chidi and Ngozi. Organisers: Adaeze, Amaka (first event) and Temi (campus group).

**Android is owed.** Expo's cloud simulator was tried on 2027-01-01 and isn't offered on this account yet. Check on a real phone: the
ticket at full brightness and the screen staying on, the ticket in aeroplane mode after a restart, the calendar file, the photo
picker, the share sheet, and the keyboard in the editor.

**Look at these first:** 32 (the ticket), 16 to 19 (buying), 40 and 42 (sending), 60 to 67 (creating) and 71 (the organiser's money).

## Finding an event

| Light                                                           | Dark                                                                 | What it shows                                                                          |
| --------------------------------------------------------------- | -------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| ![01-home-events-rail](01-home-events-rail-light.png)           | ![01-home-events-rail, dark](01-home-events-rail-dark.png)           | **01-home-events-rail** Home: the "Events coming up" rail, from the server.            |
| ![02-discover](02-discover-light.png)                           | ![02-discover, dark](02-discover-dark.png)                           | **02-discover** Discover: the announcement card and the Events rail.                   |
| ![03-events](03-events-light.png)                               | ![03-events, dark](03-events-dark.png)                               | **03-events** Events: search, filters and the server’s sections.                       |
| ![04-events-filters](04-events-filters-light.png)               | ![04-events-filters, dark](04-events-filters-dark.png)               | **04-events-filters** Filters: when, where, price, kind.                               |
| ![05-events-filtered](05-events-filtered-light.png)             | ![05-events-filtered, dark](05-events-filtered-dark.png)             | **05-events-filtered** Filtered: free events, in the server’s order.                   |
| ![05b-events-nothing-found](05b-events-nothing-found-light.png) | ![05b-events-nothing-found, dark](05b-events-nothing-found-dark.png) | **05b-events-nothing-found** Empty: nothing matches.                                   |
| ![06-event-page](06-event-page-light.png)                       | ![06-event-page, dark](06-event-page-dark.png)                       | **06-event-page** Event page: two tickets already owned; price and Get tickets pinned. |
| ![06b-event-loading](06b-event-loading-light.png)               | ![06b-event-loading, dark](06b-event-loading-dark.png)               | **06b-event-loading** Event page: loading.                                             |
| ![07-event-page-tickets](07-event-page-tickets-light.png)       | ![07-event-page-tickets, dark](07-event-page-tickets-dark.png)       | **07-event-page-tickets** Ticket types, early price, perks, and the refund rule.       |
| ![07b-add-to-calendar](07b-add-to-calendar-light.png)           | ![07b-add-to-calendar, dark](07b-add-to-calendar-dark.png)           | **07b-add-to-calendar** Add to calendar.                                               |
| ![08-event-sold-out](08-event-sold-out-light.png)               | ![08-event-sold-out, dark](08-event-sold-out-dark.png)               | **08-event-sold-out** Sold out.                                                        |
| ![09-event-online](09-event-online-light.png)                   | ![09-event-online, dark](09-event-online-dark.png)                   | **09-event-online** Online: says when the link opens, never the link.                  |
| ![10-event-18-plus](10-event-18-plus-light.png)                 | ![10-event-18-plus, dark](10-event-18-plus-dark.png)                 | **10-event-18-plus** 18+ event.                                                        |
| ![11-event-postponed](11-event-postponed-light.png)             | ![11-event-postponed, dark](11-event-postponed-dark.png)             | **11-event-postponed** Postponed.                                                      |
| ![12-event-cancelled](12-event-cancelled-light.png)             | ![12-event-cancelled, dark](12-event-cancelled-dark.png)             | **12-event-cancelled** Cancelled.                                                      |
| ![13-event-not-found](13-event-not-found-light.png)             | ![13-event-not-found, dark](13-event-not-found-dark.png)             | **13-event-not-found** A dead link.                                                    |

## Buying

| Light                                                             | Dark                                                                   | What it shows                                                                        |
| ----------------------------------------------------------------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| ![14-choose-tickets](14-choose-tickets-light.png)                 | ![14-choose-tickets, dark](14-choose-tickets-dark.png)                 | **14-choose-tickets** Choose tickets: nothing chosen yet.                            |
| ![15-choose-promo-refused](15-choose-promo-refused-light.png)     | ![15-choose-promo-refused, dark](15-choose-promo-refused-dark.png)     | **15-choose-promo-refused** A promo code the server refuses.                         |
| ![16-choose-promo-applied](16-choose-promo-applied-light.png)     | ![16-choose-promo-applied, dark](16-choose-promo-applied-dark.png)     | **16-choose-promo-applied** KAYA10 applied: discount and total are the server’s.     |
| ![17-checkout-held-names](17-checkout-held-names-light.png)       | ![17-checkout-held-names, dark](17-checkout-held-names-dark.png)       | **17-checkout-held-names** Places held for 15 minutes; names for each ticket.        |
| ![17b-hold-expired](17b-hold-expired-light.png)                   | ![17b-hold-expired, dark](17b-hold-expired-dark.png)                   | **17b-hold-expired** Time ran out: the places went back.                             |
| ![18-checkout-summary](18-checkout-summary-light.png)             | ![18-checkout-summary, dark](18-checkout-summary-dark.png)             | **18-checkout-summary** Names filled in.                                             |
| ![19-checkout-terms](19-checkout-terms-light.png)                 | ![19-checkout-terms, dark](19-checkout-terms-dark.png)                 | **19-checkout-terms** Refund rule, contact sharing (off), Ticket terms (DRAFT), Pay. |
| ![20-pretend-payment](20-pretend-payment-light.png)               | ![20-pretend-payment, dark](20-pretend-payment-dark.png)               | **20-pretend-payment** The pretend payment page (development only).                  |
| ![20b-payment-failed](20b-payment-failed-light.png)               | ![20b-payment-failed, dark](20b-payment-failed-dark.png)               | **20b-payment-failed** The bank declined the card.                                   |
| ![21-tickets-ready](21-tickets-ready-light.png)                   | ![21-tickets-ready, dark](21-tickets-ready-dark.png)                   | **21-tickets-ready** Paid and confirmed by the server.                               |
| ![22-free-checkout](22-free-checkout-light.png)                   | ![22-free-checkout, dark](22-free-checkout-dark.png)                   | **22-free-checkout** Free ticket: no payment step.                                   |
| ![23-free-ready](23-free-ready-light.png)                         | ![23-free-ready, dark](23-free-ready-dark.png)                         | **23-free-ready** Free ticket: done.                                                 |
| ![24-checkout-18-plus](24-checkout-18-plus-light.png)             | ![24-checkout-18-plus, dark](24-checkout-18-plus-dark.png)             | **24-checkout-18-plus** 18+: an extra tick before paying.                            |
| ![25-order-receipt](25-order-receipt-light.png)                   | ![25-order-receipt, dark](25-order-receipt-dark.png)                   | **25-order-receipt** The receipt.                                                    |
| ![26-choose-sold-out](26-choose-sold-out-light.png)               | ![26-choose-sold-out, dark](26-choose-sold-out-dark.png)               | **26-choose-sold-out** Sold out at the chooser.                                      |
| ![27-guest-asked-to-sign-up](27-guest-asked-to-sign-up-light.png) | ![27-guest-asked-to-sign-up, dark](27-guest-asked-to-sign-up-dark.png) | **27-guest-asked-to-sign-up** A guest presses Get tickets.                           |
| ![28-guest-transfer](28-guest-transfer-light.png)                 | ![28-guest-transfer, dark](28-guest-transfer-dark.png)                 | **28-guest-transfer** A guest opens a ticket sent to them.                           |

## My tickets

| Light                                                       | Dark                                                             | What it shows                                                     |
| ----------------------------------------------------------- | ---------------------------------------------------------------- | ----------------------------------------------------------------- |
| ![30-my-tickets](30-my-tickets-light.png)                   | ![30-my-tickets, dark](30-my-tickets-dark.png)                   | **30-my-tickets** Upcoming, with a ticket waiting to be accepted. |
| ![31-my-tickets-past](31-my-tickets-past-light.png)         | ![31-my-tickets-past, dark](31-my-tickets-past-dark.png)         | **31-my-tickets-past** Past: cancelled and checked in.            |
| ![32-ticket-with-code](32-ticket-with-code-light.png)       | ![32-ticket-with-code, dark](32-ticket-with-code-dark.png)       | **32-ticket-with-code** The ticket: signed QR, short code, name.  |
| ![33-ticket-online](33-ticket-online-light.png)             | ![33-ticket-online, dark](33-ticket-online-dark.png)             | **33-ticket-online** Online ticket: when the link opens.          |
| ![34-ticket-used](34-ticket-used-light.png)                 | ![34-ticket-used, dark](34-ticket-used-dark.png)                 | **34-ticket-used** Checked in: no code any more.                  |
| ![35-my-tickets-empty](35-my-tickets-empty-light.png)       | ![35-my-tickets-empty, dark](35-my-tickets-empty-dark.png)       | **35-my-tickets-empty** No tickets yet.                           |
| ![36-library-tickets-tab](36-library-tickets-tab-light.png) | ![36-library-tickets-tab, dark](36-library-tickets-tab-dark.png) | **36-library-tickets-tab** Library: the Tickets tab.              |
| ![37-profile-row](37-profile-row-light.png)                 | ![37-profile-row, dark](37-profile-row-dark.png)                 | **37-profile-row** Profile: My tickets.                           |
| ![43-event-offline](43-event-offline-light.png)             | ![43-event-offline, dark](43-event-offline-dark.png)             | **43-event-offline** Offline: an event not opened before.         |
| ![44-tickets-offline](44-tickets-offline-light.png)         | ![44-tickets-offline, dark](44-tickets-offline-dark.png)         | **44-tickets-offline** Offline: my tickets still open.            |
| ![45-ticket-offline](45-ticket-offline-light.png)           | ![45-ticket-offline, dark](45-ticket-offline-dark.png)           | **45-ticket-offline** Offline: the code still shows.              |

## Sending a ticket

| Light                                                   | Dark                                                         | What it shows                                                       |
| ------------------------------------------------------- | ------------------------------------------------------------ | ------------------------------------------------------------------- |
| ![38-send-check](38-send-check-light.png)               | ![38-send-check, dark](38-send-check-dark.png)               | **38-send-check** Check before sending.                             |
| ![39-send-waiting](39-send-waiting-light.png)           | ![39-send-waiting, dark](39-send-waiting-dark.png)           | **39-send-waiting** Waiting to be accepted; can be taken back.      |
| ![40-ticket-while-sent](40-ticket-while-sent-light.png) | ![40-ticket-while-sent, dark](40-ticket-while-sent-dark.png) | **40-ticket-while-sent** My ticket while it is on its way: no code. |
| ![41-ticket-sent-to-me](41-ticket-sent-to-me-light.png) | ![41-ticket-sent-to-me, dark](41-ticket-sent-to-me-dark.png) | **41-ticket-sent-to-me** A ticket sent to me: terms first.          |
| ![42-ticket-accepted](42-ticket-accepted-light.png)     | ![42-ticket-accepted, dark](42-ticket-accepted-dark.png)     | **42-ticket-accepted** Accepted: my own new code.                   |

## Hosting

| Light                                                             | Dark                                                                   | What it shows                                                                  |
| ----------------------------------------------------------------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| ![50-store-announcement](50-store-announcement-light.png)         | ![50-store-announcement, dark](50-store-announcement-dark.png)         | **50-store-announcement** Store tab: the announcement card.                    |
| ![50b-store-row](50b-store-row-light.png)                         | ![50b-store-row, dark](50b-store-row-dark.png)                         | **50b-store-row** Store tab: My events.                                        |
| ![51-my-events](51-my-events-light.png)                           | ![51-my-events, dark](51-my-events-dark.png)                           | **51-my-events** My events.                                                    |
| ![68-no-events-yet](68-no-events-yet-light.png)                   | ![68-no-events-yet, dark](68-no-events-yet-dark.png)                   | **68-no-events-yet** No events yet.                                            |
| ![69-who-can-host](69-who-can-host-light.png)                     | ![69-who-can-host, dark](69-who-can-host-dark.png)                     | **69-who-can-host** Someone without a store.                                   |
| ![52-new-event-kind](52-new-event-kind-light.png)                 | ![52-new-event-kind, dark](52-new-event-kind-dark.png)                 | **52-new-event-kind** Step 1: in person or online, and the fee.                |
| ![53-new-event-terms](53-new-event-terms-light.png)               | ![53-new-event-terms, dark](53-new-event-terms-dark.png)               | **53-new-event-terms** Event organiser terms (DRAFT), once.                    |
| ![86-host-as-group](86-host-as-group-light.png)                   | ![86-host-as-group, dark](86-host-as-group-dark.png)                   | **86-host-as-group** Choosing who hosts: store or campus group.                |
| ![54-editor-details](54-editor-details-light.png)                 | ![54-editor-details, dark](54-editor-details-dark.png)                 | **54-editor-details** Step 2: details.                                         |
| ![55-editor-details-missing](55-editor-details-missing-light.png) | ![55-editor-details-missing, dark](55-editor-details-missing-dark.png) | **55-editor-details-missing** What is missing, in the server’s words.          |
| ![56-editor-cover](56-editor-cover-light.png)                     | ![56-editor-cover, dark](56-editor-cover-dark.png)                     | **56-editor-cover** The cover picture.                                         |
| ![57-date-and-time](57-date-and-time-light.png)                   | ![57-date-and-time, dark](57-date-and-time-dark.png)                   | **57-date-and-time** Date and time, Nigerian time.                             |
| ![58-choose-state](58-choose-state-light.png)                     | ![58-choose-state, dark](58-choose-state-dark.png)                     | **58-choose-state** Choosing the state.                                        |
| ![59-editor-place](59-editor-place-light.png)                     | ![59-editor-place, dark](59-editor-place-dark.png)                     | **59-editor-place** Step 3: the place.                                         |
| ![83-editor-online](83-editor-online-light.png)                   | ![83-editor-online, dark](83-editor-online-dark.png)                   | **83-editor-online** Step 3 for an online event: the private link.             |
| ![60-editor-ticket](60-editor-ticket-light.png)                   | ![60-editor-ticket, dark](60-editor-ticket-dark.png)                   | **60-editor-ticket** Step 4: the first ticket.                                 |
| ![61-editor-early-bird](61-editor-early-bird-light.png)           | ![61-editor-early-bird, dark](61-editor-early-bird-dark.png)           | **61-editor-early-bird** Early price.                                          |
| ![62-editor-refunds](62-editor-refunds-light.png)                 | ![62-editor-refunds, dark](62-editor-refunds-dark.png)                 | **62-editor-refunds** Step 5: the three refund rules.                          |
| ![63-editor-guests](63-editor-guests-light.png)                   | ![63-editor-guests, dark](63-editor-guests-dark.png)                   | **63-editor-guests** Step 6: about the guests.                                 |
| ![64-editor-question](64-editor-question-light.png)               | ![64-editor-question, dark](64-editor-question-dark.png)               | **64-editor-question** A question with choices.                                |
| ![65-editor-check](65-editor-check-light.png)                     | ![65-editor-check, dark](65-editor-check-dark.png)                     | **65-editor-check** Step 7: check.                                             |
| ![66-editor-check-end](66-editor-check-end-light.png)             | ![66-editor-check-end, dark](66-editor-check-end-dark.png)             | **66-editor-check-end** The end of Check: it goes live at once.                |
| ![67-event-live](67-event-live-light.png)                         | ![67-event-live, dark](67-event-live-dark.png)                         | **67-event-live** Published.                                                   |
| ![84-first-event-check](84-first-event-check-light.png)           | ![84-first-event-check, dark](84-first-event-check-dark.png)           | **84-first-event-check** A first event: why Nexa looks first.                  |
| ![85-in-review](85-in-review-light.png)                           | ![85-in-review, dark](85-in-review-dark.png)                           | **85-in-review** In review.                                                    |
| ![77-my-event-changes-asked](77-my-event-changes-asked-light.png) | ![77-my-event-changes-asked, dark](77-my-event-changes-asked-dark.png) | **77-my-event-changes-asked** Nexa asked for changes.                          |
| ![70-my-event-on-sale](70-my-event-on-sale-light.png)             | ![70-my-event-on-sale, dark](70-my-event-on-sale-dark.png)             | **70-my-event-on-sale** An event on sale.                                      |
| ![71-my-event-sales](71-my-event-sales-light.png)                 | ![71-my-event-sales, dark](71-my-event-sales-dark.png)                 | **71-my-event-sales** Sales, fee and what the organiser gets, from the server. |
| ![72-my-event-paused](72-my-event-paused-light.png)               | ![72-my-event-paused, dark](72-my-event-paused-dark.png)               | **72-my-event-paused** Sales paused.                                           |
| ![73-promo-codes](73-promo-codes-light.png)                       | ![73-promo-codes, dark](73-promo-codes-dark.png)                       | **73-promo-codes** Promo codes.                                                |
| ![74-promo-new](74-promo-new-light.png)                           | ![74-promo-new, dark](74-promo-new-dark.png)                           | **74-promo-new** A new code.                                                   |
| ![75-promo-refused](75-promo-refused-light.png)                   | ![75-promo-refused, dark](75-promo-refused-dark.png)                   | **75-promo-refused** A name already used.                                      |
| ![76-promo-saved](76-promo-saved-light.png)                       | ![76-promo-saved, dark](76-promo-saved-dark.png)                       | **76-promo-saved** Saved.                                                      |
| ![78-campus-groups](78-campus-groups-light.png)                   | ![78-campus-groups, dark](78-campus-groups-dark.png)                   | **78-campus-groups** Campus groups.                                            |
| ![78b-campus-groups-empty](78b-campus-groups-empty-light.png)     | ![78b-campus-groups-empty, dark](78b-campus-groups-empty-dark.png)     | **78b-campus-groups-empty** No groups yet.                                     |
| ![79-campus-group-form](79-campus-group-form-light.png)           | ![79-campus-group-form, dark](79-campus-group-form-dark.png)           | **79-campus-group-form** Registering a group.                                  |
| ![80-campus-group-sent](80-campus-group-sent-light.png)           | ![80-campus-group-sent, dark](80-campus-group-sent-dark.png)           | **80-campus-group-sent** Registered: checked with its first event.             |
| ![81-delete-draft](81-delete-draft-light.png)                     | ![81-delete-draft, dark](81-delete-draft-dark.png)                     | **81-delete-draft** Deleting a draft.                                          |
| ![82-dev-tools](82-dev-tools-light.png)                           | ![82-dev-tools, dark](82-dev-tools-dark.png)                           | **82-dev-tools** Dev settings: playing Nexa.                                   |
