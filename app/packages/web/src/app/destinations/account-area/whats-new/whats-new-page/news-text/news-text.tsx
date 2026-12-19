import { useState } from "react";
import { texts } from "@/shared/lib/text-rules/texts";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import table from "../../whats-new.de.json";

const t = texts(table);

/**
 * A line longer than this shows its start in three lines and the button "Mehr anzeigen" for the rest (P-10). A clamp is one more
 * stop of the keyboard, and the changelog holds hundreds of lines (the walk of the accessibility gate ends before the navigation
 * behind so many stops). Starting value, assumption: 400 characters, so about one line in ten is clamped.
 */
const LONG = 400;

/**
 * The text of one line of the changelog; a long one is clamped to three lines until the keeper asks for all of it. While clamped,
 * the text carries `data-clamped`, so the display check reads the clamp as deliberate (US-QS-12, see layoutProblems). It is the
 * content of a row or a list item, so it stands in the host's own element (US-DEV-06, US-QS-27).
 */
export function NewsText({ line }: { line: string }) {
  const [open, setOpen] = useState(false);
  const long = line.length > LONG;
  const clamped = long && !open;
  return (
    <>
      <span
        {...(clamped ? { "data-clamped": "" } : {})}
        className={cn("block min-w-0 break-words", clamped && "line-clamp-3")}
      >
        {line}
      </span>
      {long && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="mt-1"
        >
          {open ? t("line.less") : t("line.more")}
        </Button>
      )}
    </>
  );
}
