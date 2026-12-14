# How the score works

The score a user sees is the average rating, weighted by how much we trust each
reviewer, with verified visits counting more.

```
score = Σ(r · w · v) / Σ(w · v)
```

- `r` — the review's rating, 1 to 5
- `w` — the reviewer's `trust_weight` (0.10 to 3.00; see "Trust weight" below)
- `v` — 1.5 for a verified visit, otherwise 1 (`app_settings.verified_visit_multiplier`)

The score is only shown once a venue has `app_settings.min_reviews_for_score`
published reviews (3); below that the API returns `score.value = null` with the
real `reviewCount`, and the app shows "too few reviews".

`trust_weight` and `is_verified_visit` are server-only: no API endpoint lets a
client set them, and `trust_weight` never appears in any API response (a test
checks `/v1/me` and the review payloads). Users see the score, not the weights.

## Trust weight

Every reviewer's weight grows with their account's age, their published
reviews and their verified visits, and drops for each review moderation has
hidden:

```
w = base_new
  + age_bonus      * min(account age in days / age_full_days, 1)
  + history_bonus  * min(published reviews / history_full_reviews, 1)
  + verified_bonus * min(verified published reviews / verified_full_reviews, 1)
  - hidden_penalty * reviews currently hidden by moderation
clamped to [min_weight, max_weight], rounded to 2 decimals
```

With the defaults a brand-new account weighs 0.50, a month-old account with no
reviews 1.00, and the most anyone can reach is 2.50. New profiles start at the
new-account value (the column default reads `trust_base_new`), so a burst of
fresh accounts never counts more than that, even before the job runs.

"Currently hidden by moderation" counts reviews with status `hidden`, plus
reviews the author deleted while the latest moderation decision for that
author and venue was a hide, so deleting a hidden review doesn't remove the
penalty. A review that was restored counts normally again.

| `app_settings` key | Default | Meaning |
| --- | --- | --- |
| `trust_base_new` | 0.50 | Weight of a brand-new account with no reviews |
| `trust_age_bonus` | 0.50 | Added for account age, in full after `trust_age_full_days` |
| `trust_age_full_days` | 30 | |
| `trust_history_bonus` | 1.00 | Added for published reviews, in full at `trust_history_full_reviews` |
| `trust_history_full_reviews` | 20 | |
| `trust_verified_bonus` | 0.50 | Added for verified visits, in full at `trust_verified_full_reviews` |
| `trust_verified_full_reviews` | 10 | |
| `trust_hidden_penalty` | 0.50 | Subtracted for each review currently hidden by moderation |
| `trust_min_weight` | 0.10 | Floor (can't go below 0.10) |
| `trust_max_weight` | 3.00 | Ceiling (can't go above 3.00) |

The weights are stored in `profiles.trust_weight` and recalculated by the SQL
function `recalculate_trust_weights()`, which the API runs shortly after it
starts and then every `TRUST_RECALC_INTERVAL_MINUTES` (default 360). It only
writes rows whose value changes and sets `trust_recalculated_at` on them.
Change a constant with one SQL update, then recalculate now instead of waiting:

```sql
update app_settings set value = 60 where key = 'trust_age_full_days';
select recalculate_trust_weights();  -- or: pnpm --filter @mestni/api trust:recalc
```

An admin can pin a profile's weight by hand (`trust_weight_locked`); the
recalculation leaves pinned rows alone. See docs/operations.md.

The weighting is automatic and only affects how much a review counts toward a
venue's score; it has no legal or similarly significant effect on the user
(the privacy policy says so).

## Verified visits

A review is a verified visit when its author confirms, on the day of the visit
or the day after (Europe/Sofia), that their phone is at the venue:
`POST /v1/reviews/{reviewId}/visit-verification` with the phone's current
`lat`, `lng` and `accuracyM`. It passes when the reported accuracy is at most
`verified_visit_max_accuracy_m` (200) and the phone is within
`verified_visit_radius_m` (150) of the venue plus its accuracy, counted up to
the radius again (so at most 300 m). The coordinates are used for that one
check and are not stored or logged; the review keeps only `visit_verified_at`
and `visit_verification_method` (`location`; `receipt` and `manual` are
reserved for other methods). `verified_visit_max_age_days` (1) is how many
days back the visit date may be.

Changing a review's visit date removes its verification, because the check
was for that date; editing the rating or text keeps it. A verified visit
counts `verified_visit_multiplier` (1.5) times in the score and adds to the
author's trust weight.

## Ranking score

Sorting by "top" uses a second number that pulls venues with few reviews toward
the city's average, so one 5-star review can't put a venue at the top:

```
ranking_score = (Σ(r · w · v) + C · m) / (Σ(w · v) + C)
```

- `m` — the weighted average of all reviews in the venue's city (3.0 if none yet)
- `C` — `app_settings.score_prior_weight`, currently 5: every venue starts as if
  it had 5 average reviews

`C` is the plan's open question "how many reviews before a score counts fully".
Change it with one SQL update; no deploy needed:

```sql
update app_settings set value = 10 where key = 'score_prior_weight';
```

Both are computed live by the `restaurant_scores` view. That is fine for
thousands of venues; if it gets slow, turn it into a materialized view
refreshed every few minutes.

## Rankings

`GET /v1/rankings?city=…&cuisine=…` lists a city's best venues by
`ranking_score`, so a venue needs consistently good reviews from many people
to rank high, not one enthusiastic visitor. Only venues whose score is shown
(at least `min_reviews_for_score` published reviews) are ranked, and only
active, listed venues (the `venues_verified_only` switch applies). Ties go to
the higher displayed score, then more reviews, then the venue id, so the order
is stable between requests; `rank` is the 1-based position.
