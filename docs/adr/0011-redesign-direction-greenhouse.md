# 0011 · Visual direction "Greenhouse" on Apple HIG: tokens, type, elevation, motion and navigation

- **Status:** accepted. A part that the app does not show yet is marked **Target**. Numbers that are not measured are starting values (assumption).
- **Story:** `US-QS-14` (`docs/specs/product/14-cross-cutting.md`), decision record E-24 (`docs/specs/product/16-releases-and-decisions.md`)
- **Rules:** `docs/guides/reference/style-guide.md` (the look and behaviour) and `docs/guides/reference/design-system.md` (DS-25 and section 3: how the code meets them). Colour of surfaces and text: ADR [0017](0017-neutral-surfaces-green-for-intent.md). Tokens as CSS variables and dark mode: ADR [0007](0007-component-library-storybook-bundle-budget.md).

## Context

Apple's Human Interface Guidelines (HIG) decide the structure and the patterns of the app: type styles, bars, sheets, lists, buttons and motion. Where the operating system owns a behaviour, the platform decides (Android system Back, native pickers, share sheet, notifications). WCAG 2.2 level AA applies on top. Where HIG is silent, the product principles P-01 to P-12, the wording and the glossary hold.

HIG does not give a brand. This ADR gives the brand ("Greenhouse") and the values of the design tokens. The tokens live in `app/packages/web/src/styles/tokens.css`; components use only tokens. The mockups of the direction are in `docs/records/design`. Where a mockup and this ADR disagree, this ADR wins.

## Decision 1 · Direction "Greenhouse"

- **Decision:** soft surfaces, photo-led rows, large radius, one calm green as the brand colour, cool neutrals without warmth, capsule-shaped buttons and a capsule behind the selected tab, short and gentle motion.
- **Reason:** it fits plant photos and keeps the app calm when many tasks are due. A game-like look needs invented rarity data (P-08).
- **Consequence:** no leaderboards, rankings or rarity tiers appear in the visual language.

## Decision 2 · Colour tokens of the brand and of status

- **Decision:** the role names of `tokens.css` stay, so `style-contrast.test.ts` covers every pair. This decision owns the green, the accent and the status colours. Surfaces and text are neutral (ADR 0017). The PR that adds a new pair also adds it to the test.

| Token                     | Light     | Dark      |
| ------------------------- | --------- | --------- |
| `primary`                 | `#1B6B4A` | `#7BD3A0` |
| `primary-foreground`      | `#FFFFFF` | `#0B2316` |
| `accent` (selected, soft) | `#D8EEDF` | `#1F3A2B` |
| `accent-foreground`       | `#124A32` | `#A9E8C4` |
| `ring`                    | `#1B6B4A` | `#7BD3A0` |
| `destructive`             | `#B3261E` | `#FF8A80` |
| `destructive-foreground`  | `#FFFFFF` | `#2A0A08` |
| `warning`                 | `#FFF1CF` | `#3A2F10` |
| `warning-foreground`      | `#6B4700` | `#F2C766` |
| `warning-border`          | `#8A5A00` | `#E0A92E` |

The domain colours (`zone-1` to `zone-4`, `phase-growth`, `phase-dormancy`) are in `tokens.css`. Each passes 4.5:1 on `background` and `card`.

Contrast ratios (WCAG 2 relative luminance, as in `style-contrast.test.ts`; minimum 4.5 for text, 3 for UI boundaries and focus). The pairs on the neutral surfaces are in ADR 0017.

| Pair                                      | Light | Dark |
| ----------------------------------------- | ----- | ---- |
| `primary-foreground` on `primary`         | 6.46  | 9.21 |
| `accent-foreground` on `accent`           | 8.39  | 8.85 |
| `destructive-foreground` on `destructive` | 6.54  | 8.03 |
| `warning-foreground` on `warning`         | 7.42  | 8.24 |
| `warning-border` on `warning` (UI)        | 5.29  | 6.20 |

- **Consequence:** dark mode follows the system (ADR 0007 decision 6). Photos get no colour filter.

## Decision 3 · Typography

- **Font:** one family, **Figtree**, self-hosted as a variable font in WOFF2 (SIL Open Font License; no request to a third-party font host, P-05). Fallback stack `system-ui, sans-serif`. `font-display: swap`. The font file is no JavaScript and does not count against QG-U6, but it must not lower Lighthouse (QG-U1).
- **Weights:** 400, 600 and 700. 700 is for the large title only.
- **Scale (Target):** the HIG text styles, in rem on a 16 px root, so text follows the browser's text size.

| Text style  | Size  | Weight | Use                                                  |
| ----------- | ----- | ------ | ---------------------------------------------------- |
| Large Title | 34 px | 700    | the title of the start page of a tab                 |
| Title 2     | 22 px | 600    | the title in a sheet or a dialog                     |
| Headline    | 17 px | 600    | section headers, the title in the top bar            |
| Body        | 17 px | 400    | names, sentences, row titles, field values           |
| Subheadline | 15 px | 400    | meta lines and hints                                 |
| Footnote    | 13 px | 400    | chips, badges and labels                             |
| Caption     | 12 px | 400    | chips, badges and labels where Footnote does not fit |

- **Rules:** text never goes below 12 px, and 12 px text also meets 4.5:1. Line height 1.25 for titles and headlines, 1.4 for running text (starting values). Numbers in tables and counters use tabular figures. Text scales to 200 % without cut text (WCAG 1.4.4). The step to this scale changes the story snapshots (ADR 0010).

## Decision 4 · Spacing, radius and elevation

- **Spacing:** the 4 px scale. Page margin 16 px below 768 px, 24 px from 768 px, 40 px from 1280 px. 8 or 12 px inside a group, 24 px between sections. Every touch target is at least 44 x 44 px (HIG, WCAG 2.5.8).
- **Radius tokens:** `radius-control` 14 px (inputs, small buttons, chips with text), `radius-tile` 16 px (photo tiles), `radius-card` 22 px (grouped lists and cards; 24 px from 1280 px), `radius-pill` 9999 px (buttons, the selected-tab capsule, chips).
- **Elevation (Target):** one level. Only a surface that floats above the page has a shadow: a sheet, a dialog, a menu, a popover and the thumb of the selected segment. A list, a group or a card in the page has no shadow; it stands apart by the surface step from `background` to `card`. In dark mode a floating surface also has a 1 px `border`, because shadows are weak there. Token: `elevation-2`, `0 8px 24px` in the shadow colour of ADR 0017.

## Decision 5 · Motion

- **Tokens:** `motion-fast` 120 ms (press, toggle), `motion-base` 200 ms (entry of a new row, chip, sheet content), `motion-slow` 320 ms (pushed page, sheet). Easing `cubic-bezier(0.2, 0, 0, 1)` for entering, `cubic-bezier(0.4, 0, 1, 1)` for leaving. All durations are starting values.
- **Moves (Target):**
  - A pushed page slides in from the trailing edge and slides out on Back, over `motion-slow`. The bars stay still.
  - A tab change is instant, with no transition.
  - A photo grows from its row into the photo viewer (shared element).
  - Only a row that is new to a list animates its entry. A list that loads does not.
  - On Android the system draws the predictive Back animation; the app adds no second transition on top of it.
- **Tools, in this order:** (1) CSS transitions and keyframes; (2) the View Transitions API (same document) for the pushed page and the shared element, where the browser has it; else the view changes at once; (3) at most **one** small animation library, loaded only by the screen that needs it. The only expected user is the swipe stack on Entdecken (drag and spring). The library comes in only after a measurement shows that pointer events and CSS transforms are not enough and that the initial bundle stays within QG-U6.
- **Reduced motion:** with `prefers-reduced-motion: reduce`, or with "Bewegung aus" in the app, the motion tokens collapse to 0 ms and no View Transition runs. A movement becomes an instant change or a fade; the result stays visible. Every swipe has a button alternative (WCAG 2.5.1).
- **Rules:** animate `transform` and `opacity` only. Nothing moves on its own for more than 5 seconds (WCAG 2.2.2). No motion carries information that is not also shown as text or an icon.

## Decision 6 · Layout and navigation

- **Mobile first.** Design width 360 px. No sideways scroll down to 320 px and at 400 % zoom (WCAG 1.4.10).
- **Below 1024 px (Target):** a tab bar at the bottom with five fixed tabs: "Heute", "Sammlung", "Entdecken", "Freunde" and "Konto". Each tab has an icon and a label. The tab bar is never hidden, and no tab moves or disappears. "Prüfliste" and "Betreiber" are rows in "Konto" for the accounts with that role. The tab bar is for navigation only and holds no action.
- **From 1024 px (Target):** a labelled sidebar, 248 px wide, with the same destinations, rendered from the same list. There is no navigation rail. Beside a list, the pane of 384 px (starting value) shows the pushed page of the selected row.
- **Selected tab:** a capsule in `accent` behind the icon and a semibold label, plus `aria-current`. Selection is never shown by colour alone (WCAG 1.4.1).
- **Pages:** each tab has its own stack of pushed pages. A tap on the current tab goes to its start page; a second tap scrolls to the top. **Target:** a cold start restores the last tab and page; after more than 8 hours it opens "Heute". Android Back at the start page of a tab goes to "Heute", and at "Heute" it leaves the app.
- **Scrolling (Target):** a page is one scroll view under a fixed top bar and a fixed tab bar. The start page of a tab shows a large title that moves into the top bar when the content scrolls; a pushed page shows its title in the bar. In a window lower than 30 rem (starting value) the bars scroll with the content (WCAG 1.4.10).
- **Top bar (Target):** the title of the current page, never the product name. On a pushed page the back control at the leading edge shows "‹" and the title of the parent page; its accessible name is "Zurück zu <parent>". The one primary action of the page stands at the trailing edge of the top bar or at the top of the content.
- **Sheets (Target):** a sheet holds a task, never a page. Below 768 px it rises from the bottom; from 768 px it is a centred form sheet, and from 1024 px it stands over the dimmed split view, never in the pane. "Abbrechen" stands at the leading edge of its bar and the confirming action ("Sichern") at the trailing edge. Scrolling its content grows a sheet to full height; there is no "Vollbild" button. "Messen" and the plant forms are full-height sheets.
- **Empty, loading and error states** each offer a next action (P-09). An unknown value shows "unbekannt" (P-08).

## Decision 7 · Gates and snapshots

- QG-U5 conformance, QG-U6 bundle budget, DS-48 and the layout limits apply to every design change. A change that needs a gate file stops and asks the owner.
- The story snapshots (`ds-snapshots`, ADR 0010) change only through the documented update command, in the PR that changes the design, and the PR says so.

## Consequences

- The look changes in one place first (tokens), then in the shell, then in the screens. Components use only tokens, so the app stays consistent between these steps.
- The rules in `style-guide.md` and `design-system.md` cite the tokens in `tokens.css`, not the tables of this ADR.
- Not decided here: rarity or ranking visuals (not allowed without a citable source, P-08).
