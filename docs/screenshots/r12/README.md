# R12 screenshots (the Earner system)

Admin panel in Chromium (Playwright, 1280 × 800, double resolution), against the shared mock server
with the five R12 flags on. The panel has one (light) theme.

**The app screenshots are still owed** (Parts A and B, Android, light and dark). On 2026-12-22 no
Android device could be reached: the cloud container has no emulator, no computer was connected,
and Expo's cloud simulators aren't available on the project's Expo account yet (waitlist). The list
to take is at the end.

Look at these first: 61 (challenge builder), 64 (claims), then 68 to 71 (an airdrop from refused to
sent).

### 20-admin-levels

Earner levels: every seller, level, completed sales and linked orders (super-admin).

![20-admin-levels](20-admin-levels.png)

### 21-admin-level-detail

One seller: three orders from a linked account are left out automatically; the others count.

![21-admin-level-detail](21-admin-level-detail.png)

### 22-admin-fraud-reset

Fraud reset: one order ticked; needs a reason and the typed store name.

![22-admin-fraud-reset](22-admin-fraud-reset.png)

### 60-admin-challenges

Challenges: draft, upcoming, running and ended, with who joined and who is at the goal.

![60-admin-challenges](60-admin-challenges.png)

### 61-admin-challenge-builder

New challenge, filled in: goal, dates, who can join, reward and winner limit.

![61-admin-challenge-builder](61-admin-challenge-builder.png)

### 62-admin-challenge-winners

An ended challenge: the rules, and the winners with the state of each hoodie.

![62-admin-challenge-winners](62-admin-challenge-winners.png)

### 63-admin-challenge-publish

Publishing a draft needs a reason; after that it can’t be edited.

![63-admin-challenge-publish](63-admin-challenge-publish.png)

### 64-admin-reward-claims

Reward claims: stock per size (XXL is out) and the queue. Phone numbers are masked.

![64-admin-reward-claims](64-admin-reward-claims.png)

### 65-admin-mark-shipped

Mark shipped: the tracking note goes to the seller, the reason to the audit log.

![65-admin-mark-shipped](65-admin-mark-shipped.png)

### 66-admin-hoodie-stock

Update hoodie stock, per size.

![66-admin-hoodie-stock](66-admin-hoodie-stock.png)

### 67-admin-airdrops

Airdrops: the budget left this month, the caps, and every proposal.

![67-admin-airdrops](67-admin-airdrops.png)

### 68-admin-airdrop-over-cap

Error: ₦60,000 each is over the ₦50,000 cap, so the server refuses it.

![68-admin-airdrop-over-cap](68-admin-airdrop-over-cap.png)

### 69-admin-airdrop-waiting

Waiting: Femi proposed it, so Femi can’t approve it.

![69-admin-airdrop-waiting](69-admin-airdrop-waiting.png)

### 70-admin-airdrop-approve

Ifeoma, a different finance admin, approves with a reason.

![70-admin-airdrop-approve](70-admin-airdrop-approve.png)

### 71-admin-airdrop-sent

Sent: who proposed, who approved, and one ledger posting per seller.

![71-admin-airdrop-sent](71-admin-airdrop-sent.png)

### 72-admin-leaderboard-exclusions

Leaderboards: a seller left out by Nexa, with the reason and Let back in.

![72-admin-leaderboard-exclusions](72-admin-leaderboard-exclusions.png)

### 73-admin-flags

Feature flags: each part of R12 has its own switch.

![73-admin-flags](73-admin-flags.png)

## Still to take on Android

- **Part A:** the Earner section at each level and near a threshold; How levels work; the badge on
  the store page and on a card; the level-up moment; the Earner card (story and square, figures off
  and on); the share sheet.
- **Part B:** the leaderboards hub (filters, Your rank); leaderboard privacy with its preview;
  challenges list; a challenge in progress (milestones) and won; the claim and its tracker; the
  airdrop moment and its Earnings entry.
