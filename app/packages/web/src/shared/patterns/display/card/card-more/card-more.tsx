import {
  createContext,
  useContext,
  useId,
  useRef,
  useState,
  type MouseEventHandler,
  type ReactNode,
  type Ref,
} from "react";
import { texts } from "@/shared/lib/text-rules/texts";
import { ResponsiveModal } from "@/shared/patterns/responsive/responsive-modal/responsive-modal";
import { Button } from "@/shared/ui/button";
import table from "./card-more.de.json";

const t = texts(table);

/**
 * The "Mehr" button of a card: it reads "Mehr" and is named "Mehr: {name}" for assistive technology, so the visible word starts
 * the name (WCAG 2.5.3) and a row of cards has one button per card that says which card it opens; 44 px (SG-TOUCH-01). `CardMore`
 * uses it as the opener of its sheet; a card inside a sheet uses it alone and puts its details into that sheet (SG-SHEET-03).
 */
export function MoreButton(props: {
  name: string;
  ref?: Ref<HTMLButtonElement>;
  onClick?: MouseEventHandler<HTMLButtonElement>;
}) {
  const { name, ...rest } = props;
  return (
    <Button
      type="button"
      variant="plain"
      size="sm"
      aria-label={t("openNamed", { name })}
      className="shrink-0"
      {...rest}
    >
      {t("open")}
    </Button>
  );
}

/**
 * The details of a card behind its "Mehr" button (US-QS-15, US-QS-32): a sheet half high at least below
 * 768 px, a dialog from 768 px (`ResponsiveModal`, so the heights, the handle, its value texts "Vollbild" / "Teilhöhe", the
 * close control and the focus return are the sheet's own, SG-SHEET-02). The sheet is titled with the name of the card. The
 * button reads "Mehr" and is named "Mehr: {name}" for assistive technology, so the visible word starts the name (WCAG 2.5.3)
 * and a row of cards has one button per card that says which card it opens. The details are built only while the sheet is
 * open or still sliding out: a row of many cards stays light. The sheet is not a layer of the address (`?sheet=`), because
 * the details of a card are no place of the app. A card inside a sheet does not use it: a sheet never opens a second sheet
 * (SG-SHEET-03), so such a card shows `MoreButton` and puts its details into the open sheet.
 */
export function CardMore(props: { name: string; children: ReactNode }) {
  const [built, setBuilt] = useState(false);
  // A tap does not focus a button in every browser (Safari): the focus returns to this button, not to what had it at open.
  const opener = useRef<HTMLButtonElement>(null);
  return (
    <ResponsiveModal
      title={props.name}
      returnFocusTo={opener}
      halfHeight
      onOpenChange={(open) => {
        if (open) setBuilt(true);
      }}
      onExited={() => setBuilt(false)}
      trigger={<MoreButton ref={opener} name={props.name} />}
    >
      {built ? props.children : null}
    </ResponsiveModal>
  );
}

/**
 * The level of the headings of the sections: 3 under the title of a sheet and under the level-2 title of a page in the pane, 2
 * under the h1 of a page of its own (SG-HEAD-03). The page of a card sets it (`CardPage`); a sheet keeps the default.
 */
export const CardSectionLevel = createContext<2 | 3>(3);

/** One section of the details: a region named by its heading, a level below the title of the sheet or the page (SG-HEAD-03). */
export function CardSection(props: { title: string; children: ReactNode }) {
  const id = useId();
  const Heading = useContext(CardSectionLevel) === 2 ? "h2" : "h3";
  return (
    <section aria-labelledby={id} className="grid min-w-0 gap-1 break-words">
      <Heading id={id} className="m-0 text-base font-semibold">
        {props.title}
      </Heading>
      {props.children}
    </section>
  );
}
