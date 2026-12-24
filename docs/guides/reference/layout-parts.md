# Layout parts: convert a page

A page sets no distance of its own. The layout parts set the distances (US-QS-15, SG-SHAPE-07, issue 3121). The parts are in `app/packages/web/src/shared/patterns/layout/`. `Section` is in `shared/patterns/elements/section-label/section/`. The catalog `layout/` shows each part and its variants.

## Rules

- A part takes no distance and no class. If a page needs another arrangement, use a variant that has a name. Add a variant before you add a part.
- A part renders a `div`. `as` names another element from a closed set. For a list, pass `as="ul"` or `as="ol"`, and `label` for its name.
- A `section`, `FormRoot`, `SkeletonGroup`, `aside`, bordered box or `label` keeps its element. Put the part inside it. Text classes, borders and padding stay on that element.

## Before and after

| Case                                                        | Before                                                                                | After                                                                                                                 |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Sections of a page                                          | `flex flex-col gap-6`                                                                 | `<PageSections>` (24 px)                                                                                              |
| Blocks inside a group                                       | `flex flex-col gap-4`                                                                 | `<Stack>` (12 px)                                                                                                     |
| Heading and its content                                     | `<section className="flex flex-col gap-2">` with an `h2`                              | `<Section label={…}>`                                                                                                 |
| Fields of a form                                            | `flex flex-col gap-3`                                                                 | `<Stack>`                                                                                                             |
| Column of parts that read as one                            | `flex flex-col gap-2`                                                                 | `<Stack dense>`                                                                                                       |
| Label and its control                                       | `<label className="flex flex-col gap-1">`                                             | `<label><Stack dense as="span">` (8 px)                                                                               |
| Lines of text                                               | `flex flex-col gap-0.5`, `gap-1` or `gap-1.5`                                         | `<TextPair>` (4 px)                                                                                                   |
| List                                                        | `<ul className="m-0 flex list-none flex-col gap-2 p-0">`                              | `<Stack as="ul" dense>`                                                                                               |
| List with markers                                           | `<ul className="m-0 flex list-disc flex-col gap-1 pl-5">`, `list-decimal` for steps   | `<TextList kind="bulleted">` or `kind="numbered"` (4 px); the text size goes on an element around it                  |
| Picture and caption                                         | `<figure className="m-0 flex flex-col gap-1">`                                        | `<TextPair as="figure">` (the `figcaption` stays a child)                                                             |
| Outer element that scrolls or grows                         | `<aside className="flex min-h-0 flex-col gap-3">`                                     | the `aside` keeps `flex min-h-0 flex-col`, with `<Stack fill>` inside                                                 |
| Buttons or chips, any wrapping row                          | `flex flex-wrap gap-2` or `gap-3`                                                     | `<ControlRow>` (8 px)                                                                                                 |
| Row that stays on one line                                  | `flex items-center gap-2`                                                             | `<ControlRow nowrap>`                                                                                                 |
| Title left, action right                                    | `flex items-baseline justify-between gap-3`                                           | `<ControlRow justify="split" align="baseline">`                                                                       |
| Row at the end or in the middle                             | `flex justify-end gap-2`                                                              | `<ControlRow justify="end">`                                                                                          |
| Buttons under each other on a phone                         | `flex flex-col gap-2 sm:flex-row`                                                     | `<ControlRow stack>`                                                                                                  |
| Meta line with two distances                                | `flex flex-wrap gap-x-3 gap-y-1`                                                      | `<MetaLine>` (8 px beside, 4 px between lines)                                                                        |
| Fields in two columns                                       | `grid gap-3 sm:grid-cols-2`                                                           | `<Columns kind="fields">`                                                                                             |
| Card grid                                                   | `grid gap-3 sm:grid-cols-2 lg:grid-cols-3`                                            | `<Columns kind="cards">` (two from 32 rem, three from 48 rem)                                                         |
| Two short fields at every width                             | `grid grid-cols-2 gap-3`                                                              | `<Columns kind="pair">`                                                                                               |
| Tiles                                                       | `grid grid-cols-[repeat(auto-fit,…)] gap-3`                                           | `<Columns kind="tiles">`                                                                                              |
| Terms and values                                            | `grid grid-cols-[auto_1fr] gap-x-3`                                                   | `<Columns kind="terms" as="dl">`; for unknown facts that fold, `FactGrid`                                             |
| Facts of a record, term over value on a phone               | `<dl className="grid gap-3 @min-[24rem]:grid-cols-[auto_1fr]">`, `contents` pairs     | `<Columns kind="facts" as="dl">`, each pair a `<TextPair>`; the text size goes on an element around it                |
| Small equal cells                                           | `grid grid-cols-6 gap-1`                                                              | `<Columns kind="cells">`                                                                                              |
| Distance or direction that changes with the width           | `gap-3 md:gap-6`                                                                      | one arrangement for all widths: `PageSections` or `Stack`                                                             |
| Panes side by side                                          | `flex gap-6`                                                                          | `<PageSections side>`                                                                                                 |
| Column with its own alignment                               | `flex flex-col items-center gap-2`                                                    | `<Stack dense align="center">` or `<TextPair align="center">`                                                         |
| Margin                                                      | `<p className="mt-2">`                                                                | make the parent a part and remove the margin, also a margin passed to `Banner`, `WishNote`, `OfflineNote` or `Button` |
| Hit area                                                    | `-my-3`                                                                               | `className={LINE_HIT}` (`shared/feedback/line-hit`)                                                                   |
| Distance passed to a shared component                       | `<FieldSet className="gap-4">`, `contentClassName`, `listClassName`, `panelClassName` | remove it, so that the distance of the component applies, or put a part inside                                        |
| Icon and text                                               | `flex items-center gap-2`                                                             | one `<span className="inline-flex items-center gap-2">`                                                               |
| Class on the children                                       | `[&>button]:grow`                                                                     | `className="grow"` on each child                                                                                      |
| Page with a large title and a line below it                 | `gap-2` under the title and `mt-4` before the sections                                | `<TitledSections header={…} line={…}>` (8 px, then 24 px)                                                             |
| Cards that hold fields                                      | `grid grid-cols-1 gap-3 @2xl:grid-cols-2`                                             | `<Columns kind="wideCards">` (two from 42 rem)                                                                        |
| Loading row of a grouped list                               | a row built by hand in a skeleton                                                     | `<GroupedRowSkeleton />` (`shared/lists/grouped-list`)                                                                |
| Box of a chart over time                                    | the grid of the axis labels and the dates                                             | `<PlotFrame>` (`shared/patterns/display/plot-frame`)                                                                  |
| Printed label                                               | `gap-[2mm] p-[2mm]` with a size in mm                                                 | `<PrintLabel>` (`shared/patterns/display/print-label`)                                                                |
| Margin of the page around a part that stands outside `main` | `mx-4 mt-4 md:mx-6 md:mt-6 xl:mx-10`                                                  | `className={PAGE_MARGIN.around}` (`layout/page-sections/page-margin`)                                                 |

A child of `Columns` that spans two columns takes `@md:col-span-2` (`@lg:col-span-2` in `cards`, which has two columns from 32 rem), because the columns follow the width of their box.

If a case fits no row, report it to the orchestrator. No page sets its own distance.

## Check

The lint rule `layout/no-hand-set-distance` (issue 3121) reports each distance that a page sets by hand. It reads all web sources outside `shared/`, without tests and stories. It does not report padding, `0` or `auto` margins, horizontal margins, or the gap inside one line. The places that exist already are in `app/config/gates/baselines/hooks-baseline.json`. That list only shrinks. After you convert files, remove their entries. Run this from `app/`:

```bash
pnpm exec eslint --prune-suppressions --suppressions-location config/gates/baselines/hooks-baseline.json packages/web/src/<area>
```

Then run `pnpm run lint`. It fails if a file has a distance that the list does not name, or if the list names more than the file has.
