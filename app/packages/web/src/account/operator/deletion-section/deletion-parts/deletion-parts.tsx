import { EmptySection } from "@/shared/patterns/elements/empty-state/empty-section/empty-section";
import { ScrollEntries } from "@/shared/patterns/responsive/entry-list/paging/scroll-entries/scroll-entries";
import { Button } from "@/shared/ui/button";
import { NetworkSlot } from "@/shared/ui/button.network-gate";
import { texts } from "@/shared/lib/text-rules/texts";
import { metaParts } from "@/shared/lists/grouped-list/row-parts/row-parts.meta";
import type { DeletionEntry } from "../../../api/access-api";
import { BUSY_LOOK } from "@/shared/lib/utils";
import table from "../deletion-section.de.json";
import { Stack } from "@/shared/patterns/layout/stack/stack";

const t = texts(table);

/** Identity removals per page of the list in its layer (starting value, assumption; as the invitations list). */
export const DELETIONS_PAGE_SIZE = 5;

const UTC_FORMAT = new Intl.DateTimeFormat("de-DE", {
  timeZone: "UTC",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

/** A UTC instant, with its zone named: the operator reads every deadline in UTC (US-ACC-04). */
export const utcText = (iso: string): string => `${UTC_FORMAT.format(new Date(iso))} UTC`;

/** One open item: what it is, its request date and deadline, and for an identity removal when it was completed. */
export function DeletionLine({ entry }: { entry: DeletionEntry }) {
  const first = entry.completedAt
    ? t("item.completed", { date: utcText(entry.completedAt) })
    : t("item.requested", { date: utcText(entry.requestedAt) });
  const dates = `${first} · ${t("item.deadline", { date: utcText(entry.deadline) })}`;
  return (
    <>
      <strong className="block">
        {entry.kind === "request" ? t("item.request") : t("item.identity")}
      </strong>
      {/* Each date breaks between the parts and not inside one (`metaParts`, SG-TYPE-05, issue 2675). */}
      <span className="block text-sm text-muted-foreground [overflow-wrap:anywhere]">
        {metaParts(dates)}
      </span>
    </>
  );
}

/** An open identity removal with its subject: the operator removes the user there, then marks it here. */
function IdentityRow(props: {
  entry: DeletionEntry;
  running: boolean;
  onMark: (id: string) => void;
}) {
  const { entry, running, onMark } = props;
  const id = entry.entryId ?? "";
  return (
    <div className="rounded-lg border border-border p-3">
      <Stack dense>
        <DeletionLine entry={entry} />
        <span className="text-sm [overflow-wrap:anywhere]">
          {t("identity.subject", { subject: entry.subject ?? "" })}
        </span>
        <Button
          type="button"
          size="touch"
          needsNetwork
          aria-label={t("identity.markFor", { subject: entry.subject ?? "" })}
          aria-disabled={running || undefined}
          aria-busy={running || undefined}
          className={BUSY_LOOK}
          onClick={() => {
            if (!running) onMark(id);
          }}
        >
          {t("identity.mark")}
        </Button>
      </Stack>
    </div>
  );
}

/** The identity removals, loaded in parts of whole entries as the layer scrolls (SG-LIST-01); the address holds no position. */
export function IdentityList(props: {
  entries: readonly DeletionEntry[];
  running: boolean;
  onMark: (id: string) => void;
}) {
  if (props.entries.length === 0) return <EmptySection text={t("identity.none.line")} />;
  return (
    <Stack dense>
      <p className="text-sm text-muted-foreground">{t("identity.description")}</p>
      {/* One reason line for every open removal (US-QS-30). */}
      <NetworkSlot>
        <ScrollEntries
          items={props.entries}
          pageSize={DELETIONS_PAGE_SIZE}
          label={t("pager.label")}
          getKey={(e) => e.entryId ?? e.requestedAt}
          renderItem={(e) => (
            <IdentityRow entry={e} running={props.running} onMark={props.onMark} />
          )}
        />
      </NetworkSlot>
    </Stack>
  );
}
