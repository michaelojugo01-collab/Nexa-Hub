# R15 — Events and tickets

**Module card, in the Part 4 format. NOT in `docs/NEXA_HUB_Build_Specification.pdf`:** the PDF leaves event ticketing out on
purpose ("What is deliberately left out", and Part 9 #11). The owner added this module and approved the plan (E1–E22) on
2027-01-01. Everything here is **proposed**; every number is a **default, not final**.

|               |                                                                                                      |
| ------------- | ---------------------------------------------------------------------------------------------------- |
| **R15**       | Release: not scheduled · Built dark, both parts, on the mocks · Waiting for the owner's money review |
| **Covers**    | In-person and online events; free, paid, early bird, promo code and table tickets; door check-in     |
| **Flags**     | `events` (main), `eventEarlyPayouts`, `eventTransfers` (both need the main one)                      |
| **Also need** | Campus events: `studentMarketplace` (R7). Brand organisers: `brandAccounts` (R14)                    |
| **Builds on** | F3, F6, F7, F8, F9, F10, F11, F12, F13, R3, R5, R6, R7, R8, R11, R14                                 |

## Goal

Organisers sell or give away tickets and check guests in at the door, even without network. Buyers find events, buy tickets, keep
them in the app, pass them to friends and get refunds by the event's policy. The server decides every price, place and payout.

## Screens and UI

**Buyers (Part A):** Events in Discover and Home (sections from the server), list with filters; campus events in the Student
Marketplace; event page (in person, online, few left, sold out, 18+, postponed, cancelled); checkout (tiers, promo code, names,
questions, age, terms, countdown, pay or free RSVP) and success with the ticket; Library → Tickets (upcoming, past); ticket with its
QR, which also works offline; transfer (choose, confirm, pending, accept, transferred).

**Organisers (Part A):** my events; create (kind → details → time and place → tickets → refunds and transfers → questions and age →
promo codes → preview and send); in review, changes asked, rejected.

**Part B:** join link, refund request, postponed choices, event updates, event reviews; dashboard, attendees and export, updates
composer, pause, postpone, cancel, early payout, door staff, check-in mode, settlement; public web pages; admin (review queue, trusted
organisers, early payouts, event disputes, check-in conflicts, proceeds and settlement).

Every screen has loading, empty, error and offline states.

## Event states

```
draft ──submit──> in_review ──approve──> published ──start──> live ──end──> ended ──hold over, no open report──> settled
  ^                 │   └──reject──> rejected
  └──changes asked──┘
draft ──publish, when no review is needed──> published
published <── pause / resume ──> sales_paused
published <── last place / place freed ──> sold_out
published | sales_paused | sold_out ──postpone──> postponed ──new date──> published
postponed ──no new date in 30 days──> cancelled
published | sales_paused | sold_out | postponed | live ──organiser or Nexa──> cancelled ──> everyone refunded
```

| From                              | To                           | Who or what                    | Notes                                                  |
| --------------------------------- | ---------------------------- | ------------------------------ | ------------------------------------------------------ |
| draft                             | in_review / published        | organiser                      | Terms accepted, details complete; E13 decides which    |
| in_review                         | published / draft / rejected | Nexa                           | "Changes asked" and reject carry a reason              |
| published                         | sales_paused, and back       | organiser or Nexa              | Tickets already bought stay valid                      |
| published                         | sold_out, and back           | server                         | Every place sold or reserved; a freed place reopens it |
| published, sales_paused, sold_out | live                         | timer, start time              |                                                        |
| published, sales_paused, sold_out | postponed                    | organiser                      | Part B. Tickets stay valid, refunds open (E7)          |
| postponed                         | published / cancelled        | organiser / timer, 30 days     | Part B                                                 |
| any of these, live                | cancelled                    | organiser; only Nexa once live | Part B. Full refunds by themselves                     |
| live                              | ended                        | timer, end time                |                                                        |
| ended                             | settled                      | server, 48 hours               | Part B. Not while a report or bank dispute is open     |

`rejected`, `cancelled` and `settled` are final.

## Ticket states

```
reserved (15 min) ──paid, or free──> active ──scan──> checked_in
      └──expired, or the payment failed──> the place is released
active ──send──> transfer pending ──accept──> sender: transferred_out; receiver: a new active ticket
                      └──cancelled, 48 h, or the cut-off──> active again, with a new QR
active ──refund by policy──> refunded
active ──event cancelled──> cancelled
active ──fraud or bank dispute──> revoked
```

A reservation is not a ticket yet: tickets exist only once the server knows the order is paid (or free). Every change out of `active`
except check-in raises the ticket's version and kills the old QR. **The sender's QR stops when they press Send**, not when the friend
accepts: nobody can send a ticket and still walk in with it.

## Payout states

```
ticket paid ──> event proceeds (held)
   ├──trusted, from 14 days before, within the cap──> early payout ──> weekly payout
   ├──event ended + 48 h, no open report──> available ──> weekly payout ──> settled
   ├──report or bank dispute──> frozen until decided
   └──refund or cancellation──> back to the buyer
```

## Offline check-in (Part B; the signed QR is Part A)

- **The QR** holds a token: ticket ID, event ID, version, and an Ed25519 signature. A phone checks it with the event's **public** key.
  The private key never leaves the server.
- **The event pack** holds ticket IDs, versions, revocations, names, tiers and seats; no phone numbers or emails. Encrypted on the
  phone (AES-GCM, `expo-crypto`), key in secure storage. Deleted 24 hours after the event, on sign-out, or when the staff member is
  removed.
- **A scan** checks the signature, the event, the version, then whether the ticket was used. A ticket bought after the download
  still passes: its signature is real. A newer version beats an older one.
- **Syncing:** scans wait on the phone. The server's answer says when the phone should fetch a new pack (`wantPack`). Times are corrected to the server's clock. The earliest scan wins; the other is flagged.
- **What no design removes:** two offline phones can both let one ticket in, which shows at the next sync. A phone can't know about a
  change made after its last sync. Ending transfers 1 hour before doors closes most of that gap, and the scanner asks for a new sync
  when its pack is older than the cut-off.

## Backend

- **Tables:** events, event_reviews_by_nexa, ticket_types, promo_codes, promo_uses, ticket_reservations, tickets, ticket_transfers,
  campus_groups; Part B: event_staff, check_ins, check_in_conflicts, event_updates, event_settlements, early_payouts,
  trusted_organisers, event_feedback.
- **Places:** sold + reserved can never pass the tier's quantity or the event's capacity. Checked under a lock on the event's row.
- **Orders:** type `ticket`, through F6. One order is one event. The price is worked out once, when the places are reserved.
- **Fee:** 5% + ₦10 on what the order comes to after discounts, from the organiser. None on free orders or Nexa's own events.
- **Ledger:** new account `event_proceeds` (per organiser). Sale: payments clearing → event proceeds (net) + platform revenue (fee).
  Part B: proceeds → seller available (early, or after the hold); proceeds and platform revenue → refunds. New account
  `event_reserve`: Nexa's own money, set aside to cover early payouts.
- **Cancelled after an early payout:** buyers are refunded in full from (1) the money still held and Nexa's fee, (2) the organiser's
  other earnings, (3) the reserve. What the reserve paid becomes the organiser's debt, taken from later earnings; no
  new paid events until it is cleared. The server refuses an early payout that would take the total paid out early above the reserve.
- **Signing keys:** one pair per event, made when it is published, private half in the server's secret store.
- **The debt in the mock** is a record of what the reserve covered less what was taken back. The real ledger should use
  `seller_receivable` (question L1 in `docs/backend/ledger-design.md`).
- **Join link:** never in an event answer. Only `POST /v1/me/tickets/{id}/join`, for a holder, from 30 minutes before. It counts as
  attending, so it isn't a GET.

## Rules

Owner's decisions (fixed): event kinds, organisers, ticket options, offline QR, part before and rest after, the fee, the three refund
policies, full refunds on cancellation, free transfers without resale.

| #   | Rule (default, not final)                                                                                                                                                                                              |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| E1  | Trusted organiser: identity Tier 1, 18+, payout account 7 days old, no debt, no upheld dispute or cancelled event in 12 months, and 3 past paid events (1 with the Verified seller badge). Nexa can grant or remove it |
| E2  | Early payout: up to 30% of net sales and ₦500,000 per event, from 14 days until 24 hours before, in the weekly payout. Above ₦200,000 two admins                                                                       |
| E3  | Cancelled after an early payout: see Backend. Reserve ₦2,000,000 in the mock, changed by a super-admin                                                                                                                 |
| E4  | Hold after the event 48 hours, also the time to report a problem. A paid in-person event with no check-ins waits for Nexa                                                                                              |
| E5  | Nexa's fee is given back when an event is cancelled. The provider's own charge: accountant                                                                                                                             |
| E6  | Refund by policy: the whole order, only if none of its tickets was transferred or used. To whoever paid                                                                                                                |
| E7  | Postponed: tickets stay valid; refunds until 7 days after the new date is announced, or 24 hours before the new start if sooner; no new date in 30 days cancels it; early payouts freeze                               |
| E8  | A new date always counts as postponing. A new venue gives the same refund window                                                                                                                                       |
| E9  | Transfers stop 1 hour before doors, or when an online event's join link opens; never after check-in; pending ones end after 48 hours                                                                                   |
| E10 | Invite by phone: the sender shares the link (SMS stays for security and payouts); only that number can claim it; Nexa never says whether a number has an account                                                       |
| E11 | Tables: one QR per seat, each can be transferred; one price, one fee, refunded as a whole                                                                                                                              |
| E12 | The QR doesn't refresh at launch. The token has a format number, so it can later                                                                                                                                       |
| E13 | Nexa reviews: an organiser's first event, more than 500 places, a ticket above ₦50,000, 18+, reported events, a new title or venue after approval                                                                      |
| E14 | 18+: every holder confirms, also whoever accepts a transfer. Known under 18: refused. Door staff see "Check ID"                                                                                                        |
| E15 | Under-18 organisers: free events only                                                                                                                                                                                  |
| E16 | Paid tickets need identity Tier 1 and a payout account                                                                                                                                                                 |
| E17 | Campus group: name, campus, one verified student in charge, who receives the money. Nexa approves it with its first event                                                                                              |
| E18 | 10 tiers per event, 10 tickets per order, 2 free RSVPs per person, ₦100 smallest ticket, one promo code per order, which may apply to early bird prices                                                                |
| E19 | Join link 30 minutes before the start. Opening it counts as attending                                                                                                                                                  |
| E20 | 5 questions at most, none asking for ID or bank details; answers deleted after 90 days. Sharing contacts is a separate tick, off, and doesn't move with a transfer                                                     |
| E21 | Event reviews: checked-in guests, 14 days, shown on the organiser; never in product ratings or the Verified badge                                                                                                      |
| E22 | No R8 commission on tickets, and they don't count towards Earner levels                                                                                                                                                |

## How to build it

- Contract, then the mock server with its money, overselling and signature tests, then screens.
- The app never works out a price, discount, fee, total, place count, deadline or what is allowed: it shows what the server sends.
- **Part A:** this card, contract, creation, Nexa review (Dev settings plays Nexa), event page, discovery, ticket types, checkout, My
  tickets, transfers. **Part B:** everything else.

**As built:** both parts, `docs/decisions.md` 2027-01-01. Screens: `docs/screenshots/r15/`.

## Done when

- Organisers of every kind can create, publish and run in-person and online events with every ticket option.
- Tickets can't be oversold, check-in works fully offline, and transferred or refunded tickets are refused at the door.
- Refunds follow each event's policy, cancelled events refund everyone in full, and money pays out part before (trusted only) and the
  rest after the event.
- With `events` off there is no trace of any of it.

## Watch out for

- **Don't switch it on with the mock's money rules unreviewed:** refunds, early payouts and settlement need the owner's review.
- **The concert (Part 9 #11) needs real ticketing by March 1.** This module is screens and a pretend server; it can't sell a real
  ticket until the backend, D-01 and the money reviews are done.
- **For the lawyer:** holding ticket money for weeks or months (D-01); the early payout reserve and debt; "No refunds" under consumer
  law; 18+ events; under-18s accepting the ticket terms; attendee data (NDPA). "Event organiser terms" and "Ticket terms" are DRAFT.
- **For the accountant:** the provider's charge on refunded tickets; the two new accounts.
- Bank disputes can arrive months after an event, when the money has been paid out.
- Checking a signature on a cheap Android phone must be measured on a real one.

## Will not build

Hybrid events, resale, seat maps, streaming, re-entry after leaving, partial refunds.
