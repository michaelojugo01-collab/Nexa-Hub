# R5 Part A screenshots (physical orders)

Web build of the app through the Expo dev server, Playwright at 360×800, light and dark. Mock data;
flags `physicalProducts` and `physicalOrders` on. Buyer: Chidi. Seller: Adaeze. Sample orders at every
stage come from Dev settings → Physical orders (R5) → Add sample orders.

Look at these first: 09 (hold countdown and Buyer Protection), 07 (unavailable delivery), 16–18
(confirm received), 24–25 and 32 (seller money held and the release line), 34 (Earnings).

### 01-product-add-to-cart

Product page (buyer, flag on): Add to cart in the content, Buy now pinned in the thumb zone, the cart bag top right.

![01-product-add-to-cart](01-product-add-to-cart.png)

### 01-product-add-to-cart-dark

Dark: product page (buyer, flag on): Add to cart in the content, Buy now pinned in the thumb zone, the cart bag top right.

![01-product-add-to-cart-dark](01-product-add-to-cart-dark.png)

### 02-added-toast

After Add to cart: the toast, and the bag shows the server’s item count.

![02-added-toast](02-added-toast.png)

### 03-cart

Cart: one store, the server’s unit prices and line totals, a low-stock badge, − / + bounded by the server’s maxQuantity, the items subtotal; delivery comes at checkout.

![03-cart](03-cart.png)

### 03-cart-dark

Dark: cart: one store, the server’s unit prices and line totals, a low-stock badge, − / + bounded by the server’s maxQuantity, the items subtotal; delivery comes at checkout.

![03-cart-dark](03-cart-dark.png)

### 04-checkout-pickup-only

Checkout step 1 with no saved address: pickup is the only option until an address is added.

![04-checkout-pickup-only](04-checkout-pickup-only.png)

### 04-checkout-pickup-only-dark

Dark: checkout step 1 with no saved address: pickup is the only option until an address is added.

![04-checkout-pickup-only-dark](04-checkout-pickup-only-dark.png)

### 05-address-state-picker

New address: the state picker (a sheet).

![05-address-state-picker](05-address-state-picker.png)

### 06-address-form

New address filled in: name, phone (prefilled from the account; shown to the seller only after Accept), street, state, LGA, landmark, rider notes.

![06-address-form](06-address-form.png)

### 06-address-form-dark

Dark: new address filled in: name, phone (prefilled from the account; shown to the seller only after Accept), street, state, LGA, landmark, rider notes.

![06-address-form-dark](06-address-form-dark.png)

### 07-checkout-unavailable

A Rivers address: Lagos delivery is shown as Not available with the server’s reason; pickup and nationwide stay available.

![07-checkout-unavailable](07-checkout-unavailable.png)

### 07-checkout-unavailable-dark

Dark: a Rivers address: Lagos delivery is shown as Not available with the server’s reason; pickup and nationwide stay available.

![07-checkout-unavailable-dark](07-checkout-unavailable-dark.png)

### 08-checkout-delivery-chosen

A Lagos address with Seller delivery in Lagos (₦2,500) chosen.

![08-checkout-delivery-chosen](08-checkout-delivery-chosen.png)

### 08-checkout-delivery-chosen-dark

Dark: a Lagos address with Seller delivery in Lagos (₦2,500) chosen.

![08-checkout-delivery-chosen-dark](08-checkout-delivery-chosen-dark.png)

### 09-pay-hold-countdown

Step 2 of 2: "Items held for you: 14:58", the order lines, the server’s totals, the delivery address, Buyer Protection, Pay with.

![09-pay-hold-countdown](09-pay-hold-countdown.png)

### 09-pay-hold-countdown-dark

Dark: step 2 of 2: "Items held for you: 14:58", the order lines, the server’s totals, the delivery address, Buyer Protection, Pay with.

![09-pay-hold-countdown-dark](09-pay-hold-countdown-dark.png)

### 10-pay-summary-protection

Pay screen scrolled: totals, Deliver to, the Buyer Protection line and the payment methods.

![10-pay-summary-protection](10-pay-summary-protection.png)

### 11-order-placed

After paying (mock card success): "Order placed!" with the server’s status line and Track your order.

![11-order-placed](11-order-placed.png)

### 11-order-placed-dark

Dark: after paying (mock card success): "Order placed!" with the server’s status line and Track your order.

![11-order-placed-dark](11-order-placed-dark.png)

### 12-tracker-waiting

Order tracker, waiting for the seller to accept (24 h window).

![12-tracker-waiting](12-tracker-waiting.png)

### 12-tracker-waiting-dark

Dark: order tracker, waiting for the seller to accept (24 h window).

![12-tracker-waiting-dark](12-tracker-waiting-dark.png)

### 13-cart-empty

The cart is empty after paying (the app asks the server again).

![13-cart-empty](13-cart-empty.png)

### 14-tracker-on-the-way

Tracker: on the way with the seller’s rider (name and Call: decision R5-10) and a delivery update.

![14-tracker-on-the-way](14-tracker-on-the-way.png)

### 14-tracker-on-the-way-dark

Dark: tracker: on the way with the seller’s rider (name and Call: decision R5-10) and a delivery update.

![14-tracker-on-the-way-dark](14-tracker-on-the-way-dark.png)

### 15-tracker-pickup-being-prepared

Tracker for a pickup order the seller has accepted: being prepared, pickup address.

![15-tracker-pickup-being-prepared](15-tracker-pickup-being-prepared.png)

### 16-tracker-delivered

Tracker: delivered, with "I’ve received it" and the server’s auto-confirm date.

![16-tracker-delivered](16-tracker-delivered.png)

### 16-tracker-delivered-dark

Dark: tracker: delivered, with "I’ve received it" and the server’s auto-confirm date.

![16-tracker-delivered-dark](16-tracker-delivered-dark.png)

### 17-confirm-received-sheet

"Got your order?" confirm sheet.

![17-confirm-received-sheet](17-confirm-received-sheet.png)

### 17-confirm-received-sheet-dark

Dark: "Got your order?" confirm sheet.

![17-confirm-received-sheet-dark](17-confirm-received-sheet-dark.png)

### 18-tracker-completed

After confirming: completed, and the seller has been paid.

![18-tracker-completed](18-tracker-completed.png)

### 19-orders-list-stages

Orders list: physical orders show the server’s stage (waiting for seller, being prepared, on the way, completed) next to digital orders.

![19-orders-list-stages](19-orders-list-stages.png)

### 19-orders-list-stages-dark

Dark: orders list: physical orders show the server’s stage (waiting for seller, being prepared, on the way, completed) next to digital orders.

![19-orders-list-stages-dark](19-orders-list-stages-dark.png)

### 20-pay-hold-ended

The hold ran out before paying (Dev settings → Expire hold): items went back on sale, nothing was charged, Back to cart.

![20-pay-hold-ended](20-pay-hold-ended.png)

### 21-store-orders-entry

Seller’s Store tab: the new Orders entry (with Inventory).

![21-store-orders-entry](21-store-orders-entry.png)

### 22-seller-inbox-to-accept

Seller inbox: the server’s tabs with counts; orders to accept show the buyer’s first name and area, the stage and the accept-by line.

![22-seller-inbox-to-accept](22-seller-inbox-to-accept.png)

### 22-seller-inbox-to-accept-dark

Dark: seller inbox: the server’s tabs with counts; orders to accept show the buyer’s first name and area, the stage and the accept-by line.

![22-seller-inbox-to-accept-dark](22-seller-inbox-to-accept-dark.png)

### 23-seller-inbox-on-the-way

Seller inbox, On the way tab.

![23-seller-inbox-on-the-way](23-seller-inbox-on-the-way.png)

### 24-seller-order-to-accept

Seller’s order before Accept: area only (address and phone after Accept), Decline, the money and the hold line, Accept order.

![24-seller-order-to-accept](24-seller-order-to-accept.png)

### 24-seller-order-to-accept-dark

Dark: seller’s order before Accept: area only (address and phone after Accept), Decline, the money and the hold line, Accept order.

![24-seller-order-to-accept-dark](24-seller-order-to-accept-dark.png)

### 25-seller-order-money-held

Seller’s order scrolled: buyer paid, what the seller gets, "Held until the buyer confirms they got it."

![25-seller-order-money-held](25-seller-order-money-held.png)

### 26-seller-decline-sheet

Decline sheet: reasons, an optional note for the buyer, "Decline and refund".

![26-seller-decline-sheet](26-seller-decline-sheet.png)

### 27-seller-accepted-address

After Accept: the full address and Call the buyer; next action Mark as packed.

![27-seller-accepted-address](27-seller-accepted-address.png)

### 28-seller-send-rider

Send it: I’ll deliver it myself with the rider’s name and phone (or pickup; courier is Part B).

![28-seller-send-rider](28-seller-send-rider.png)

### 28-seller-send-rider-dark

Dark: send it: I’ll deliver it myself with the rider’s name and phone (or pickup; courier is Part B).

![28-seller-send-rider-dark](28-seller-send-rider-dark.png)

### 29-seller-on-the-way

Sent: on the way, Add a delivery update, and Mark as delivered pinned.

![29-seller-on-the-way](29-seller-on-the-way.png)

### 29-seller-on-the-way-dark

Dark: sent: on the way, Add a delivery update, and Mark as delivered pinned.

![29-seller-on-the-way-dark](29-seller-on-the-way-dark.png)

### 30-seller-add-update

Add a delivery update: picked up, on the way, out for delivery, failed attempt, with a note.

![30-seller-add-update](30-seller-add-update.png)

### 31-seller-mark-delivered

Mark as delivered confirm sheet.

![31-seller-mark-delivered](31-seller-mark-delivered.png)

### 32-seller-delivered-release-date

Delivered: the server’s release line "Releases when the buyer confirms, or automatically on 26 Dec."

![32-seller-delivered-release-date](32-seller-delivered-release-date.png)

### 33-seller-pickup-wrong-code

Pickup code sheet: a wrong code is refused and the server’s message shows under the field.

![33-seller-pickup-wrong-code](33-seller-pickup-wrong-code.png)

### 34-earnings-held-until-confirmed

Earnings: held physical sales show Pending and the server’s release line; confirmed ones are available.

![34-earnings-held-until-confirmed](34-earnings-held-until-confirmed.png)

### 34-earnings-held-until-confirmed-dark

Dark: earnings: held physical sales show Pending and the server’s release line; confirmed ones are available.

![34-earnings-held-until-confirmed-dark](34-earnings-held-until-confirmed-dark.png)

## Part B (courier, returns, problems, WhatsApp, admin)

Web build for the phone screens (360×800) and the admin panel at 1280×860, against the mocks with every R5 flag on. Start with 42–44 (courier booking and its failure), then 45 and 55 (a return from both sides and Nexa's decision).

### 35-checkout-courier-and-whatsapp

Checkout with `courierDelivery`: Mock Express Standard and Express beside the seller's own options (prices from the server), the WhatsApp updates switch (off by default) and "How buying things works".

![35-checkout-courier-and-whatsapp](35-checkout-courier-and-whatsapp.png)

### 35-checkout-courier-and-whatsapp-dark

Dark: the same checkout.

![35-checkout-courier-and-whatsapp-dark](35-checkout-courier-and-whatsapp-dark.png)

### 36-physical-trust-sheet

"How buying things works": money held, follow your order, 7 days to return it, Nexa steps in. Shown before the first physical buy (server text).

![36-physical-trust-sheet](36-physical-trust-sheet.png)

### 37-delivered-return-or-report

A delivered order: the server's return window, Return it and Report a problem.

![37-delivered-return-or-report](37-delivered-return-or-report.png)

### 38-return-request

Return it: reason (the contract's three), 1 to 5 photos through F8's evidence uploads, a note.

![38-return-request](38-return-request.png)

### 39-buyer-return-waiting

The buyer's return card: "Waiting for the seller" with an icon, reason, note and photo.

![39-buyer-return-waiting](39-buyer-return-waiting.png)

### 39-buyer-return-waiting-dark

Dark: the buyer's return card.

![39-buyer-return-waiting-dark](39-buyer-return-waiting-dark.png)

### 40-report-a-problem

Report a problem on a sent order: the kinds the server allows now (never arrived, something else) and a note.

![40-report-a-problem](40-report-a-problem.png)

### 41-order-updates-whatsapp

Profile → Notifications → Order updates: WhatsApp on, the number prefilled by the server.

![41-order-updates-whatsapp](41-order-updates-whatsapp.png)

### 42-seller-courier-prices

Seller, Send it: Book a courier with fresh prices from the courier adapter; the server's status line asks for the courier the buyer paid for.

![42-seller-courier-prices](42-seller-courier-prices.png)

### 42-seller-courier-prices-dark

Dark: courier prices.

![42-seller-courier-prices-dark](42-seller-courier-prices-dark.png)

### 43-seller-booking-failed-own-rider

The booking failed: the server's message, and the server now also allows the seller's own rider.

![43-seller-booking-failed-own-rider](43-seller-booking-failed-own-rider.png)

### 44-seller-courier-booked

Booked on the second try: courier, tracking number (Copy), and the failure in the timeline.

![44-seller-courier-booked](44-seller-courier-booked.png)

### 45-seller-return-to-answer

Seller's return: the buyer's reason, note and photo; Approve the return in the thumb zone, Decline in the card.

![45-seller-return-to-answer](45-seller-return-to-answer.png)

### 45-seller-return-to-answer-dark

Dark: the seller's return.

![45-seller-return-to-answer-dark](45-seller-return-to-answer-dark.png)

### 46-seller-return-decline

Decline a return: the reason goes to the buyer, who can ask Nexa to decide.

![46-seller-return-decline](46-seller-return-decline.png)

### 47-seller-whatsapp-number

Store WhatsApp number: what buyers will see and why we send a code.

![47-seller-whatsapp-number](47-seller-whatsapp-number.png)

### 48-seller-whatsapp-code

The 6-digit code step (masked number); "Use a different number".

![48-seller-whatsapp-code](48-seller-whatsapp-code.png)

### 49-seller-whatsapp-verified

Verified: the number, a Verified badge, change or remove.

![49-seller-whatsapp-verified](49-seller-whatsapp-verified.png)

### 49-seller-whatsapp-verified-dark

Dark: verified number.

![49-seller-whatsapp-verified-dark](49-seller-whatsapp-verified-dark.png)

### 50-product-chat-on-whatsapp

Product page: "Chat on WhatsApp" appears only once the store's number is verified.

![50-product-chat-on-whatsapp](50-product-chat-on-whatsapp.png)

### 51-buyer-courier-tracking

Buyer's order with a courier: Mock Express Standard, tracking number, tracking events from the adapter, Chat on WhatsApp.

![51-buyer-courier-tracking](51-buyer-courier-tracking.png)

### 52-admin-physical-orders

Admin (support): Physical orders, with stage, Needs Nexa and the money line in Nexa's own words.

![52-admin-physical-orders](52-admin-physical-orders.png)

### 53-admin-couriers-and-whatsapp-log

Admin: courier adapter health (recent errors) and the WhatsApp log (numbers masked).

![53-admin-couriers-and-whatsapp-log](53-admin-couriers-and-whatsapp-log.png)

### 54-admin-needs-nexa

Admin: filtered to orders that need a decision (an escalated return, a reported problem).

![54-admin-needs-nexa](54-admin-needs-nexa.png)

### 55-admin-escalated-return

Admin: an escalated return: both sides' notes in the timeline, Release to the seller or Refund the buyer in full.

![55-admin-escalated-return](55-admin-escalated-return.png)

### 56-admin-refund-dialog

Admin: refund in full needs a reason (audited) and the typed order number.

![56-admin-refund-dialog](56-admin-refund-dialog.png)
