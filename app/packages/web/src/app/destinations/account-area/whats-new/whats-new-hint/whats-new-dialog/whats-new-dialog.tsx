import { Link } from "react-router";
import { texts } from "@/shared/lib/text-rules/texts";
import { accountAddress } from "@/shared/patterns/navigation/navigation/navigation";
import { returnFocus } from "@/shared/platform/routing/route-focus/view-start";
import { Dialog, DialogContent } from "@/shared/ui/dialog";
import type { NewsEntry } from "../../news-lines.mjs";
import table from "../../whats-new.de.json";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { dialogLines } from "./dialog-lines";

const t = texts(table);

/**
 * The dialog the banner of "Heute" opens (US-QS-27): at most three features of the unseen lines, the marked ones first
 * (`dialogLines`), without version headings and without fixes, and the link "Alle Neuerungen" to the full page. A line with a
 * title shows it above its sentence (issue 2015). A batch without a feature says so in one sentence. Closing it returns the
 * focus to the opener when that is still on the page, else to the start of the view (`returnFocus`). Its own lazy part: the
 * dialog code loads on the first open (DS-08).
 */
export function WhatsNewDialog(props: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  lines: readonly NewsEntry[];
  version: string;
  opener: { readonly current: HTMLElement | null };
}) {
  const shown = dialogLines(props.lines);
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent
        title={t("section.title")}
        description={t("version", { version: props.version })}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          returnFocus(props.opener.current);
        }}
      >
        {shown.length === 0 ? (
          <p className="m-0 text-sm">{t("dialog.empty")}</p>
        ) : (
          <Stack as="ul">
            {shown.map((entry, index) => (
              <li key={index} className="min-w-0">
                {entry.title !== undefined && (
                  <span className="block break-words text-sm font-semibold">{entry.title}</span>
                )}
                <p className="m-0 break-words text-sm">{entry.line}</p>
              </li>
            ))}
          </Stack>
        )}
        <Link
          to={accountAddress("news")}
          className="inline-flex min-h-[44px] items-center self-start rounded-control px-1 text-sm underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {t("dialog.all")}
        </Link>
      </DialogContent>
    </Dialog>
  );
}
