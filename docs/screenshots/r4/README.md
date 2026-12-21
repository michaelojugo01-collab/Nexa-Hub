# R4 screenshots: physical products (listing, sizes and colours, stock, buyers, web, admin)

Web build of the app (react-native-web, mock mode) at 360 × 800 dp, the public web pages
(Next.js, mock mode) at 360 × 800 and the admin panel at 1280 × 800, taken with Playwright.
The cloud container has no Android emulator; the owner approved the web build. The
`physicalProducts` flag was switched on (Dev settings → Flag: Physical items); with it off
there is no trace of physical items. Dark versions of the main screens end in `-dark`.

**Look at first:** 02–07 (the four listing steps), 09–10 (sizes and colours), 11 and 14
(inventory and changing stock), 16, 20, 21 and 23 (what buyers see: in stock, sold out
for one pairing, Notify me, Only N left), 28 (web) and 32–36 (admin Remove and strike).

**01-type-picker.png** — Add product: the type picker scrolled to "Physical items" (a server type, listed only while the flag is on).

![Add product: the type picker scrolled to "Physical items" (a server type, listed only while the flag is on).](01-type-picker.png)

**02-listing-photos.png** — Listing step 1 of 4, Photos: 3 of 5, the cover badge, arrows to reorder, Make cover, remove; Take a photo / Choose photos.

![Listing step 1 of 4, Photos: 3 of 5, the cover badge, arrows to reorder, Make cover, remove; Take a photo / Choose photos.](02-listing-photos.png)
![Listing step 1 of 4, Photos: 3 of 5, the cover badge, arrows to reorder, Make cover, remove; Take a photo / Choose photos. (dark)](02-listing-photos-dark.png)

**03-listing-details.png** — Step 2, Details: Suggest a title from my photo, title, category chips from the server and the "Not allowed" line.

![Step 2, Details: Suggest a title from my photo, title, category chips from the server and the "Not allowed" line.](03-listing-details.png)
![Step 2, Details: Suggest a title from my photo, title, category chips from the server and the "Not allowed" line. (dark)](03-listing-details-dark.png)

**04-listing-suggestion.png** — The server's suggestion card with its "not sure" badge; nothing is filled in until the seller taps Use this.

![The server's suggestion card with its "not sure" badge; nothing is filled in until the seller taps Use this.](04-listing-suggestion.png)

**05-listing-delivery-defaults.png** — Step 3, Delivery: "Use my usual delivery options" on, showing the store defaults; parcel size.

![Step 3, Delivery: "Use my usual delivery options" on, showing the store defaults; parcel size.](05-listing-delivery-defaults.png)

**06-listing-delivery-own.png** — Delivery with defaults off: option editor (pickup / delivery in an area / nationwide), states, fee, days, note, Save as my usual options.

![Delivery with defaults off: option editor (pickup / delivery in an area / nationwide), states, fee, days, note, Save as my usual options.](06-listing-delivery-own.png)

**07-listing-publish-summary.png** — Step 4, Check and publish: photo, price, In stock badge, photos/category/delivery with Edit, who can see it.

![Step 4, Check and publish: photo, price, In stock badge, photos/category/delivery with Edit, who can see it.](07-listing-publish-summary.png)

**08-listing-publish-needs-cover.png** — Publishing a draft with no photos: the server says COVER_REQUIRED and the screen goes back to Photos with the message.

![Publishing a draft with no photos: the server says COVER_REQUIRED and the screen goes back to Photos with the message.](08-listing-publish-needs-cover.png)

**09-variant-editor.png** — Sizes and colours: two options with their choices, presets, add a choice; 6 pairings.

![Sizes and colours: two options with their choices, presets, add a choice; 6 pairings.](09-variant-editor.png)
![Sizes and colours: two options with their choices, presets, add a choice; 6 pairings. (dark)](09-variant-editor-dark.png)

**10-variant-rows.png** — The pairings: stock and an optional price per pairing (empty uses the item's price).

![The pairings: stock and an optional price per pairing (empty uses the item's price).](10-variant-rows.png)

**11-inventory.png** — Inventory: All / Low / Out with the server's counts; each row has a status badge (icon and words) and the stock.

![Inventory: All / Low / Out with the server's counts; each row has a status badge (icon and words) and the stock.](11-inventory.png)
![Inventory: All / Low / Out with the server's counts; each row has a status badge (icon and words) and the stock. (dark)](11-inventory-dark.png)

**12-inventory-low-filter.png** — Inventory filtered to Low (at or below 3, the server's threshold).

![Inventory filtered to Low (at or below 3, the server's threshold).](12-inventory-low-filter.png)

**13-stock-item.png** — One item's stock: status, count and the history of changes with reasons.

![One item's stock: status, count and the history of changes with reasons.](13-stock-item.png)
![One item's stock: status, count and the history of changes with reasons. (dark)](13-stock-item-dark.png)

**14-adjust-stock-sheet.png** — Change stock sheet: add / remove / set count, quantity, reason chips, note; the server checks the expected count.

![Change stock sheet: add / remove / set count, quantity, reason chips, note; the server checks the expected count.](14-adjust-stock-sheet.png)

**15-buyer-product-own.png** — The seller viewing their own physical product: "This is your product" instead of the action.

![The seller viewing their own physical product: "This is your product" instead of the action.](15-buyer-product-own.png)
![The seller viewing their own physical product: "This is your product" instead of the action. (dark)](15-buyer-product-own-dark.png)

**16-buyer-product.png** — Buyer product page: photo gallery with dots, In stock badge, description, delivery options, the price and Message the seller.

![Buyer product page: photo gallery with dots, In stock badge, description, delivery options, the price and Message the seller.](16-buyer-product.png)
![Buyer product page: photo gallery with dots, In stock badge, description, delivery options, the price and Message the seller. (dark)](16-buyer-product-dark.png)

**17-buyer-delivery.png** — Delivery options, the "ordering comes in a later update" notice and the store card.

![Delivery options, the "ordering comes in a later update" notice and the store card.](17-buyer-delivery.png)

**18-buyer-photo-zoom.png** — Photo zoom: pinch to zoom, drag to move, Reset, Close.

![Photo zoom: pinch to zoom, drag to move, Reset, Close.](18-buyer-photo-zoom.png)

**19-buyer-variants-from.png** — Variants: Size and Colour chips, "From ₦18,000" (the server's lowest price).

![Variants: Size and Colour chips, "From ₦18,000" (the server's lowest price).](19-buyer-variants-from.png)

**20-buyer-variant-sold-out.png** — L · Indigo chosen: the server says it is sold out (₦19,500 for L); Notify me when back.

![L · Indigo chosen: the server says it is sold out (₦19,500 for L); Notify me when back.](20-buyer-variant-sold-out.png)

**21-buyer-sold-out-notify.png** — A sold-out product stays visible with Notify me when back.

![A sold-out product stays visible with Notify me when back.](21-buyer-sold-out-notify.png)
![A sold-out product stays visible with Notify me when back. (dark)](21-buyer-sold-out-notify-dark.png)

**22-buyer-alert-on.png** — After Notify me: "We'll let you know when it's back" and Stop telling me.

![After Notify me: "We'll let you know when it's back" and Stop telling me.](22-buyer-alert-on.png)

**23-buyer-only-few-left.png** — "Only 2 left" at or below the threshold; never an exact count above it.

!["Only 2 left" at or below the threshold; never an exact count above it.](23-buyer-only-few-left.png)

**24-search-physical.png** — Search "adire" filtered to physical items: cards with From prices and stock badges.

![Search "adire" filtered to physical items: cards with From prices and stock badges.](24-search-physical.png)
![Search "adire" filtered to physical items: cards with From prices and stock badges. (dark)](24-search-physical-dark.png)

**25-search-filter-sheet.png** — Filters: What kind (anything / digital / physical), In stock only, Delivers to (states).

![Filters: What kind (anything / digital / physical), In stock only, Delivers to (states).](25-search-filter-sheet.png)

**26-home-physical.png** — Home: "New in physical items" (a server section; older apps skip it).

![Home: "New in physical items" (a server section; older apps skip it).](26-home-physical.png)
![Home: "New in physical items" (a server section; older apps skip it). (dark)](26-home-physical-dark.png)

**27-store-stock-badges.png** — Store page grid: physical cards with From prices, Only 2 left and Sold out badges.

![Store page grid: physical cards with From prices, Only 2 left and Sold out badges.](27-store-stock-badges.png)

**28-web-product-physical.png** — Public web product page: photos, From price, In stock, options, delivery.

![Public web product page: photos, From price, In stock, options, delivery.](28-web-product-physical.png)
![Public web product page: photos, From price, In stock, options, delivery. (dark)](28-web-product-physical-dark.png)

**29-web-product-options-delivery.png** — Web: delivery options, "Message the seller in the app" (Android / iPhone), ordering-later notice, store card.

![Web: delivery options, "Message the seller in the app" (Android / iPhone), ordering-later notice, store card.](29-web-product-options-delivery.png)

**30-web-product-sold-out.png** — Web: a sold-out product (Sold out badge; JSON-LD says OutOfStock).

![Web: a sold-out product (Sold out badge; JSON-LD says OutOfStock).](30-web-product-sold-out.png)

**31-admin-reports-counterfeit.png** — Admin Reports: a Counterfeit report on Ankara tote bag (moderator Kemi).

![Admin Reports: a Counterfeit report on Ankara tote bag (moderator Kemi).](31-admin-reports-counterfeit.png)

**32-admin-report-remove-and-strike.png** — Report detail: Remove and strike is offered for counterfeit / copied photos; read-only stock below.

![Report detail: Remove and strike is offered for counterfeit / copied photos; read-only stock below.](32-admin-report-remove-and-strike.png)

**33-admin-stock-read-only.png** — Stock (read only): items, stock, held, status and recent changes; no controls.

![Stock (read only): items, stock, held, status and recent changes; no controls.](33-admin-stock-read-only.png)

**34-admin-remove-and-strike-dialog.png** — Remove and strike: reason for the audit log; the seller sees that it was removed, never the reason.

![Remove and strike: reason for the audit log; the seller sees that it was removed, never the reason.](34-admin-remove-and-strike-dialog.png)

**35-admin-report-actioned.png** — After: Action taken, the listing is unpublished, the resolution and reason are recorded.

![After: Action taken, the listing is unpublished, the resolution and reason are recorded.](35-admin-report-actioned.png)

**36-admin-seller-strikes.png** — The seller's page: Activity → Strikes 1.

![The seller's page: Activity → Strikes 1.](36-admin-seller-strikes.png)

**37-buyer-report-button.png** — "Report this listing" under the store card (not shown on your own listing).

![Report this listing under the store card.](37-buyer-report-button.png)

**38-buyer-report-sheet.png** — The report sheet: five reasons, an optional note, Send report.

![The report sheet with Fake or counterfeit chosen and a note.](38-buyer-report-sheet.png)
![The report sheet (dark).](38-buyer-report-sheet-dark.png)

**39-buyer-report-sent.png** — Sent: "Our team will look at this listing." It reaches admin Reports (31–36).

![Report sent.](39-buyer-report-sent.png)
