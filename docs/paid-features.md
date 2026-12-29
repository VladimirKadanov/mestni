# Paid features (stage 4)

Money comes from venues, not from users. A venue's owner pays for a plan; the
plan unlocks offers and reservation requests, and optionally the highlighted
position. **Paying never changes a score, search results or a ranking**: the
queries behind them don't read any plan table, and a test compares them before
and after a plan starts.

| Feature | Who | Plan needed |
| --- | --- | --- |
| Edit details, reply to reviews | owner, admin (replies: owner) | no |
| Photos published by the venue (10) | owner, admin | no |
| Statistics: views, taps, saves, reviews | owner, admin | no |
| Offers (3 running or upcoming, up to 92 days each) | owner, admin | yes |
| Reservation requests | owner only | yes |
| Highlighted position | shown by the app | yes, with `includesHighlight` |

## Plans

A venue has a plan when `venue_active_plans` lists it. That view joins two ways
of paying:

- **Invoice or trial**: a period in `venue_plans`, both days included, in
  Bulgarian calendar days. An administrator switches it on in the app (venue
  page → Paid plan) or on the website (`/admin/plans`) after the invoice is
  paid, or as a free trial. The venue must have a confirmed owner, who is emailed. These don't renew by themselves:
  add the next period, starting the day after. Periods can't overlap.
- **Card**: a Stripe subscription, copied into `venue_subscriptions`. It renews
  by itself and always includes the highlighted position.

Nothing is sold inside the app, and the app shows no price. Apple requires its
own in-app purchase for ads bought in the app that shows them (App Review
Guideline 3.1.3(g)), so venues pay on the website, and the app only names
`CONTACT_EMAIL`.

When a plan ends, its offers and highlighted position disappear and no new
reservations are taken. Offers stay in the database and return with the next
plan if their dates still run. The owner can still answer existing reservations.

## Paying

The price is in `app_settings` (`plan_price_month_cents`, `plan_price_year_cents`,
euro cents) and is used for the website, invoices and Stripe alike. A new price
applies to new subscriptions and requests; running subscriptions keep theirs
until changed in Stripe.

**Invoice.** The owner enters the company details on the website. The request
is emailed to `CONTACT_EMAIL` and listed for administrators
(`GET /v1/admin/invoice-requests`). Send the invoice from your accounting
software, and when it is paid, create the plan with `invoiceRequestId`, which
closes the request. Dismissing one emails the owner the reason. Closed requests
are deleted after 90 days.

**Card.** Card details are entered on Stripe's pages only and never reach the
API. The plan starts when Stripe's webhook arrives, not when the browser comes
back. Each webhook only says which subscription changed; the API then reads its
current state from Stripe, so late or repeated events do no harm.

- A renewal fails: the plan stays on for 14 days while Stripe retries.
- The owner cancels in Stripe's portal: the plan runs to the end of the paid period.
- The paying owner leaves the venue or deletes their account: the subscription
  is cancelled at the end of the paid period (an unpaid renewal at once). If
  Stripe can't be reached, the API tries again daily.
- Only one checkout page per venue works at a time, for an hour. If a payment
  still comes in for a venue that has a plan by then, or from someone who no
  longer owns it, it is refunded in full and cancelled automatically.
- An open invoice request must be withdrawn before paying by card.

### Setting up Stripe

1. Create a Stripe account for the company and one product ("Mestni venue plan").
   Its `prod_...` id is `STRIPE_PRODUCT_ID`. Prices in Stripe are not used.
2. Developers → API keys: the secret key is `STRIPE_SECRET_KEY`. A restricted
   key works too, with write access to Checkout Sessions, Customer portal,
   Subscriptions, Customers and Refunds, and read access to Invoices.
3. Developers → Webhooks: add `https://<api host>/v1/webhooks/stripe` with the
   API version `2026-12-16.endive` (or newer) and the events `checkout.session.completed`, `customer.subscription.created`,
   `customer.subscription.updated`, `customer.subscription.deleted`,
   `invoice.paid`, `invoice.payment_failed`. Its signing secret is
   `STRIPE_WEBHOOK_SECRET`.
4. Settings → Billing → Customer portal: allow updating the card, seeing
   invoices, and cancelling at the end of the period. Don't allow switching
   plans.
5. Settings → Billing → Subscriptions and emails: retry failed payments for at
   most two weeks, then **cancel** the subscription (not "leave it unpaid").
   Let Stripe email receipts and failed payments.
6. Set `SITE_URL` (docs/web.md); Docker Compose passes it to the API as
   `WEB_BASE_URL`, where Stripe returns people. For VAT, ask an accountant
   first, then set up Stripe Tax and `STRIPE_AUTOMATIC_TAX=true`; until then
   the price is charged as is.

Try it with test keys first (card 4242 4242 4242 4242); `stripe listen
--forward-to localhost:3000/v1/webhooks/stripe` brings webhooks to a laptop.
Without the keys the website offers the invoice route only.

## Offers

Shown on the venue page and in the city's Offers screen, labeled as
advertising. An administrator can hide one (`POST /v1/admin/offers/{id}/hide`);
the owners get the explanation by email (EU Digital Services Act, Art. 17). A
hidden offer can't be edited or deleted by the owner; `.../restore` brings it back.
Offers also disappear when the venue has no owner left.

## Highlighted position

`GET /v1/highlights` picks at random, on every request, among the city's paying
venues, so each gets the same share. The app shows one above the list in
Discover and in Search, in its own card labeled "Реклама" ("Advertisement") with
an explanation of who pays and how it was picked (DSA, Art. 26). It is not
personalised.

## Reservations

Always a request: the owner confirms or declines, and each step is emailed to
the other side. The venue sees the guest's name, phone and note, not their
account email; administrators can't list reservations. When a venue loses its
last owner, waiting requests are declined and the guests told. Opening hours are not
checked. A request not answered before its time reads as `expired`. If a guest
deletes their account, the venue is told their upcoming reservations are off.

The API deletes reservations 90 days after the visit, once a day.

## Statistics

`venue_stats_daily` holds one number per venue, day and event, and nothing
about people or devices. The owner's own views don't count. The counts come
from the app, so someone determined could inflate them; they are information
for the owner and feed nothing else.

## Settings (`app_settings`, no deploy needed)

`max_owner_photos` 10, `max_offers_per_venue` 3, `max_offer_days` 92,
`max_open_reservations` 5 per person, `max_reservation_requests_per_day` 10 per person, `reservation_retention_days` 90,
`plan_price_month_cents` 2900, `plan_price_year_cents` 29000, `invoice_request_retention_days` 90.
