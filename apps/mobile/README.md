# @mestni/mobile

The Mestni (Местни) app for iPhone and Android: Expo SDK 58, TypeScript, Expo Router.

Stage 1 covers discovery, search, the venue page, email-code sign-in and
writing, editing and deleting a review. Stage 2 adds Near me, the map, the
cuisine filter in search, lists (Want to visit, Favorites and your own),
review photos and the rankings. Stage 3 adds "confirm your visit" (the
verified visit badge), Sign in with Apple and Google, and shows the venue's
replies to reviews and its menu link. Stage 4 adds reservation requests,
offers, one highlighted venue labeled as an advertisement, and for owners and
administrators the "Manage" screens (`venue/[id]/manage/`, `admin/plans`).

**No prices for the plan and no links to paying for it in this app**: the App
Store requires in-app purchase for ads sold in the app that shows them
(guideline 3.1.3(g), see `docs/paid-features.md`). Owners pay on the website.

## Run it

```sh
pnpm install                      # from the repo root
docker compose up -d              # API on :3000 (see the root README)
pnpm --filter @mestni/mobile start
```

Scan the QR code with a development build, or press `i` / `a` for a
simulator. The map (react-native-maps) and location (expo-location) are in
Expo Go too (`expo start --go`), but test release behaviour in a development build
(`eas build --profile development`): only a build of your own carries the
permission texts and the Google Maps key from this repo. In development the app calls port 3000 on the computer running
`expo start`, so a phone on the same Wi-Fi reaches the local API. Set
`EXPO_PUBLIC_API_URL` to point it elsewhere (see `.env.example`); release
builds must set it, or the app stops at start-up rather than call localhost.

`pnpm --filter @mestni/mobile web` opens a browser preview, handy for
reviewing screens. It needs the API to allow the preview's origin
(`CORS_ORIGINS=http://localhost:8081`).

## Builds (EAS)

The Expo project is `@mestni/mestni` (`owner` and `extra.eas.projectId` in
`app.json`); profiles are in `eas.json`. Run from `apps/mobile`:

```sh
npx eas-cli@latest login
npx eas-cli@latest build --platform android --profile development
```

The first Android build offers to generate the signing keystore; EAS keeps it.
`expo.autolinking.android.buildFromSource` in `package.json` compiles the
Expo modules instead of using their prebuilt files: Gradle asked Maven Central
for those, and its rate limit (429) failed a build on EAS.

`development` is the build for `expo start` (expo-dev-client). `preview` and
`production` are release builds and need `EXPO_PUBLIC_API_URL` set in the EAS
environment of the same name.

## Layout

```
src/app/            screens (Expo Router: every file is a route)
  (tabs)/           Discover, Search, Map, Profile
  venue/[id]/       venue page, review form and "save to a list" (modals), all photos
  lists/            My lists, one list
  rankings.tsx      top venues of the city, by cuisine (from Discover)
  sign-in/          email, then code (modals that replace each other)
  display-name.tsx  name shown next to reviews
  report/           report a review
src/components/     shared pieces: Screen, VenueRow/VenueList, MenuList, BottomSheet,
                    CalendarSheet, CityPicker, Toast, OpenStatus, StateView
  venue/            venue page: quick actions, hours and contacts, share
  map/              the map: VenueMap.tsx (native) and VenueMap.web.tsx (list)
  photos/           thumbnails, the photo strip, the full-screen viewer, the review form's picker
  reviews/          verified visit badge, "confirm your visit" card, the venue's reply
  auth/             Apple and Google sign-in buttons
  lists/            list name form, list icons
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
- **Forms** go in `<Screen scroll>`, which keeps fields clear of the keyboard
  on both systems. Don't add a `KeyboardAvoidingView` in a screen.
- **Say what happened.** After something is saved or removed, `useToast()`
  shows one line, with "Undo" where that is possible. Ask first
  (`confirmDestructive`) only for what can't be undone.
- **Coming back from sign-in.** A form that gets `unauthorized` pushes
  `/sign-in` without `next`: closing it returns to the form as it was. `next`
  is for buttons that open something after signing in.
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

## Opening hours

The API stores them in OpenStreetMap's `opening_hours` syntax. People never
see that: `src/lib/openingHours.ts` (no React Native, unit-tested) reads the
common part of it for "Open until 23:00", the week on the venue page and the
times offered in the reservation form, and writes it back from the owner's
day-by-day editor (`src/components/owner/HoursEditor.tsx`). In the four
imported cities it reads about 98% of the distinct texts; the rest (seasons,
comments) are shown with the words translated and never guessed at.

## Lists, photos and rankings

- **Lists**: "Запази" on the venue page opens a sheet with every list and a
  tick; a tap adds or removes at once (optimistic, undone if the server says
  no, see `useSetListMembership` and `src/lib/listCache.ts`). Venue page
  (`myListIds`), list counts and list contents follow. Signed-out people go
  to sign in and come back to the sheet. My lists is in Profile.
- **Photos** (`src/lib/photoUpload.ts`, one module for every platform): the
  system photo picker (no permission needed) or the camera (asks the first
  time it is used). Every photo is decoded and saved again as a JPEG of at
  most 2048 px, quality 0.8, with expo-image-manipulator before upload, so
  iPhone HEIC photos and 48 MP originals never reach the server as they are;
  the iOS picker is also asked for the "compatible" (JPEG) representation.
  The review is saved first (the upload needs its id), then photos marked for
  deletion are deleted and new ones uploaded one at a time ("2 от 4"). If
  some fail the review stays saved and the form offers "Опитай пак" or
  "Продължи без тях". Photo URLs from the API may be path-absolute: they go
  through `resolvePhotoUrl` (`src/lib/photos.ts`).
- **`fetch` on phones is Expo's, not React Native's** (since SDK 58). An
  upload must be a `File` from expo-file-system: React Native's
  `{ uri, name, type }` part throws. And its response is not an
  `instanceof Response`, so an openapi-fetch middleware must not return it
  (`src/lib/apiSession.ts`). The web preview hides both.
- **Permission texts** for the camera and photos: Bulgarian in `app.json`
  (expo-image-picker plugin, microphone off), per language in `locales/*.json`.
- **Rankings**: the "Класация" tile at the top of Discover. Only venues with
  3+ reviews are ranked, so an empty ranking explains that and asks for a
  review. No fifth tab: rankings are one more way to discover, not a place
  people go to every day.

## Confirm your visit

- After a review is saved with a visit date of today or yesterday (in
  Sofia), the form offers „Потвърди посещението“; the venue page offers it on
  your own review while that is still true (`canConfirmVisit`,
  `src/lib/visit.ts`). The server also checks that the phone is within about
  150 m of the venue, and keeps only the fact, never the coordinates.
- Location is asked for only after the tap, through the same permission
  handling as Near me (`ensureLocationAccess` in `src/lib/location.tsx`).
  The fix is fresh and high-accuracy (no cached position), with a 20 s
  timeout, and is sent once with its accuracy (`useConfirmVisit`).
- Every answer has its own message (`visitErrorMessage`): too far, not
  precise enough (outdoors / Precise Location), too old, hidden review,
  rate limited, and the location problems (denied, blocked with a button to
  Settings, location off, timeout).
- Verified reviews show `VerifiedVisitBadge` on the venue page and in
  Profile. Changing a review's visit date removes the verification
  (server side), so the offer can come back.

## Sign in with Apple and Google

The sign-in screen shows **Continue with Apple** (iPhone only) and Google's
**Sign in with Google** button (iPhone and Android) above the email form.
Each appears only when `GET /v1/auth/providers` says the API supports it
**and** the build can do it; with nothing configured the screen is exactly
the email form. Both end like the email code (`afterSessionStart`: new
people and people without a name pick a display name first). Profile shows
the linked methods in a quiet line ("Вход с: имейл, Apple").

> **Not tried on a device yet.** Everything here typechecks, bundles and is
> unit-tested where it is plain TypeScript, but neither sign-in has been run
> on an iPhone or Android phone. Do that in a development build before a
> release.

**Apple** (`expo-apple-authentication`, `src/lib/appleSignIn.ts`): Apple's
own button (`AppleAuthenticationButton`, "Continue", black), shown when
`isAvailableAsync()` is true. Each attempt makes a random nonce; Apple gets
its SHA-256 (lowercase hex), the API gets the raw value, the
`authorizationCode` (used to revoke access when the account is deleted) and
the name when Apple shares it (first time only). Cancelling is silent.
`ios.usesAppleSignIn` and the plugin are always in `app.config.ts`.

1. Apple Developer → Certificates, Identifiers & Profiles → Identifiers →
   `bg.mestni.app` → enable **Sign in with Apple** (EAS Build also syncs this
   capability when it signs the app).
2. For account deletion: Keys → new key with Sign in with Apple for this app
   id; give the API `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY`.
3. API: `APPLE_AUDIENCES=bg.mestni.app`.

The Apple button follows the phone's language, not the language picked in
the app (Apple's rule; `CFBundleAllowMixedLocalizations` is on).

**Google** (`@react-native-google-signin/google-signin`, its free API,
`src/lib/googleSignIn.ts`): Google's own button from the SDK (follows
Google's branding rules, text in the phone's language). It needs a
development or release build; in Expo Go and on the web there is no button,
and the native module is only loaded when the build is configured, so a
build without it still starts. The free version uses Google's legacy
Sign-In SDK on Android (deprecated by Google in favour of Credential
Manager, which this package offers only in its paid edition; the Expo docs
also name `react-native-nitro-google-signin` as a Credential Manager
alternative if this ever stops working).

Google Cloud project: `mestni`, owned by the company account. Web, iOS and
Android clients exist. The web and iOS ids are the defaults in
`app.config.ts`, and all three are in the root `.env.example` (public values,
not secrets).

1. **Android**: the client is tied to package `bg.mestni.app` and the SHA-1 of
   the EAS keystore. Google Play signs the store version with its own key, so
   add one more Android client with that SHA-1 before the Play release (Play
   Console → Test and release → App integrity → App signing key certificate).
   The app does not need these ids, but Google refuses sign-in from an
   unregistered SHA-1.
2. **Before release**: Google Auth Platform → Audience → publish the app
   (until then only listed test users can be let in), and Branding → privacy
   policy link once the site has its domain.
3. `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` / `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID`
   override the ids. `app.config.ts` derives the iOS URL scheme
   (`com.googleusercontent.apps.<id>`) and adds the config plugin only when
   the iOS id is set. Make a new build after changing them.
4. API: `GOOGLE_CLIENT_IDS=<web id>,<iOS id>,<Android id(s)>` (filled in in
   the root `.env.example`).

See `docs/operations.md` ("Sign in with Apple and Google") for the API side.
Deleting an account works as before (the API also revokes Apple access).

## Venue replies and menu

Reviews carry the venue's reply (`ownerReply`): `OwnerReply`
(`src/components/reviews/`) shows it under the review as „Отговор от
заведението“, on the venue page and, shortened, in Profile. It has an
`actions` slot for the owner's controls. The venue page shows a „Меню“ row
when the venue has `menuUrl`.

## App icon and splash

Three variants live in `assets/brand/<variant>/` (`paprika`, `linen`,
`pine`); `assets/brand/preview.png` shows them side by side. The app uses the
one named by `BRAND` in `app.config.ts`: change that word to switch the iPhone
icon (light, dark and tinted), the Android adaptive and themed icon, the
splash screen and the web favicon together.

The files are drawn from code by `scripts/brand-assets.mjs` (the SVG next to
each PNG is its source). To change a colour, size or the mark, edit the script
and run `node scripts/brand-assets.mjs` from `apps/mobile`. It renders with
Playwright's Chromium, a dev tool that is not an app dependency. Check a new
splash in a preview or production build: Expo Go and dev builds show their own.

## Checks

```sh
pnpm --filter @mestni/mobile typecheck
pnpm --filter @mestni/mobile test
pnpm --filter @mestni/mobile exec expo export --platform ios --platform android
```

## Not yet

- Pinch-zoom in the photo viewer.
- The keyboard handling, share sheet, haptics and pull to refresh were checked
  in the browser preview and by type only, not yet on phones.
