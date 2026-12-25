---
paths:
  - "app/packages/web/**"
---

# Rules for `packages/web` (React PWA)

- Mobile first (P-11): design for a phone next to the plant (photo, measure, water, repot), then widen. Touch targets and one-hand use matter more than desktop density.
- All UI texts are German (the only German in the code). No hard-coded English strings in the UI.
- UI texts live in the feature's message table `<feature>/<feature>.de.json` and are read through `texts()` from `shared/lib/text-rules/texts.ts`, never as literals in JSX or user-facing props (FR-QG-26). The ESLint rule `ui-text/no-literal-text` reports a literal, and no file has an exception.
- Import `core` only from the package root `@pflanzendex/core` (AB-2). Never import API or db code; talk to the backend over HTTP only (AB-6).
- Translate errors by their `code` into the German text; never show raw server messages or exception text to the user (P-10).
- Every view says what to do next (P-09): empty states and errors offer an action.
- Unknown values show "unbekannt", never an invented number (P-08).
- Tokens come from OIDC with PKCE; passwords never touch our code (FR-ACC-03). No secrets in `VITE_*` variables.
- Visual and interaction rules are in `docs/guides/reference/style-guide.md`. It takes precedence over `design-system.md` (SG-BASE-02: WCAG 2.2 AA, then the style guide, then HIG, then `design-system.md`; the owner's HIG decisions live in the style guide).
- Before building a component, check the component inventory in `docs/guides/reference/design-system.md` (section 4.4); a new component in `shared/ui`, `shared/patterns` or `app/frame` gets its row there (`make reference-check`, US-QG-10).
- `shared/ui` is flat: one file `<name>.tsx` for each primitive, parts as `<name>.<kind>.ts(x)`, no subfolder (rule R3, issue 2509). A new primitive comes from `pnpm dlx shadcn@latest add <name>` and is adapted in the same pull request; an owned primitive is never overwritten. The rules and the read-only commands (`info`, `view`, `docs`, `add <name> --dry-run --diff`) are in `docs/guides/reference/design-system.md`, section 1.4.
- Tests carry the story ID in the name; components are tested through what the user sees.
- Styling is Tailwind utility classes on components; `styles/tokens.css` (tokens, `@theme`, base layer with preflight) is the only stylesheet. No `*.css` next to components, no legacy class names, no `!` overrides (DS-27, DS-33).
- Distances between blocks come from the layout parts (`PageSections`, `Section`, `Stack`, `ControlRow`, `TextPair`, `GroupedList`), never from a `gap-`, `space-y-` or margin class in a page (SG-SHAPE-07, ESLint `layout/no-hand-set-distance`, issue 3121).
- Accessibility is part of every view, flow and control (FR-QG-10 item 11, NFR-13): the standing criteria of US-QS-08 to US-QS-12 in `docs/specs/product/14-cross-cutting.md` hold, but until the public launch a change is checked for keyboard reach, visible unobscured focus, 44 px targets, reflow at 360 px, dark scheme and axe only. The deferred checks (200 % text, orientation, text spacing, 400 % zoom and forced colors in the e2e specs) run only behind the switch `E2E_DEFERRED` (`support/deferred.ts`; owner decision 2026-12-25): no blocking job runs them. Forced colors and reduced motion over the routes run in the warning run `nightly-a11y-report`, which never fails; screen reader narration and shortcuts on phones are deferred. `nightly-a11y` (blocking for releases) repeats the per-change checks over every screen. Check by hand with the playbook `.agents/skills/accessibility-check`. Focus moves on a view change go through `shared/platform/routing/route-focus/` and announcements through `shared/platform/announcer/` (DS-68, SG-FEED-04); there are no toasts (SG-FEED-01); the shortcut rules are DS-70.
- Focus and contrast rules are DS-37, DS-38 and DS-40 in `docs/guides/reference/design-system.md`; `make a11y-routes` (QG-U7) runs axe and the keyboard walk over every registered view and layer.
- Before you push a change to a UI text or a layout, run the affected screen with `make one-screen SCREEN=<id>` (issue 1608): CI otherwise finds an overflow 10 to 20 minutes later, in the one-screen gate. Transitional: this holds while the one-screen gate measures what it measures today; the design-review fix tickets change it part by part, each in its own owner PR (owner decision 2026-11-14), and this line follows them.
