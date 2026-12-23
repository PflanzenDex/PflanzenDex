/*
 * A filled button in the top bar of a page (US-QS-15, SG-BTN-07, issue 3077) is painted 36 px high with 4 px of bar above
 * and below. Its box stays 44 px and is the hit area (DS-15), so its width, its neighbours and the bar do not change: the
 * fill stops at 4 px transparent borders, and the vertical radius grows by those 4 px so the painted corners stay round.
 * The focus ring lies inside the painted shape, because a ring outside the box is cut off at the top of the screen.
 * The `page-bar:` variant is defined in `styles/tokens.css`.
 */
const FILLED = ["default", "secondary", "tinted", "destructive"] as const;
// Top and bottom by name: the reduced class merge of `cn` reads `border-y-4` as a colour and would drop it.
const BAR_SHAPE =
  "page-bar:border-t-4 page-bar:border-b-4 page-bar:border-transparent page-bar:bg-clip-padding page-bar:py-0 " +
  "page-bar:focus-visible:[box-shadow:inset_0_0_0_2px_var(--ring),inset_0_0_0_4px_var(--background)]";

export const barShapeVariants = [
  // A pill of 36 px has a radius of 18 px.
  {
    variant: [...FILLED],
    size: "default" as const,
    className: [BAR_SHAPE, "page-bar:rounded-[18px/22px]"],
  },
  {
    variant: [...FILLED],
    size: ["sm" as const, "icon" as const],
    className: [
      BAR_SHAPE,
      "page-bar:rounded-[var(--radius-control)/calc(var(--radius-control)+4px)]",
    ],
  },
];
