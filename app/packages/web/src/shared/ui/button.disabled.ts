/*
 * The look of a button that takes no press (SG-BTN-05, issue 3466): `disabled`, or `aria-disabled` (blocked, pending,
 * offline). It is drawn with neutral tokens, never with opacity: a faded variant colour falls below SG-COLOR-06, and opacity
 * would fade the focus ring too. An `aria-disabled` button still gets the pointer, so its hover is set as well.
 */
const FILLED = ["default", "secondary", "tinted", "destructive"] as const;
const BARE = ["plain", "destructive-plain", "ghost", "link"] as const;

// Forced colors drop the tokens; GrayText is the system colour of a control that takes no press (WCAG 1.4.1).
const FORCED =
  "forced-colors:disabled:text-[color:GrayText] forced-colors:disabled:border-[color:GrayText] " +
  "forced-colors:aria-disabled:text-[color:GrayText] forced-colors:aria-disabled:border-[color:GrayText]";

// A filled or tinted button keeps a shape: the neutral fill with the neutral text.
const OFF_FILLED =
  "disabled:bg-muted disabled:text-muted-foreground " +
  "aria-disabled:bg-muted aria-disabled:text-muted-foreground " +
  "aria-disabled:hover:bg-muted aria-disabled:hover:text-muted-foreground";

// A button without a fill gets the neutral text only; hover brings no fill.
const OFF_BARE =
  "disabled:text-muted-foreground aria-disabled:text-muted-foreground " +
  "aria-disabled:hover:text-muted-foreground aria-disabled:hover:bg-transparent";

export const disabledVariants = [
  { variant: [...FILLED], className: `${OFF_FILLED} ${FORCED}` },
  { variant: [...BARE], className: `${OFF_BARE} ${FORCED}` },
  // Only `link` underlines on hover, so only it takes the underline back: other buttons carry no underline class at all.
  { variant: "link" as const, className: "aria-disabled:hover:no-underline" },
];
