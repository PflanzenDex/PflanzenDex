/**
 * True when a refusal card carries the error mark of the shared banner, the octagon (SG-STATE-03, US-QS-32): a box of its
 * own draws a red line and no mark, so a keeper who cannot tell the colors apart would not see that it is an error.
 */
export const hasErrorMark = (alert: Element): boolean =>
  alert.querySelector("svg.lucide-octagon-alert") !== null;
