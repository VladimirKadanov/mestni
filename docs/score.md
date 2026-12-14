# How the score works

The score a user sees is the average rating, weighted by how much we trust each
reviewer, with verified visits counting more.

```
score = Σ(r · w · v) / Σ(w · v)
```

- `r` — the review's rating, 1 to 5
- `w` — the reviewer's `trust_weight` (0.10 to 3.00, default 1.00)
- `v` — 1.5 for a verified visit, otherwise 1 (`app_settings.verified_visit_multiplier`)

The score is only shown once a venue has `app_settings.min_reviews_for_score`
published reviews (3); below that the API returns `score.value = null` with the
real `reviewCount`, and the app shows "too few reviews".

In stage 1 every weight is 1.00 and nothing is verified, so the score is the
plain average. `trust_weight` and `is_verified_visit` are server-only: no API
endpoint lets a client set them.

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
