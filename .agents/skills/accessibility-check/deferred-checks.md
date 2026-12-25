# Deferred accessibility checks

These checks are deferred until the public launch. Do not run them per change. Run them only when the brief asks, or for the work before the launch. The automated specs of 200 % text, orientation, text spacing, 400 % zoom and forced colors sit behind the switch `E2E_DEFERRED` (the groups are in `app/packages/e2e/support/deferred.ts`; owner decision 2026-12-25): no pull request job and no blocking nightly job runs them. Reduced motion has two short tests in `make e2e`, and the warning run `nightly-a11y-report` checks reduced motion over the routes; it never fails. Forced colors over the routes run only by hand (`A11Y_ROUTES_MEDIA=forced-colors make a11y-routes`). The criteria stay in the spec (US-QS-08 to US-QS-12 in `docs/specs/product/14-cross-cutting.md`). The setup, the sizes and the record are in the main playbook, `.agents/skills/accessibility-check/SKILL.md`.

## Screen reader smoke test

Use one screen reader of the platform (NVDA or Narrator on Windows, VoiceOver on macOS or iOS, Orca on Linux) and write its name and version into the protocol header. If none is available on the machine, mark this section ⏭️. The browser's accessibility tree in DevTools is a proxy only; say so in the protocol and do not write it up as a spoken result.

1. Open the view: its title is announced ("… – PflanzenDex") and the focus is on its main heading (US-QS-09, 2.4.2, 2.4.3).
2. Header, navigation and main content are reachable as regions, and the view has exactly one h1 (1.3.1, 2.4.6).
3. Save, delete or tick off something: the result is announced once ("Gespeichert", "Behandlung abgehakt") and the focus stays on the control (US-QS-10, 4.1.3).
4. A write that is buffered offline: both states are announced and shown as text (US-QS-10, P-10).
5. A photo: its alternative text names the species or specimen and the date; a decorative image is silent (1.1.1).
6. A status shown by colour, icon or emoji (care phase, etiolation, overdue) is also read as text (1.4.1).
7. An unknown value is read as "unbekannt", never as a number (P-08).
8. A chart: the same values are available as text or a table (1.1.1, 1.3.1).

## Zoom, text size and viewport

1. Browser zoom 400 % on a 1280 px window (the same as 320 CSS px): no horizontal scrolling, no content cut off (1.4.10, 1.4.4, US-QS-12).
2. Text size 200 % (set the root font size, or the operating system text size): no overlapping text, no button or row label that breaks between random letters (a word wider than its row breaks at a syllable with a hyphen); content that no longer fits scrolls inside its own region, not the page (DS-61, DS-63).
3. User text spacing (line height 1.5, paragraph spacing 2, letter spacing 0.12 and word spacing 0.16 times the font size; a bookmarklet or an injected stylesheet): no text overlaps or is cut off (1.4.12).
4. Portrait and landscape, at 360 × 640 and 390 × 844 px for phones and 1024 × 768 px for a tablet: every view works in both (1.3.4).

## Reduced motion and forced colors

1. DevTools, Rendering, emulate `prefers-reduced-motion: reduce`: layers and pages change without sliding, toggles switch without animation, and nothing is lost (2.3.3, US-QS-12).
2. DevTools, Rendering, emulate `forced-colors: active`: the focus indicator, the borders of controls and the status texts stay visible (1.4.11, 2.4.7). A box-shadow ring can vanish in forced colors; if it does, report it as ❌. Do not fix it with `outline: none` (DS-37 allows that only for a heading that is focused by script).
