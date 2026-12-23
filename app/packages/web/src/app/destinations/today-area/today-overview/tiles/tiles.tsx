import { Suspense } from "react";
import { Link } from "react-router";
import { Button } from "@/shared/ui/button";
import {
  todayAddress,
  type TodaySection,
} from "@/shared/patterns/navigation/navigation/navigation";
import { pushedState } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { plurals, texts } from "@/shared/lib/text-rules/texts";
import type { DrawTile, TodayTile } from "../../today-area";
import table from "./tiles.de.json";

const t = texts(table);
const plural = plurals(table);

/** The count that picks the form of the treatments label: only a loaded count counts; while it loads or failed the plural stands (US-QS-32). */
const treatmentsCount = (category: CategoryCount): number | undefined =>
  category.status === "ready" ? category.count : undefined;

/** What a category tile and the summary need of one list (US-QS-18). */
export type CategoryCount = {
  status: "pending" | "ready" | "error";
  count: number | undefined;
};

/**
 * The look of a tile that opens a page: the tile radius of 16 px (SG-SHAPE-01), not a pill, so the longest label ("Behandlungen")
 * keeps clear of the rounded edge in a 104 px tile at 360 px (issue 1092). Neutral like every count (US-QS-32, SG-COLOR-01,
 * F-0022): the fill of a group of rows and foreground text, no green outline.
 */
const TILE =
  "h-auto min-h-14 w-full flex-col items-center justify-center gap-0 rounded-tile border-transparent bg-card px-1 py-1 text-center text-foreground hover:bg-muted hover:text-foreground";
/**
 * The category tiles: three in a row while a tile holds its label (6.5 rem, 104 px at normal text, starting value); at a
 * larger text size the tiles stack, one per row, so no label runs into its neighbour (issue 1019). The `minmax` is a rem
 * value on purpose, so it grows with the text. The page sections of "Heute" put the tiles 24 px below the section above
 * them (SG-SHAPE-07, F-0028); the tiles are 8 px apart, so three stay in a row at 360 px.
 */
const TILE_GRID = "m-0 grid list-none grid-cols-[repeat(auto-fit,minmax(6.5rem,1fr))] gap-2 p-0";

/** The id of the link of a tile: the focus finds it again when Back returns from its page (WCAG 2.4.3). */
const tileId = (section: TodaySection) => `today-${section}-tile`;

/**
 * One tile per category: its name and count as text; it is a link to the page of its list, pushed in the stack of "Heute"
 * (US-QS-18, DS-58).
 */
export function CategoryTile(props: { id: TodaySection; label: string; category: CategoryCount }) {
  const { category } = props;
  return (
    <li>
      <Button asChild variant="tinted" size="sm" className={TILE}>
        <Link id={tileId(props.id)} to={todayAddress(props.id)} state={pushedState()}>
          {category.status === "ready" ? (
            // Zero reads as nothing to work through, not as a number to tap (SG-LIST-05): regular and muted.
            <span
              className={
                category.count === 0
                  ? "text-base tabular-nums text-muted-foreground"
                  : "text-base font-semibold tabular-nums"
              }
            >
              {category.count}
            </span>
          ) : category.status === "error" ? (
            // A count that could not be read is unknown, never a number (P-08, SG-LIST-05): plain words, no tabular figure; the layer says why.
            <span className="text-sm">{t("tiles.failed")}</span>
          ) : (
            <span className="text-sm text-muted-foreground">{t("tiles.loading")}</span>
          )}
          {/* A space between count and label: the accessible name reads "1 Behandlung" (US-QS-32, F-0071); the flex column shows none. */}{" "}
          {/* A word never breaks inside itself; a label of two words wraps between them (F-0030, SG-TYPE-07). */}
          <span className="text-sm [overflow-wrap:normal]">{props.label}</span>
        </Link>
      </Button>
    </li>
  );
}

/** The tile of another module, drawn like the categories; it is ready when it has a count (issue 1156). */
const draw: DrawTile = (n, label, section) => (
  <CategoryTile id={section} label={label} category={{ status: "ready", count: n }} />
);

/** The tiles of the categories, then the tiles of other modules (issue 1156). */
export function Tiles(props: {
  treatmentFirst: boolean;
  treatments: CategoryCount;
  watering: CategoryCount;
  hints: CategoryCount;
  more?: readonly TodayTile[];
}) {
  return (
    <ul className={TILE_GRID} aria-label={t("tiles.label")}>
      {!props.treatmentFirst && (
        <CategoryTile
          id="treatments"
          label={plural.word("tiles.treatments", treatmentsCount(props.treatments))}
          category={props.treatments}
        />
      )}
      <CategoryTile id="watering" label={t("tiles.watering")} category={props.watering} />
      <CategoryTile id="hints" label={t("tiles.hints")} category={props.hints} />
      {props.more?.map((x) => (
        <Suspense key={x.id} fallback={null}>
          {x.tile(draw)}
        </Suspense>
      ))}
    </ul>
  );
}
