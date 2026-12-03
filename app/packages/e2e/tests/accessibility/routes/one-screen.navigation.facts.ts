import type {
  DialogFacts,
  Moves,
  PageFacts,
  Slot,
} from "../../../support/display/navigation/facts/facts.types";
import type { Subject } from "../../../support/display/navigation/judge.types";

// The facts and the subject that the self-tests of the navigation check build (US-QS-32, issue 2748): a page, its moves, a dialog.

export const slot = (name: string, current = false, tag: Slot["tag"] = "A"): Slot => ({
  name,
  tag,
  current,
});
/** The bottom bar of a keeper with five destinations, `selected` marked. */
export const bar = (selected: string | null): Slot[] =>
  ["Heute", "Sammlung", "Entdecken", "Freunde", "Konto"].map((n) => slot(n, n === selected));
export const page = (over: Partial<PageFacts> = {}): PageFacts => ({
  address: "/friends/exchange",
  slots: bar("Freunde"),
  heading: "Tauschbörse",
  back: { label: "Zurück zu Freunde", href: "/friends" },
  dialogs: [],
  notice: false,
  text: "Hier tauschst du Pflanzen mit deinen Freunden.",
  controls: 3,
  ...over,
});
export const moves = (over: Partial<Moves> = {}): Moves => ({
  chevron: "/friends",
  back: "/friends",
  reload: "/friends",
  label: "Zurück zu Freunde",
  parentTitle: "Freunde",
  escape: null,
  ...over,
});
export const dialog = (over: Partial<DialogFacts> = {}): DialogFacts => ({
  role: "dialog",
  title: "Neues Gerät",
  buttons: ["Abbrechen", "Gerät sichern"],
  back: [],
  bar: ["Abbrechen", "Gerät sichern"],
  body: 80,
  ...over,
});
export const subject = (over: Partial<Subject> = {}): Subject => ({
  id: "s",
  tab: "friends",
  parent: "/friends",
  ...over,
});
export const rulesOf = (found: { rule: string }[]): string[] => found.map((f) => f.rule);
