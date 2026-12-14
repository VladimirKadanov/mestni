-- Stage 2 content: review photos, lists, rankings, map.

-- Most photos one review can have. Change without a deploy:
--   update app_settings set value = 8 where key = 'max_photos_per_review';
insert into app_settings (key, value) values ('max_photos_per_review', 6);

-- Photos of a review in upload order; newest photos of a venue (cover photo,
-- venue photo list) go through reviews_restaurant_idx and this.
drop index review_photos_review_idx;
create index review_photos_review_idx on review_photos (review_id, created_at desc, id desc);

-- Map viewport queries (GET /v1/venues?bbox=...) compare the location as a
-- planar lat/lng geometry with a box; the geography index can't serve that.
create index restaurants_location_geom_idx on restaurants using gist ((location::geometry));

-- "Which of my lists contain this venue" on the venue page.
create index list_items_restaurant_idx on list_items (restaurant_id);
