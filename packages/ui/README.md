# @mestni/ui

Design tokens and base React Native components for Mestni (Местни).
The look is shown in the [style guide and mockups canvas](https://claude.ai/artifact/2qHiR5dLLxQ63uXCxPVTr2).

## The look in one paragraph

A warm, editorial look built from a Bulgarian kitchen table: linen background,
paprika red for actions, pine green for trust, honey reserved for top scores.
The mark is one shevitsa stitch diamond (Bulgarian embroidery) that doubles as
a map pin. Type is **Sofia Sans**, which draws Bulgarian Cyrillic letterforms
(д, л, ж, к, в) by default; the Russian forms sit behind the RUS `locl`
feature, which React Native never enables.

## Use

```tsx
import { useMestniFonts, colors, Text, Button, VenueCard } from '@mestni/ui';

export default function Root() {
  const { loaded } = useMestniFonts();
  if (!loaded) return null; // keep the splash screen up
  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <Text variant="display">Къде да хапнем днес?</Text>
      <VenueCard name="Бистро Чушка" meta="Българска · Оборище · €€" reviewCountLabel="128 ревюта" score={4.31} scoreLabel="Оценка 4,31 от 5" />
      <Button label="Напиши ревю" onPress={...} />
    </View>
  );
}
```

Components take already-translated strings; the app owns i18n.

## Tokens (`src/theme/tokens.ts`)

| Token | Value | Use |
|---|---|---|
| `colors.primary` | `#B23A1E` paprika | Primary actions, rating bars |
| `colors.trust` | `#2E5B4B` pine | Verified visits, trust |
| `palette.honey` | `#E3A72F` | Score tile for 4.00+ only |
| `colors.text` | `#231C17` ink | Text |
| `colors.textSecondary` | `#5E534B` | Secondary text, any background |
| `colors.textMuted` | `#7A6E65` | Only on background or surface |
| `colors.background` | `#FAF5EE` linen | Screens |
| `colors.field` | `#EFE6DA` sand | Inputs, chips |
| `space` | 4, 8, 12, 16, 20, 24, 32, 48 | 4 pt grid |
| `radius` | 8, 14, 18, pill | small, controls, cards |

Type scale: display 34 (Condensed 800), title 28, heading 20, body 17,
label/caption 14, button 17. Every text pair is checked for WCAG AA in
`test/tokens.test.ts`.

## Score

`ScoreTile` shows the weighted venue score with two decimals in a tile whose
color shows its band: honey from 4.00, paprika from 3.50, sand below, and a
dashed empty tile when the server has not scored the venue yet (`score: null`).
`formatScore` writes `4,31` in Bulgarian and `4.31` in English. A single
review's rating is `RatingBars` (five bars, no stars); `RatingInput` picks one.

## Components

`Text`, `Button` (primary, secondary, ghost), `TextField` (label, error,
counter), `Chip`, `Card`, `Badge`, `ScoreTile`, `RatingBars`, `RatingInput`,
`VenueCard`, `ReviewCard`, `CodeInput` (6-digit sign-in code with one-time-code
autofill), `ShevitsaMark`, `ShevitsaDivider`.

No SVG dependency: the mark and divider are built from Views. Icons come from
the app (for example `@expo/vector-icons`).

## Scripts

```sh
pnpm --filter @mestni/ui typecheck
pnpm --filter @mestni/ui test
```
