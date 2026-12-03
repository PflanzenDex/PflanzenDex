# 0017 · Neutral surfaces, green only for intent

- **Status:** accepted. A part that the app does not show yet is marked **Target**.
- **Story:** `US-QS-14` (`docs/specs/product/14-cross-cutting.md`), decision record E-24 (`docs/specs/product/16-releases-and-decisions.md`)
- **Rules:** `docs/guides/reference/style-guide.md` (SG-COLOR-01, SG-BTN-01, SG-BTN-03, SG-COLOR-03). Brand, accent and status colours, type, radius, elevation, motion and navigation: ADR [0011](0011-redesign-direction-greenhouse.md).

## Context

HIG asks for one tint colour for interactive elements. If the page, the quiet fills, the borders and the text greys also carry that hue, the selected state and the filled button do not stand apart from the page. So the surfaces stay neutral, and green shows only where the keeper can act or has chosen.

## Decision

1. **Surfaces and text are neutral.** A cool grey family (close to Tailwind's zinc) gives `background`, `foreground`, `card`, `secondary`, `muted`, their foregrounds, `border`, `input` and the shadow colour.
2. **Green marks intent only.** `primary`, `primary-foreground`, `ring`, `accent` and `accent-foreground` have the values of ADR 0011. Green shows on the filled button, the tinted button (accent fill, green text), the plain button (green text), links, the focus ring, the selected tab, the selected segment, the border and text of a chip that is on, and progress. Green never fills the page or a card, and it is never used for dividers, body text or shadows.
3. **Status and domain colours** are those of ADR 0011: `destructive`, `warning*`, `zone-1` to `zone-4`, `phase-*`.
4. **The system bar follows the page:** `<meta name="theme-color">` carries the light and the dark `background`. The operating system draws the bar.

| Token                    | Light               | Dark                |
| ------------------------ | ------------------- | ------------------- |
| `background`             | `#FAFAFA`           | `#0B0B0C`           |
| `foreground`             | `#18181B`           | `#F4F4F5`           |
| `card`                   | `#FFFFFF`           | `#161618`           |
| `secondary`              | `#F4F4F5`           | `#232326`           |
| `secondary-foreground`   | `#18181B`           | `#F4F4F5`           |
| `muted`                  | `#F4F4F5`           | `#1F1F22`           |
| `muted-foreground`       | `#52525B`           | `#A1A1AA`           |
| `border` (decorative)    | `#E4E4E7`           | `#27272A`           |
| `input` (field boundary) | `#71717A`           | `#7C7C86`           |
| shadow colour            | `rgb(0 0 0 / 0.06)` | `rgb(0 0 0 / 0.35)` |

Contrast ratios (WCAG 2 relative luminance, as in `style-contrast.test.ts`; minimum 4.5 for text, 3 for UI boundaries):

| Pair                                  | Light | Dark  |
| ------------------------------------- | ----- | ----- |
| `foreground` on `background`          | 16.97 | 17.90 |
| `foreground` on `card`                | 17.72 | 16.44 |
| `muted-foreground` on `background`    | 7.41  | 7.68  |
| `muted-foreground` on `card`          | 7.73  | 7.05  |
| `muted-foreground` on `muted`         | 7.03  | 6.41  |
| `secondary-foreground` on `secondary` | 16.12 | 14.26 |
| `primary` on `background` (UI)        | 6.19  | 10.93 |
| `input` on `background` (UI)          | 4.63  | 4.76  |
| `input` on `card` (UI)                | 4.83  | 4.38  |
| `zone-1` on `background`              | 5.68  | 9.26  |
| `destructive` on `background`         | 6.26  | 8.62  |

The lowest text ratio is 5.68, the lowest UI ratio 4.38.

## Buttons

The button styles are the three of HIG: filled, tinted and plain. There is no outline button.

- **Filled** (`primary` fill, `primary-foreground` text): the one primary action of a view. It stands at the trailing edge of the top bar or at the top of the content (Target).
- **Tinted** (`accent` fill, `accent-foreground` text): the one action of a card or a row, and a reversible end action.
- **Plain** (green text, no fill): "Abbrechen", "Rückgängig", bulk actions and other secondary actions.
- **Destructive:** a red plain button, labelled with a verb and an object. It is never filled (Target).
- **Neutral controls:** the `ghost` variant stays neutral. Tabs, segments, the navigation and disclosure headers build on it, and only their selected state is green.
- **Chips:** a chip is a toggle, not a button style. A chip that is on keeps its neutral fill and shows a 2 px `primary` border, `primary` text and a check mark.

## Alternatives

- **Tinted surfaces with a darker `accent`:** the selected state separates, but the page stays green.
- **Warm neutrals (stone):** a warm grey next to the cool brand green reads muddy.
- **APCA instead of WCAG 2:** the conformance target is WCAG 2 (E-23), so the contrast test stays WCAG 2.

## Consequences

- Token values change without new token names, so `style-contrast.test.ts` covers every pair. `style-tokens.test.ts` pins the values.
- A change of a token value regenerates the visual regression baselines of the component stories (ADR 0010) in the same PR, reviewed by eye.
