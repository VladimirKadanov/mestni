# @mestni/mobile

The Mestni (Местни) app for iPhone and Android: Expo SDK 58, TypeScript, Expo Router.

Stage 1 covers discovery, search, the venue page, email-code sign-in and
writing, editing and deleting a review. Maps come in stage 2.

## Run it

```sh
pnpm install                      # from the repo root
docker compose up -d              # API on :3000 (see the root README)
pnpm --filter @mestni/mobile start
```

Scan the QR code with a development build, or press `i` / `a` for a
simulator. In development the app calls port 3000 on the computer running
`expo start`, so a phone on the same Wi-Fi reaches the local API. Set
`EXPO_PUBLIC_API_URL` to point it elsewhere (see `.env.example`); release
builds must set it, or the app stops at start-up rather than call localhost.

`pnpm --filter @mestni/mobile web` opens a browser preview, handy for
reviewing screens. It needs the API to allow the preview's origin
(`CORS_ORIGINS=http://localhost:8081`).

## Layout

```
src/app/            screens (Expo Router: every file is a route)
  (tabs)/           Discover, Search, Profile
  venue/[id]/       venue page, review form (modal)
  sign-in/          email, then code (modals that replace each other)
  display-name.tsx  name shown next to reviews
  report/           report a review
src/components/     shared pieces (lists, states, screen frame)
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

## Checks

```sh
pnpm --filter @mestni/mobile typecheck
pnpm --filter @mestni/mobile test
pnpm --filter @mestni/mobile exec expo export --platform ios --platform android
```

## Not yet

- App icon and splash are the Expo placeholders until the design is final.
- No EAS project yet (`eas init` needs the Expo account owner).
- "Near me" sorting and maps (stage 2), photos (stage 2).
