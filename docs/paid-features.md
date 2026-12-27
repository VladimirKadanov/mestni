# Paid features (stage 4)

Money comes from venues, not from users. A venue's owner pays for a plan; the
plan unlocks offers and reservation requests, and optionally the highlighted
position. **Paying never changes a score, search results or a ranking**: the
queries behind them don't read `venue_plans`, and a test compares them before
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

A plan is a period in `venue_plans`, both days included, in Bulgarian calendar
days. An administrator switches it on in the app (venue page → Paid plan) after
the venue has paid the invoice, or as a free trial. The venue must have a
confirmed owner, who is emailed. Plans don't renew by themselves: add the next
period, starting the day after. Periods can't overlap.

Nothing is sold inside the app, and the app shows no price. Apple requires its
own in-app purchase for ads bought in the app that shows them (App Review
Guideline 3.1.3(g)), so venues are pointed to `CONTACT_EMAIL` and pay outside.
A payment provider can be added later by inserting `venue_plans` rows with a
new `source`.

When a plan ends, its offers and highlighted position disappear and no new
reservations are taken. Offers stay in the database and return with the next
plan if their dates still run. The owner can still answer existing reservations.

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
`max_open_reservations` 5 per person, `max_reservation_requests_per_day` 10 per person, `reservation_retention_days` 90.
