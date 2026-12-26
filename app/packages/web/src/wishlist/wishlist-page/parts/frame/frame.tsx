import type { ReactNode } from "react";
import { cn } from "@/shared/lib/utils";
import { texts } from "@/shared/lib/text-rules/texts";
import { PageHeader, type PageActions } from "@/shared/patterns/navigation/page-header/page-header";
import table from "../../../wishlist.de.json";
import type { Host } from "../host/host";
import { Stack } from "@/shared/patterns/layout/stack/stack";

const t = texts(table);

/**
 * The frame of the wishlist: a card with its own heading and bar on a page of its own (no host), or, below the title of a
 * destination (`host`) and on every page of its own (`page`), the free height of the destination, page by page (issue 1154).
 * A page of its own has its own heading, so the frame names none.
 */
export function Frame(props: {
  host: Host | undefined;
  page: boolean;
  actions: PageActions | undefined;
  children: ReactNode;
}) {
  const { host, page } = props;
  const fills = Boolean(host) || page;
  return (
    <div
      className={
        fills
          ? "flex min-h-0 min-w-0 flex-1 flex-col"
          : "rounded-2xl border border-border bg-card px-4 py-6 text-card-foreground md:p-7"
      }
    >
      <section
        {...(page ? {} : { "aria-labelledby": "wishlist-title" })}
        className={cn("flex min-w-0 flex-col", fills && "min-h-0 flex-1")}
      >
        <Stack fill={fills}>
          {page ? null : host ? (
            <h2 id="wishlist-title" className="sr-only">
              {t("page.title")}
            </h2>
          ) : (
            <PageHeader
              headingId="wishlist-title"
              title={t("page.title")}
              {...(props.actions ? { actions: props.actions } : {})}
            />
          )}
          {props.children}
        </Stack>
      </section>
    </div>
  );
}
