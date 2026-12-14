# @mestni/mobile

The Mestni (Местни) app for iPhone and Android: Expo SDK 58, TypeScript, Expo Router.

Stage 1 covers discovery, search, the venue page, email-code sign-in and
writing, editing and deleting a review. Stage 2 adds Near me, the map and the
cuisine filter in search.

## Run it

```sh
pnpm install                      # from the repo root
docker compose up -d              # API on :3000 (see the root README)
pnpm --filter @mestni/mobile start
```

Scan the QR code with a development build, or press `i` / `a` for a
simulator. The map (react-native-maps) and location (expo-location) are in
Expo Go too, but test release behaviour in a development build
(`eas build --profile development`): only a build of your own carries the
permission texts and the Google Maps key from this repo. In development the app calls port 3000 on the computer running
`expo start`, so a phone on the same Wi-Fi reaches the local API. Set
`EXPO_PUBLIC_API_URL` to point it elsewhere (see `.env.example`); release
builds must set it, or the app stops at start-up rather than call localhost.

`pnpm --filter @mestni/mobile web` opens a browser preview, handy for
reviewing screens. It needs the API to allow the preview's origin
(`CORS_ORIGINS=http://localhost:8081`).

## Layout

```
src/app/            screens (Expo Router: every file is a route)
  (tabs)/           Discover, Search, Map, Profile
  venue/[id]/       venue page, review form (modal)
  sign-in/          email, then code (modals that replace each other)
  display-name.tsx  name shown next to reviews
  report/           report a review
src/components/     shared pieces (lists, states, screen frame)
  map/              the map: VenueMap.tsx (native) and VenueMap.web.tsx (list)
src/i18n/           Bulgarian and English strings, plural helper
src/lib/            API client, auth, queries, formatting
test/               unit tests for the plain TypeScript modules
```

## Rules of thumb

- **Types come from the contract.** `src/lib/types.ts` re-exports the
  generated types from `@mestni/api-contract`; requests go through
  `call(api.GET(...))`, which throws an `ApiError` with the server's `code`.
  Screens switch on the code, never on the message.
- **Every string lives in `src/i18n/strings.ts`**, Bulgarian first. The
  `Strings` type makes English fail to compile when a key is missing, and a
  test checks both languages use the same placeholders. Bulgarian is the
  default; a phone set to English starts in English; the choice in Profile wins
  and is saved to the account (it picks the language of sign-in emails).
- **Scores**: the server sends `score.value = null` until a venue has enough
  reviews (3 today). The app then shows the dashed tile and "not enough
  reviews yet"; it never computes or guesses a score.
- **Look**: components and tokens come from `@mestni/ui`. Screens add layout,
  not new colors or font sizes.
- **OpenStreetMap credit** (ODbL) is on every venue page and in Profile.
- The session token is kept in the Keychain / Keystore (expo-secure-store).

## Maps and location

- **Near me** (Discover and Search) and **Show where I am** (Map) ask for
  location only when tapped, "while using the app" only. The shared state is
  in `src/lib/location.tsx`; the explanations for "denied", "denied for good"
  (with a button to the app's settings), "location off", "timed out" and the
  web are in `src/components/LocationNotice.tsx`. Radius 3 km by default,
  1 / 3 / 5 / 10 km chips to widen it.
- **Map provider**: Apple Maps on iPhone, Google Maps on Android, through
  [react-native-maps](https://github.com/react-native-maps/react-native-maps).
  The choice is `MAP_PROVIDERS` in `src/lib/maps.ts`. To put iPhone on Google
  Maps, change it there and set `GOOGLE_MAPS_IOS_API_KEY` (a key for the
  "Maps SDK for iOS", restricted to the bundle id `bg.mestni.app`).
- **Markers** come from `useMapVenues` (`src/lib/useMapVenues.ts`): the top
  200 venues inside the visible rectangle (`bbox`, sort `top`). When more are
  there (`nextCursor` set) the map asks to zoom in; when the visible area is
  over 10 degrees wide or tall (the API's limit) it asks to zoom in without
  calling the API. Markers stop tracking view changes shortly after they are
  drawn, which keeps 200 custom markers fast on Android.
- **Cuisine chips** (Discover, Search, Map) use `GET /v1/cuisines?city=`:
  cuisines without venues in the city are hidden, the biggest come first.
- **Web**: maps don't run in the browser; `VenueMap.web.tsx` lists the same
  venues instead.
- **Permission texts** (iOS): Bulgarian in `app.json` (expo-location plugin),
  per language in `locales/bg.json` and `locales/en.json`. Android shows its
  own system text in the phone's language.

### Google Maps key (Android)

Google Maps needs an API key on Android. Without one the build still works
and the Map tab on Android shows a list instead of a map (Google Maps would
crash). iPhone (Apple Maps) needs nothing.

1. In [Google Cloud Console](https://console.cloud.google.com/apis), create a
   project and enable **Maps SDK for Android**.
2. Create an API key and restrict it: *Application restrictions* → *Android
   apps* → package `bg.mestni.app` + the SHA-1 of each signing certificate
   (EAS: `eas credentials` → Android → Keystore; Play: Play Console → Test and
   release → App integrity → App signing key certificate). *API
   restrictions* → Maps SDK for Android only.
3. Give it to the build as `GOOGLE_MAPS_ANDROID_API_KEY`:
   - local builds and `expo start`: in `apps/mobile/.env` (see `.env.example`);
   - EAS Build: `eas env:create --name GOOGLE_MAPS_ANDROID_API_KEY --value <key>
     --environment production --environment preview --environment development
     --visibility sensitive` (`.env` is git-ignored, so EAS never sees it).
4. Make a new build: the key is written into the Android manifest at build
   time (`app.config.ts`), so an over-the-air update cannot add it.

The key ends up inside the app (every Android maps key does): the package +
SHA-1 restriction is what protects it.

## Checks

```sh
pnpm --filter @mestni/mobile typecheck
pnpm --filter @mestni/mobile test
pnpm --filter @mestni/mobile exec expo export --platform ios --platform android
```

## Not yet

- App icon and splash are the Expo placeholders until the design is final.
- No EAS project yet (`eas init` needs the Expo account owner).
- Photos (stage 2).
- Map markers use `lat`/`lng`/`radiusM` (50 at most) until the API has `bbox`.
