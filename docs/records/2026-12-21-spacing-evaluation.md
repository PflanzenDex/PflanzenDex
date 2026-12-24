# Spacing evaluation on the three emulated phones (2026-12-21)

Issue #2410, US-QS-15, US-QS-32. No app code or spec changed. Findings are filed as issues #3067 to #3079.

## Method and limits

- **Walk:** every screen of `app/packages/e2e/support/display/screens.json` (169 screens) on `iphone16` (393 px), `oneplus15r` (424 px) and `small-android` (360 px), light and dark, 100 % text: 1012 captures of 1014 cells (`make device-check`). Two cells of the first batches failed with a seed gap and were not repeated.
- **DOM probe:** a temporary probe (not committed) measured gaps, paddings, bar heights and button sizes of each capture. Dark equals light in every spacing value; only the capture state differs.
- **Judges:** two `design-judge` runs, one for each half of the screens, read the screenshots and the probe values against `docs/guides/reference/style-guide.md` and `design-system.md`. Their full tables are in `2026-12-21-spacing-evaluation/findings-part-0.md` (rows `J0-nn`, 46 findings: P1 3, P2 26, P3 17) and `findings-part-1.md` (rows `H-`, `T-`, `S-`, `O-`, `C-`, `I-`, `W-`: 71 findings, P1 9, P2 28, and 56 generated P3 rows `A2-nn` for 2 px and 6 px gaps). Each row has page, device, theme, rule ID, measured px, expected px and screenshot.
- **Limits:** the shots show the first screen only (viewport), so clearance at the scroll end (SG-LIST-02) and safe areas (SG-SYS-03) are not judged. Image values are +-2 px. 200 % text is out of scope (owner decision 2026-12-13). Skeleton captures: `collection-small-android-light`, the iphone16 light `...-sheet-reference`; `friends-error-iphone16-dark` has no probe; four dark captures show a closed sheet or another state.
- **Screenshots:** only the nine cited ones are in `2026-12-21-spacing-evaluation/`. Other file names in the tables refer to the run folder; recreate one with `make device-check SCREEN=<id> DEVICE=<device>`.

## Verdict per candidate class

| class | verdict |
| --- | --- |
| 2 px and 6 px gaps | 2 px is a rule conflict (title and meta line, 46 of 84 screens), not a defect; 6 px confirmed on 35 captures; 20 px on 8 plant captures |
| card padding differs | confirmed: 4, 8, 12, 16 and 40/24 px |
| top bar taller than 45 px | confirmed: 48.6, 72.4, 97, 100.6 and 124.4 px |
| nested insets | confirmed: content at x 24 to 33 instead of 32 |
| same component, different spacing | confirmed (sheet bar, decision row, empty card, add action, segmented control, button 44 and 48 px) |
| height wasted | confirmed (54 px band, about 50 px hole, 80 px deck gap) |
| content behind top or tab bar | rejected: top bar 45 px sticky and tab bar 59 px fixed everywhere; scroll end not verifiable |
| page margin | no finding: 16 / 16 px on all screens; no button under 44 x 44 px |

## Issues filed

| issue | type, priority | group | finding rows | screenshot |
| --- | --- | --- | --- | --- |
| #3067 | bug P1 | top bar grows past 45 px | J0-04 to J0-06, H-01 to H-15 | `collection-equipment-item-sensor-bodenfeuchte-iphone16-light-100-screen.png` |
| #3068 | bug P1 | sheet confirm button wraps, title under it | J0-01 to J0-03, J0-22 to J0-26, S-01 to S-06 | `today-sheet-plan-small-android-light-100-screen.png` |
| #3069 | enabler P2 | plant page bands, gaps, jumping control | J0-07 to J0-11, J0-43, W-01 to W-04 | `collection-plant-overview-iphone16-light-100-screen.png` |
| #3070 | enabler P2 | Sammlung header | J0-12 to J0-21 | `collection-view-plants-iphone16-light-100-screen.png` |
| #3071 | enabler P2 | nested cards, navigation pills | J0-27 to J0-32, I-01 to I-05, I-10 | `account-functions-iphone16-light-100-screen.png`, `species-profile-iphone16-light-100-screen.png` |
| #3072 | enabler P2 | Entdecken deck | J0-33 to J0-35, J0-41 | `discover-view-suggestions-small-android-light-100-screen.png` |
| #3073 | enabler P2 | equipment item pages | W-08 to W-15 | (see #3067 shot) |
| #3074 | enabler P2 | half sheets cut content | O-01 to O-07 | `light-location-edit-iphone16-light-100-screen.png` |
| #3075 | enabler P2 | Heute banner and hints | J0-38, C-03, I-08, I-09, W-16 | `today-news-banner-iphone16-light-100-screen.png` |
| #3076 | enabler P2 | card padding, empty states | C-01 to C-08, J0-37 to J0-40, J0-42 | none |
| #3077 | enabler P2 | filled control in top bar | T-01 to T-04, J0-46 | none |
| #3078 | enabler P3 | remaining single findings, A2 rows | rest | none |
| #3079 | enabler P2 | spec proposals (below) | rules | none |

Priority rule (`parallel-work.md`): a bug is P1; the two bug groups are those the judges rated P1 (a primary control or the bar changes shape). Everything else is a consistency enabler, P2 (release R2); the generated gap rows are P3.

## Overlap with tickets in flight

- q-276 (back navigation, PR #3065): touches the parent title and chevron of the top bar. Affected: #3067 (J0-04 to J0-06, H-rows: SG-HEAD-04) and the "‹ without parent title" note of `collection-plant-notes` and `-history`. Recheck these rows after the merge.
- q-277 (Heute and news copy, PR #3066): affected: #3075 (J0-38, C-03, I-08, I-09, W-16) and the `today-*` pass list; the banner text may change line counts.
- #3053 is merged into dev; the walk was taken on `dev` at `f8efca758`, before it.

## Spec proposals (owner decisions, no spec edited; #3079)

1. Contradiction: SG-SHAPE-07 (4 px scale) against DS-29 (half steps 0.5 and 1.5). Proposed: the two lines of one text pair are 2 px apart, the only value off the 4 px scale; DS-29 allows `0.5` only for a text pair and no `1.5`, `2.5`, `3.5`.
2. Group and card padding: 12 px on all sides; a state that fills the page 24 px padding and 16 px between its parts.
3. Row text starts 16 px inside its group (32 px from the screen edge); with a thumbnail, 72 px; the border is drawn inside the padding.
4. Top bar when title and actions do not fit: one 45 px row; first the parent title goes (SG-HEAD-04), then the trailing text action moves into the menu, then the title wraps to two lines at most. Trailing items never go to a second row.
5. A filled control in the top bar is 36 px high with a 44 px hit area, 4 px of bar above and below.
6. The confirming action of a sheet is one word; the label never wraps in the bar at 360 px (the wording is an owner question).
7. A half sheet whose content is at most 96 px above half height opens at content height; a sheet never ends inside a control.
8. Absent content takes no height; 24 px between the action row and the first section; a hint between them is 12 px from both.
9. Term and value lists: term Subheadline in the secondary colour, value Body, 2 px apart, 12 px between pairs.
10. Fields of one group are 12 px apart, whatever the control.
11. The action of a page state is one filled button at content width, centred, 44 px high.
12. A list of navigation rows is one inset grouped list; a row is never its own card (SG-SHAPE-03).
13. In a sheet and in the first 200 px of a page a segmented control does not stack: labels drop the count, then it becomes a select.
14. Two buttons share a row only when both labels fit on one line at 360 px; otherwise they stack, filled one first.
15. SG-LIST-03: when a label gets less than 96 px or more than two lines, the value moves below it, for every row.
16. To measure, not judged: clearance of the last row above the tab bar (`pb-24` in the shell example gives 37 px against SG-LIST-02's 16 px).
Also from judge 0 (R-01 to R-13): add-action place (SG-HEAD-05 against SG-LIST-02), button height 44 against 48 px, view switch does not move; the texts are in `findings-part-0.md`.

Questions for the owner: (a) keep the 2 px text-pair exception or move to 4 px; (b) one add-action place; (c) button height 44 or 48 px; (d) card padding 12 px.

## Screens judged pass

About 60 screens pass for spacing, among them `operator-zahlen`, `operator-fristen`, `friends-requests`, `friends-news`, `today-news`, `today-locked`, `review`, `friend-devices`, `account-profile-sheet`, `collection-plant-notes`, `welcome` and its Keycloak pages; the full lists are at the end of both findings files.

## Not seen on the way (not spacing)

Half sheets that hold long lists (SG-SHEET-01/02), chevron rows in sheets (SG-SHEET-03), shadows on flow cards (SG-SHAPE-05): listed in `findings-part-1.md`; not filed here.

CI note: the first push of this branch ran with every change flag set, so `layout` and `docs-gates` were skipped; this follow-up commit changes only documentation and runs them.
