# Ledger design

> **DRAFT: must be reviewed by the senior backend engineer and an accountant before any code**

2026-12-23. Based on the spec (F6, F7, Part 6 to 8), the decisions log and the rules the mock follows today. Nothing here is
built. Names of tables: `data-model.md`. Open questions are numbered L1 to L13 at the end; "D-xx" is `open-decisions.md`.

## 1. The rules of the ledger

1. **Only the ledger module moves money.** Other modules ask it ("record this sale"); none writes its tables.
2. **Double entry.** Every event is one transaction whose debits equal its credits, in whole kobo, NGN only.
3. **Nothing is changed or deleted.** A mistake is corrected by a new, opposite transaction.
4. **One event, one key.** Each transaction has a unique key made from the event (section 6). Posting it again does nothing.
5. **The change and its posting are one database transaction.** An order is never "paid" without its entries, or the reverse.
6. **People's balances never go below zero.** What someone owes Nexa is its own account, `seller_receivable`.
7. **The app never calculates.** Earnings, dates and reasons come from here.

What the database itself must enforce: a transaction that doesn't balance is refused when it commits; entries can't be updated
or deleted, not even by the API's own database user; amounts are above zero; keys are unique; a person's balance can't go below zero.

## 2. Accounts

"Side" is the side on which the balance grows. Owner: whose money the balance describes.

| Account             | Side   | One per  | What it says                                                     | In the mock          |
| ------------------- | ------ | -------- | ---------------------------------------------------------------- | -------------------- |
| `payments_clearing` | debit  | provider | Money sitting with the payment provider                          | Yes                  |
| `nexa_bank`         | debit  | Nexa     | Nexa's own money, once it leaves the provider                    | **New**              |
| `seller_pending`    | credit | person   | Earned, still in the hold                                        | Yes                  |
| `seller_available`  | credit | person   | Goes out with the next payout                                    | Yes                  |
| `escrow_hold`       | credit | person   | Held for a service order or a bank dispute                       | Yes                  |
| `seller_receivable` | debit  | person   | What a person owes Nexa after a refund of money already paid out | **New**: see L1      |
| `referral_payable`  | credit | person   | Referral pay that isn't due yet, or under review                 | Yes                  |
| `payouts_clearing`  | credit | person   | A payout on its way to the bank                                  | Yes                  |
| `campaign_escrow`   | credit | campaign | A campaign's budget                                              | Yes, per owner       |
| `event_proceeds`    | credit | person   | Ticket money, held until after the event (R15, proposed)         | Yes                  |
| `event_reserve`     | credit | Nexa     | Nexa's own money behind early payouts (R15, proposed)            | Yes                  |
| `courier_payable`   | credit | Nexa     | Delivery money the buyer paid and a courier will bill            | **New**: see L2      |
| `refunds`           | credit | Nexa     | Refunds decided, not yet confirmed by the provider               | Shown, not used      |
| `platform_revenue`  | credit | Nexa     | Nexa's fees                                                      | Yes                  |
| `processor_fees`    | debit  | Nexa     | What the provider charges                                        | Shown, not used: L3  |
| `marketing_budget`  | debit  | Nexa     | What Nexa gives away: airdrops, ambassadors, its own campaigns   | Yes                  |
| `tax_payable`       | credit | Nexa     | VAT and tax withheld, if the accountant says so                  | **New**, maybe empty |

The new accounts and posting kinds are in the draft Prisma schema. They join the contract's `LedgerAccountKey` when the panel shows
them.

**The check that ties it together:** what Nexa has (`payments_clearing` + `nexa_bank`) equals what it owes others, plus fees
earned, less costs, spending and debts owed to it. It is the same as "all debits equal all credits".

## 3. Every money event

**P** price paid · **F** Nexa's fee, 5% rounded to the nearest kobo + ₦10 · **N** = P − F, always worked out by
subtraction so the parts add up. The example is a ₦10,000.00 sale: F = ₦510.00, N = ₦9,490.00.

### Buying

| Event                                          | Debit                                | Credit                                                                      | Example                 |
| ---------------------------------------------- | ------------------------------------ | --------------------------------------------------------------------------- | ----------------------- |
| Digital sale, bundle, pay what you want        | `payments_clearing` P                | `seller_pending` N, `platform_revenue` F                                    | 10,000 = 9,490 + 510    |
| Tip                                            | the same, on the tip (D-20)          |                                                                             |                         |
| Membership payment, first, renewal, upgrade    | the same, for each paid invoice      |                                                                             |                         |
| Physical order, the seller delivers, or pickup | `payments_clearing` items + delivery | `seller_pending` items + delivery − F, `platform_revenue` F                 | F is on the items only  |
| Physical order, a courier delivers             | `payments_clearing` items + courier  | `seller_pending` items − F, `platform_revenue` F, `courier_payable` courier |                         |
| Service order, each month of a retainer        | `payments_clearing` P                | `escrow_hold` N, `platform_revenue` F                                       |                         |
| The provider's charge **c**                    | `processor_fees` c                   | `payments_clearing` c                                                       | Posted with the payment |
| The courier's bill **b**                       | `courier_payable` b                  | `payments_clearing` or `nexa_bank` b                                        | A difference: D-27      |
| Paid twice, or paid after the order closed     | `payments_clearing` P                | `refunds` P                                                                 | Then refunded in full   |

Free items make no posting. A failed or abandoned payment makes none either.

### Money becomes available

| Event                                                      | Debit                | Credit                |
| ---------------------------------------------------------- | -------------------- | --------------------- |
| The hold ends, or a physical order is confirmed            | `seller_pending` N   | `seller_available` N  |
| Service approved, 72 hours over, or decided for the seller | `escrow_hold` N      | `seller_available` N  |
| The person owes something: taken first **(L1)**            | `seller_available` x | `seller_receivable` x |

### Refunds and bank disputes

| Event                                        | Debit                                                                                    | Credit                   |
| -------------------------------------------- | ---------------------------------------------------------------------------------------- | ------------------------ |
| Refund decided, money still held             | `seller_pending` or `escrow_hold` N, `platform_revenue` F                                | `refunds` P              |
| Refund decided, money available or paid out  | `seller_available` as far as it goes, `seller_receivable` the rest, `platform_revenue` F | `refunds` P              |
| The provider confirms the refund             | `refunds` P                                                                              | `payments_clearing` P    |
| The provider refuses                         | No posting: the money stays in `refunds` and is tried again                              |                          |
| Courier order refunded, courier already paid | As above, and the courier's part from `platform_revenue` or the seller **(L4)**          |                          |
| Bank dispute opened, seller not paid yet     | `seller_pending` or `seller_available` N                                                 | `escrow_hold` N          |
| The provider takes the money at once         | `refunds` P (it can be below zero until the decision)                                    | `payments_clearing` P    |
| Dispute lost                                 | `escrow_hold` N (or available, then receivable), `platform_revenue` F                    | `refunds` P              |
| Dispute won                                  | `payments_clearing` P; `escrow_hold` N                                                   | `refunds` P; where N was |
| The bank's dispute charge                    | `processor_fees`                                                                         | `payments_clearing`      |

**Partial refunds aren't allowed today** (D-19). If they are approved later: for **r** out of P, the fee part is F × r ÷ P rounded
down, the seller's part is r minus that. The refund that completes P takes whatever is left of each, so nothing is lost to rounding.

### Payouts

| Event                                | Debit                                      | Credit                               |
| ------------------------------------ | ------------------------------------------ | ------------------------------------ |
| Payout created                       | `seller_available` A                       | `payouts_clearing` A                 |
| The provider confirms it             | `payouts_clearing` A                       | `payments_clearing` A                |
| The transfer charge                  | `processor_fees`                           | `payments_clearing`                  |
| Failed, being tried again, or frozen | No posting: it stays in `payouts_clearing` |                                      |
| Given up, or cancelled               | `payouts_clearing` A                       | `seller_available` A                 |
| The bank sends it back after "paid"  | `payments_clearing` A                      | `payouts_clearing` A, then as failed |

### Referrals, ambassadors, airdrops, corrections

**C** = a quarter of the 5% part, rounded down. On ₦10,000.00: 5% is ₦500.00, C is ₦125.00. Nexa keeps ₦385.00 of its ₦510.00.

| Event                                         | Debit                                                         | Credit                                    |
| --------------------------------------------- | ------------------------------------------------------------- | ----------------------------------------- |
| Commission (services: when released)          | `platform_revenue` C                                          | `referral_payable` C                      |
| The sale is complete                          | `referral_payable` C                                          | `seller_available` C                      |
| Refunded before that, or the referral refused | `referral_payable` C                                          | `platform_revenue` C                      |
| Refunded once available, not paid out         | `seller_available` C                                          | `platform_revenue` C                      |
| Refunded after it was paid out                | `seller_receivable` C, taken **only from later referral pay** | `platform_revenue` C                      |
| Ambassador's month approved                   | `marketing_budget`                                            | `seller_available`                        |
| Airdrop, one transaction for each person      | `marketing_budget`                                            | `seller_available`                        |
| Correction by two people                      | the chosen account                                            | the chosen account, never a buyer's money |
| A debt Nexa gives up on (two people)          | `platform_revenue`                                            | `seller_receivable`                       |
| Nexa moves its own money out of the provider  | `nexa_bank`                                                   | `payments_clearing`                       |
| VAT on Nexa's fee, if it applies (D-13)       | `platform_revenue`                                            | `tax_payable`                             |

Nexa may only move out what is its own: never more than `payments_clearing` less everything owed to people. The panel should show
that number, and no one should be able to go past it.

### Events (R15, proposed)

| Event                                                        | Debit                                     | Credit                                   |
| ------------------------------------------------------------ | ----------------------------------------- | ---------------------------------------- |
| Ticket order paid                                            | `payments_clearing` P                     | `event_proceeds` N, `platform_revenue` F |
| Refund by policy, or the event is cancelled                  | `event_proceeds` N, `platform_revenue` F  | `refunds` P, then the refund as above    |
| Early payout E approved                                      | `event_proceeds` E                        | `seller_available` E                     |
| Settled, 48 hours after the end                              | `event_proceeds`, what is left            | `seller_available`                       |
| Nexa sets money aside (made smaller: the other way round)    | `marketing_budget`                        | `event_reserve`                          |
| Cancelled after an early payout: their money doesn't cover E | `event_reserve`, the missing part         | `seller_available`, the same             |
| They earn again                                              | `seller_available`, what they owe at most | `event_reserve`                          |

**The promise: a buyer of a cancelled event always gets everything back.** An early payout is refused when everything paid early and not
settled, with it, would pass the reserve. The mock keeps the debt as covered less paid back; here it belongs in `seller_receivable`
(L1), opposite a reserve that is really smaller.

### Campaigns (R14)

**B** budget · **G** = 10% of B, on top · **E** what one post earned · **U** what is left at the end. Example: B = ₦50,000,
G = ₦5,000, the owner pays ₦55,000.

| Event                                                        | Debit                                                          | Credit                                                                   |
| ------------------------------------------------------------ | -------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Funded                                                       | `payments_clearing` B + G                                      | `campaign_escrow` B, `platform_revenue` G                                |
| Nexa's own campaign                                          | `marketing_budget` B                                           | `campaign_escrow` B                                                      |
| Post approved: its highest pay is set aside                  | **No posting.** A `budget_reservations` row                    |                                                                          |
| Post refused for good, withdrawn, cancelled before the check | **No posting.** The reservation is closed                      |                                                                          |
| Views checked, the post earned E                             | `campaign_escrow` E                                            | `seller_pending` E (the clipper's). The rest of the reservation is freed |
| The 3-day hold ends                                          | `seller_pending` E                                             | `seller_available` E                                                     |
| Cancelled during the hold (fraud, deleted)                   | `seller_pending` E                                             | `campaign_escrow` E                                                      |
| Clipper's payout                                             | As any payout                                                  |                                                                          |
| Settled: unused budget and its share of the fee              | `campaign_escrow` U, `platform_revenue` G × U ÷ B rounded down | `refunds`, then the refund as above                                      |
| Settled, Nexa's own                                          | `campaign_escrow` U                                            | `marketing_budget` U                                                     |

**The promise: a campaign can never pay out more than its budget.** Three locks: approving a post locks the campaign's row and is
refused when `budget − reserved − paid` can't cover it; a post is paid at most what was set aside for it; and `campaign_escrow`
can't go below zero in the database.

A card dispute on a campaign's payment after clippers were paid has no money behind it. Who carries that loss is D-37.

## 4. When money is let go

| Kind                             | Waits in           | Let go by                                                       | Stopped by                                    |
| -------------------------------- | ------------------ | --------------------------------------------------------------- | --------------------------------------------- |
| Digital, bundle, tip, membership | `seller_pending`   | 3 days (D-14)                                                   | Bank dispute; an open refund request **(L5)** |
| Physical                         | `seller_pending`   | The buyer confirms, a pickup code, or 3 / 5 days after delivery | A return, a problem, a bank dispute           |
| Service                          | `escrow_hold`      | Approved, 72 hours after delivery, or decided for the seller    | A problem; the clock keeps what was left      |
| Referral                         | `referral_payable` | With the sale it comes from                                     | Under review                                  |
| Campaign pay                     | `seller_pending`   | 3 days after the count is checked                               | Cancelled by Nexa                             |
| Ambassador, airdrop, correction  | –                  | At once, after approval                                         | –                                             |

Every wait is a `holds` row with a reason. A timer job lets go what is due. A payout only takes what the ledger already shows as
available: it never works out dates itself.

**What a payout checks,** in this order: payouts switched on; the person isn't frozen; age and identity; a bank account that isn't
in its 24-hour hold; at least ₦1,000; the limit for the identity level. Referral, ambassador and campaign pay also need a
checked identity of 18 or over. It takes whole earnings, oldest first.

## 5. Where decision D-01 changes this design

What Nexa owes people stays the same in every case. The side that says **where the money is** changes.

| If money is held…                        | What changes                                                                                                                                                                                                                         |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **A.** in Nexa's balance at the provider | Nothing. The tables above are drawn for this                                                                                                                                                                                         |
| **B.** nowhere: split at payment         | `payments_clearing` holds only Nexa's fee. The seller is paid by the provider, so holds, refunds from held money, service escrow, campaigns and our weekly payouts need the provider's own delay feature, or can't exist as designed |
| **C.** by a licensed partner             | `payments_clearing` becomes an account per partner. Letting go and paying out are calls to the partner, and its messages join the webhooks                                                                                           |
| **D.** in Nexa's own protected account   | As A, with a bank account as the place, a daily proof that people's money is all there, and licence rules                                                                                                                            |

So: keep one small table that says which account money arrives in, and never write "payments_clearing" anywhere else. **Do not start
steps 4 and 5 before D-01 is answered**: B removes half of them.

## 6. Keys, webhooks and repeats

**A key names the event, not the attempt.**

| Event             | Key                                                                                                         |
| ----------------- | ----------------------------------------------------------------------------------------------------------- |
| Sale              | `sale:{order}`                                                                                              |
| Extra payment     | `duplicate:{payment}`                                                                                       |
| Provider's charge | `fee:{provider}:{reference}`                                                                                |
| Let go            | `release:{earning}`                                                                                         |
| Refund, and sent  | `refund:{refund}`, `refund-sent:{refund}`                                                                   |
| Bank dispute      | `chargeback:{reference}:{opened, won, lost}`                                                                |
| Payout, and paid  | `payout:{payout}`, `payout-paid:{payout}`                                                                   |
| Payout sent back  | `payout-returned:{provider event}`                                                                          |
| Commission        | `commission:{referral}:{order}`                                                                             |
| Airdrop           | `airdrop:{airdrop}:{person}`                                                                                |
| Ambassador        | `ambassador:{period}`                                                                                       |
| Correction        | `adjustment:{adjustment}`                                                                                   |
| Campaign          | `campaign-funding:{campaign}`, `campaign-pay:{post}`, `campaign-void:{post}`, `campaign-settled:{campaign}` |

**A provider's message (webhook):**

1. Check the signature on the raw body. Wrong: 401, and nothing else happens.
2. Store the message; `(provider, event id)` is unique. Seen before: answer 200 and stop.
3. Answer 200 at once. A worker does the rest.
4. **Ask the provider** for the payment's real state. The message is only a hint. Compare reference, amount and currency with the
   order: a difference goes to a person, never through.
5. Lock the order's row. Move its state **forward only**; a late "pending" can't undo "paid".
6. In the same transaction: state, ledger, access to the content, and a line in the outbox. Notifications go out from the outbox.

A sweep asks the provider about every payment and payout that has waited too long, because messages get lost.

**A request from an app** carries an `Idempotency-Key`: same key and same body, the first answer again; same key and another body,
409; still running, the second waits. Keep keys for at least 24 hours, and for payouts and refunds for ever, on the record itself.

**Calls to the provider** carry our own reference. After a timeout, ask what happened. **Never send a transfer again just because no
answer came.**

**Locks,** always in this order, so two jobs can't block each other: order or campaign, then people's accounts by ID. People's
balances are kept on the account row and changed under the lock. Nexa's own accounts are not: every sale touches them, so
their balance is added up from the entries (with a daily total to start from).

## 7. Reconciliation

| When                | Check                                                                                                   | If it fails                                         |
| ------------------- | ------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| Every hour          | All debits equal all credits; no person below zero; the kept balance equals the sum of entries          | Alarm, payouts stop                                 |
| Every night         | Each line of the provider's statement matches one transaction, by reference and amount, and the reverse | A row in `reconciliation_items` for a person        |
| Every night         | The provider's real balance equals `payments_clearing`                                                  | Alarm. Payouts stop above an agreed amount **(L6)** |
| Every night         | For each campaign: funded = paid + set aside + free, and later paid + returned                          | Alarm, that campaign stops                          |
| Every night         | Analytics totals equal the ledger, to the kobo                                                          | Recalculate                                         |
| Before a payout run | The provider's balance covers the whole run                                                             | The run waits; someone is told                      |

Go or no-go 2 asks for seven days in beta with no unexplained difference.

## 8. Tests the engineer must write

**Properties** (thousands of random histories; keep the failing seed):

1. Every transaction balances, and so does the whole ledger, after any order of events.
2. No person's balance and no campaign's escrow goes below zero.
3. Running any event twice, or a whole history twice, changes nothing.
4. Events that arrive late, doubled or in the wrong order end in the same state.
5. A full refund at any moment leaves the seller with nothing from that sale and the buyer with everything back.
6. **A campaign can never pay out more than its funded budget**, with approvals, checks and cancellations at the same time.
7. A post is never paid more than was set aside for it.
8. Nobody is paid above their level's limit, in any month.
9. Price = seller + fee + courier, for every price from ₦100 to ₦500,000, to the kobo.
10. A referral never costs Nexa more than its fee on that sale.

**Replay and concurrency** (against real Postgres, not a pretend one):

- The same webhook 100 times at once: one posting, one access. The mock has this test to copy.
- Two payments for one order; a payment after the order closed; success, then failure, for one payment.
- A payout run started twice; a crash after the provider said yes and before we saved it; a transfer that times out.
- A refund while a payout is being created; a dispute decided while the buyer opens a bank dispute.
- 100 approvals for the last piece of a budget. 100 buyers for 10 items.
- A real copy of provider messages, recorded in its test mode, replayed in random order.

**The database refuses:** an unbalanced transaction, a changed entry, a deleted entry, a repeated key.

Useful as a second opinion: the mock's own tests (`packages/mocks/src/__tests__`) already say what each rule should give, to the
kobo.

## 9. Questions for the review

| ID  | Question                                                                                                                                                                      | My suggestion                                                                          | Who                  |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- | -------------------- |
| L1  | The mock lets "available" go below zero after a refund of paid-out money. The spec says it never may. Use `seller_receivable`? The app keeps showing one figure, the server's | Yes                                                                                    | Engineer, accountant |
| L2  | The mock counts the courier's money as Nexa's fee. Use `courier_payable`, and show the seller a separate "Courier" line?                                                      | Yes. The line needs one new field in the contract                                      | Owner, accountant    |
| L3  | The provider's charge isn't counted anywhere yet (D-10)                                                                                                                       | Post it from day one, whoever pays                                                     | Owner, accountant    |
| L4  | The seller sent a wrong item and a courier was paid. Who loses that money?                                                                                                    | The seller, if it was their fault (R5-5 says the buyer gets it back)                   | Owner                |
| L5  | Should an open refund request stop the 3-day hold from ending? Today only a bank dispute does                                                                                 | Yes, together with D-14                                                                | Owner                |
| L6  | At what difference do payouts stop by themselves?                                                                                                                             | Any difference is an alarm; above ₦10,000 they stop                                    | Owner, engineer      |
| L7  | Is the fee income on the day of payment, or when the sale can no longer be refunded?                                                                                          | The accountant's answer. A second account, "fee not yet earned", would handle it       | Accountant           |
| L8  | Physical orders wait in `seller_pending`, services in `escrow_hold`. Make them the same?                                                                                      | Leave: each works, and the seller sees the right words                                 | Engineer             |
| L9  | Whose money is in `marketing_budget`? Nexa must really have it with the provider before it is given away                                                                      | Refuse an airdrop when Nexa's own share can't cover it                                 | Owner, accountant    |
| L10 | Someone owes money and never sells again. When is it written off?                                                                                                             | After 12 months, two people                                                            | Owner, accountant    |
| L11 | Payment by bank transfer of a wrong amount                                                                                                                                    | Too little or too much: nothing is delivered, all of it goes back                      | Engineer, provider   |
| L12 | How long must entries be kept, also after an account is deleted (D-47)?                                                                                                       | Keep; replace the person's name with a code                                            | Lawyer, accountant   |
| L13 | R15: is the event reserve a cost when it is set aside, or only when it is used? And may it come from `marketing_budget`, as in the mock?                                      | Set aside from Nexa's own money in `nexa_bank`; a cost only when a debt is written off | Owner, accountant    |

## Sign-off

| Who                           | Date | Result |
| ----------------------------- | ---- | ------ |
| Senior backend engineer       |      |        |
| Accountant                    |      |        |
| Independent payments engineer |      |        |
| Owner                         |      |        |
