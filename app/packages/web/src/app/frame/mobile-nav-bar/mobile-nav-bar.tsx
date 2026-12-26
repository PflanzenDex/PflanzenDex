import { Ban, Clock, Lock } from "lucide-react";
import { cn } from "@/shared/lib/utils";
import { texts } from "@/shared/lib/text-rules/texts";
import {
  barSlot,
  barWords,
  barWordsStyle,
  bottomBar,
  stackedItem,
  stackedLabel,
  stackedPill,
  type NavItem,
} from "../../../shared/patterns/navigation/nav-item";
import { OFF_NOTE } from "../../../shared/patterns/navigation/navigation/nav-list/nav-list";
import { ReselectLink } from "../../../shared/patterns/navigation/navigation/reselect-link/reselect-link";
import table from "./mobile-nav-bar.de.json";

const t = texts(table);

/**
 * The label of a slot. With a text mark the accessible name reads "Freunde, Noch gesperrt" with no blank before the comma
 * (F-0055): an absolutely placed element (sr-only) counts as a block for the accessible name and gets a blank before it, so
 * the words for assistive technology are one element that holds the label and the mark, and the visible label is hidden
 * from them.
 */
function BarWords({ label, note }: { label: string; note: string | undefined }) {
  if (!note) return <span className={barWords}>{label}</span>;
  return (
    <>
      <span aria-hidden="true" className={barWords}>
        {label}
      </span>
      <span className="sr-only">
        {label}, {note}
      </span>
    </>
  );
}

/** The glyph and the name of the mark by its note: "Bald" is a clock, "Aus" a crossed circle, any other note a lock. */
const MARKS = {
  soon: { Icon: Clock, note: t("soon") },
  off: { Icon: Ban, note: OFF_NOTE },
  locked: { Icon: Lock, note: undefined },
} as const;

/**
 * The mark of a destination that is not open yet or switched off, in the bar (US-ONB-05, SG-NAV-06, issue 1830, F-0055): a lock
 * ("Noch gesperrt"), a clock ("Bald") or a crossed circle ("Aus") in the upper right corner of the icon. It is 12 px
 * with an 8 px glyph, set in px, so it stays the icon's size at a larger text size and inside its slot. It sits in the pill
 * (which is `relative`), so the pill stays the link's first child. Plain, no colour alarm and no motion (FR-ONB-08); the words
 * are for assistive technology (`BarWords`).
 */
function LockMark({ note }: { note: string | undefined }) {
  if (!note) return null;
  const kind = note === MARKS.soon.note ? "soon" : note === MARKS.off.note ? "off" : "locked";
  const { Icon } = MARKS[kind];
  return (
    <span
      aria-hidden="true"
      data-lock-mark={kind}
      className="absolute left-1/2 top-[-4px] ml-[6px] flex size-[12px] items-center justify-center rounded-full border border-border bg-card text-muted-foreground"
    >
      <Icon className="size-[8px]" strokeWidth={2.5} />
    </span>
  );
}

/**
 * The tab bar, fixed at the bottom below `lg` (US-QS-07, US-QS-32, DS-25, DS-22, SG-NAV-01). Takes plain items, never modules (DS-44):
 * the five tabs "Heute", "Sammlung", "Entdecken", "Freunde" and "Konto", in this order, at every width and text size. None moves,
 * hides or goes into an overflow tab; the labels wrap and shrink instead, all five to one size, set by the longest word of the bar
 * (`barWords`, SG-NAV-07, issue 2806). The selected one has the
 * accent pill with its boundary, a semibold label and `aria-current`, so colour is never the only signal (DS-19, SG-COLOR-05);
 * the others have a regular label. A tap on the selected tab goes to its start page, and a second tap scrolls to the top
 * (SG-NAV-03). Greenhouse look: ADR 0011 decision 6. It follows the content in the flow, after `main`, so it stays reachable at
 * the end of the page (US-QS-14); from 30 rem of window height (the `tall-window` variant) it is fixed to the window bottom.
 */
export function MobileNavBar({ items }: { items: NavItem[] }) {
  return (
    <nav
      aria-label={t("label")}
      data-bottom-bar
      className={bottomBar}
      style={barWordsStyle(items.map((item) => item.label))}
    >
      {items.map((item) => (
        <ReselectLink
          key={item.href}
          item={item}
          className={({ isActive }) => cn(stackedItem, barSlot, "flex-1", stackedLabel(isActive))}
        >
          {({ isActive }) => (
            <>
              <span className={stackedPill(isActive)}>
                {item.icon}
                <LockMark note={item.note} />
              </span>
              <BarWords label={item.label} note={item.note} />
            </>
          )}
        </ReselectLink>
      ))}
    </nav>
  );
}
