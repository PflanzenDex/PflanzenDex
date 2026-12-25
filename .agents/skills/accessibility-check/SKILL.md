---
name: accessibility-check
description: Use when you build or change anything a keeper sees or operates in app/packages/web: a view, dialog, list, form, button, toggle, gesture or flow (FR-QG-10 item 11). Load it before you write the UI code, also when add-epic-feature or another skill applies. Walks the keyboard path and the visible focus by hand and names which automated gate already covers what; screen reader, 400 % zoom, 200 % text, reduced motion and forced colors are deferred until the public launch.
---

# Accessibility check

Scope until the public launch: per change, check axe, visible unobscured focus and 44 px targets (section 1), walk the keyboard (section 2), and check reflow at 360 px and the dark scheme (section 3). Screen reader, 400 % zoom, 200 % text, orientation, text spacing, reduced motion and forced colors are deferred: do not run them per change. Their steps are in `.agents/skills/accessibility-check/deferred-checks.md`; read it only when the brief asks for one of them, or for the work before the launch. The automated 200 % text, orientation, text spacing, 400 % zoom and forced colors specs sit behind the switch `E2E_DEFERRED` (owner decision 2026-12-25): no pull request job and no blocking nightly job runs them. `nightly-a11y` (blocking for releases) repeats the section 1 checks over every screen at the gate sizes, with no 200 % text size; the warning run `nightly-a11y-report` watches forced colors and reduced motion and never fails; screen reader narration has no run until the launch work. The criteria stay in the spec.

Automated gates come first (section 1). This playbook covers what they cannot, above all the real focus order. The target is WCAG 2.2 AA (NFR-13, E-23; EN 301 549 V3.2.1 is the legal floor); the axe run applies the WCAG 2.2 rules (FR-QG-24). Visual and interaction rules are in `docs/guides/reference/style-guide.md` (SG-BASE-01, SG-BASE-02). The standing criteria are US-QS-08 to US-QS-12 in `docs/specs/product/14-cross-cutting.md`; the bracketed numbers in the steps name the WCAG success criteria they cover.

Run the steps on each changed view and on every layer it opens: a phone at 390 × 844 px and a desktop at 1440 × 900 px (the screenshot sizes of `story-test-protocol`). Start the app with `make dev`, and `make auth-up` for sign-in.

## 1. What the automated gates already cover

| Gate                                                | Command                                                                                                                                                                       | What it covers                                                                                                                                                                                                                                                                                  |
| --------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Axe and keyboard walk per registered view and layer | `make a11y-routes` (QG-U7, FR-QG-24)                                                                                                                                          | every view and layer has an entry in `app/packages/e2e/support/display/screens.json`; no serious or critical axe violation; Tab reaches every control with a visible focus; no keyboard trap. Known findings sit in `app/config/gates/baselines/a11y-routes-baseline.json`, which only shrinks. |
| Register                                            | web unit tests `app/packages/web/src/app/tests/routes-register.test.ts` and `app/packages/web/src/shared/patterns/responsive/layer-sheet/layer-host-guard.test.ts` (FR-QG-24) | a route or layer without an entry fails                                                                                                                                                                                                                                                         |
| Axe in the end-to-end flows                         | `make e2e` (QG-T3, QG-U1)                                                                                                                                                     | serious and critical axe findings block                                                                                                                                                                                                                                                         |
| Component conformance                               | `make conformance` (QG-U5, FR-QG-09)                                                                                                                                          | axe, 44 px targets, focus and overlays per story, light and dark, 360 px; report only until it is switched to blocking                                                                                                                                                                          |
| Fit at the supported sizes                          | `make one-screen` (QG-U8, US-QS-15, DS-58)                                                                                                                                    | no page or inner scroll from 360 × 640 to 1920 × 1080; transitional: replaced by SG-NAV-04/SG-LIST-01, changes per fix ticket (style-guide section 3)                                                                                                                                           |
| Design system rules                                 | `make gates` (runs `design-system`, DS-37 focus outline among them)                                                                                                           | the rules marked 🔒 in `docs/guides/reference/design-system.md`                                                                                                                                                                                                                                 |
| Shortcut register                                   | not built yet (US-QS-11)                                                                                                                                                      | open gap: the reserved-key test of FR-QG-24 waits for it                                                                                                                                                                                                                                        |

Axe finds only part of the failures. The steps below find the rest, so a green gate does not close the checklist.

## 2. Keyboard walk

Do this with the mouse out of reach and Chromium at 1440 × 900 px.

1. From the top of the page press Tab. The first stop is the skip link "Zum Inhalt springen"; Enter moves the focus past the navigation to the main content (US-QS-08, 2.4.1).
2. Press Tab and Shift+Tab through the whole view and every layer it opens. The order follows the visual reading order, every stop shows a visible focus ring (DS-37, 2.4.7), and no sticky part (bottom bar, sticky footer, open sheet) covers the focused element (2.4.11).
3. Activate every control with Enter, and buttons and checkboxes also with Space. Open each layer, dialog and menu and close it with Esc; the focus returns to the control that opened it (DS-40, DS-59, 2.1.2).
4. Inside a widget (tabs, menu, segmented control) use the arrow keys, Home and End. Leave every widget again with the keys the view names; there is no trap (2.1.2).
5. Wherever a swipe or drag does something, find the same result on a button (US-QS-08, 2.5.1, 2.5.7).
6. Submit a form with empty required fields. The focus moves to the first invalid field or to an error summary, and each message names its field (US-QS-10, 3.3.1).
7. Write the stops into the protocol as a table: number, element, visible focus (yes or no), result.

## 3. Reflow at 360 px and dark scheme

1. A window of 360 × 640 px: no horizontal scrolling, no content cut off (1.4.10).
2. DevTools, Rendering, emulate `prefers-color-scheme: dark`: the focus indicator, the borders of controls and the status texts stay visible, and the text keeps its contrast (1.4.3, 1.4.11).

## 4. Record the result

Write the result into the story's test protocol, following `story-test-protocol` (file and screenshot folder under `docs/records/test-logs/`, legend, header, one section per criterion with "Erwartet" and "Beobachtet").

- One section per standing criterion (US-QS-08 to US-QS-12) that the change touches, plus "Keyboard walk" when a view or control changed. "Screen reader" is deferred.
- Quote the result of `make a11y-routes` with its findings; `make a11y-routes-report` prints the table per screen.
- Put the keyboard table from section 2 in the protocol.
- Note the browser and version, the screen reader and version, and the zoom and text settings used.
- Mark everything not done as ⏭️ (for example no screen reader on the machine). Never write ✅ for what only the automated run shows, without saying so (story-test-protocol, step 7).
- Link the protocol from the pull request under "Test evidence", and tick "View, flow or control changed?" in the Definition of Done only with this text in the PR.

## 5. When something fails

- A keyboard trap, a missing focus ring or an unlabelled control: write a failing automated test first where possible (an e2e keyboard test or a component test), then the fix, then update the protocol (story-test-protocol, step 9).
- Do not add a finding to `app/config/gates/baselines/a11y-routes-baseline.json` or any other baseline to make a run pass. Baselines only shrink (FR-QG-17); the hook judges a change that grows one.
- A gap the story cannot fix goes into the protocol under "Offene Punkte" and into a GitHub issue with the label `accessibility`; the known gaps are what the accessibility statement lists (US-QS-13).

## Check

```bash
make skills-check
```

Expected: `make skills-check` passes. The automated run this playbook pairs with, `make a11y-routes`, needs Docker and is not part of this check; its findings are printed by `make a11y-routes-report`.
