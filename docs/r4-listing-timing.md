# R4 listing time (target: under 2 minutes on a mid-range Android)

Spec R4: "Listing takes under 2 minutes on a mid-range Android." This is an estimate from the
built flow. **The measurement on a real mid-range Android phone is still owed** (the cloud
container has no emulator; same as the F11 measurements in `docs/performance-f11.md`).

## The fastest path (a seller with saved delivery options)

| Step        | What the seller does                                                                 | Taps   | Typing              |
| ----------- | ------------------------------------------------------------------------------------ | ------ | ------------------- |
| Type        | Store tab → Add product → Physical item                                              | 3      | —                   |
| 1. Photos   | Choose photos → pick 3 in the phone's gallery → Next                                 | 5      | —                   |
| 2. Details  | Suggest a title from my photo → Use this (title and category) → price → stock → Next | 5      | price, stock        |
| 3. Delivery | "Use my usual delivery options" is already on → Next                                 | 1      | —                   |
| 4. Publish  | Done (Public is preselected)                                                         | 1      | —                   |
| **Total**   |                                                                                      | **15** | **2 short numbers** |

Without the suggestion: type a title (about 20 characters) and tap a category chip.
First listing ever (no saved options): one delivery option (pick a kind, choose states, fee,
days) adds about 8 taps and 2 numbers; "Save these as my usual options" makes later listings
take the fast path.

## Estimate

At 2–4 seconds a tap or a short number (people reading the screen for the first time are
slower), plus the phone's gallery (about 10 s) and photo uploads running while the seller
fills in Details (shrunk to 1600 px, JPEG 80%, usually 200–500 KB each on 3G/4G):

- fast path: **about 45–75 seconds**;
- first listing with a new delivery option: **about 75–110 seconds**;
- with sizes and colours (e.g. 3 sizes × 2 colours, 6 stock numbers): add about 40–60 s.
  Options are optional and live on their own screen, so they don't slow the basic listing.

The server round trips in the mock are 300 ms each (4 saves). The vision suggestion is a
server call: if it is slow or unavailable the seller just types (`SUGGESTION_UNAVAILABLE`
never blocks).

## How to measure on a phone

Release build on a mid-range Android (e.g. 3–4 GB RAM, Helio G85 / Snapdragon 680 class),
mock mode with `EXPO_PUBLIC_MOCK_DELAY_MS=300`, Dev settings → Flag: Physical items on, as
Adaeze (saved delivery options). Start a stopwatch on Store → Add product, stop when the
published screen shows. Three runs, by someone who has not seen the flow before and by the
owner. Record the times here.

| Run | Who | Phone | Path | Time |
| --- | --- | ----- | ---- | ---- |
| —   | —   | —     | —    | owed |
