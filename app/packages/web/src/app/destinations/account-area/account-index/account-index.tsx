import { useState } from "react";
import { useFeature } from "@/shared/data";
import { texts } from "@/shared/lib/text-rules/texts";
import { BUSY_LOOK, cn } from "@/shared/lib/utils";
import { Banner } from "@/shared/patterns/states/banner/banner";
import { Button } from "@/shared/ui/button";
import { RetryFailedLoad } from "@/shared/patterns/states/request-state/failed-value/failed-value";
import { ResponsiveModal } from "@/shared/patterns/responsive/responsive-modal/responsive-modal";
import {
  accountAddress,
  type AccountSection,
} from "@/shared/patterns/navigation/navigation/navigation";
import type { Account } from "@/account";
import { rowId } from "../account-model/account-model";
import { LIST, ROW } from "./account-index.row";
import { rowsOf, useAccountValues } from "./account-values";
import { InstallRow } from "./install-row/install-row";
import { Row } from "./row/row";
import { RoleRows } from "./role-rows/role-rows";
import { EverywhereError } from "./everywhere-error/everywhere-error";
import table from "./account-index.de.json";

const t = texts(table);

type Token = () => Promise<string | undefined>;

/** The confirmation of signing out (US-QS-17): a sheet on a phone, a dialog on a large screen. */
function SignOutRow(props: {
  onSignOut: () => void;
  onEverywhereSignOut: () => void;
  /** The error of the last try (US-ACC-01): the dialog stays open, so the person can press again. */
  error?: string;
  /** The error of a failed "Auf allen Geräten abmelden": its retry repeats that sign-out (US-QS-32). */
  everywhereError?: string;
  /** "Auf allen Geräten abmelden" runs: the control is busy and a press does nothing (US-ACC-01). */
  busy?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      {/* A row that acts in place opens a confirmation, no view, so it has no chevron (US-QS-32, F-0098, SG-TOUCH-02). */}
      <Button
        type="button"
        variant="ghost"
        className={cn(ROW, "h-auto justify-start font-normal")}
        onClick={() => setOpen(true)}
      >
        {t("signOut.open")}
      </Button>
      <ResponsiveModal
        title={t("signOut.title")}
        closeLabel={t("signOut.close")}
        open={open}
        onOpenChange={setOpen}
      >
        <div className="flex flex-col gap-3">
          {props.error && <Banner variant="error">{props.error}</Banner>}
          {props.everywhereError && (
            <EverywhereError
              text={props.everywhereError}
              busy={props.busy}
              onRetry={props.onEverywhereSignOut}
            />
          )}
          <Button type="button" size="touch" onClick={props.onSignOut}>
            {t("signOut.confirm")}
          </Button>
          <Button
            type="button"
            variant="tinted"
            size="touch"
            aria-disabled={props.busy || undefined}
            aria-busy={props.busy || undefined}
            className={BUSY_LOOK}
            onClick={() => {
              if (!props.busy) props.onEverywhereSignOut();
            }}
          >
            {t("signOut.everywhere")}
          </Button>
          <Button type="button" variant="ghost" size="touch" onClick={() => setOpen(false)}>
            {t("signOut.cancel")}
          </Button>
        </div>
      </ResponsiveModal>
    </>
  );
}

/** The last list item: "Abmelden …" with its confirmation dialog (US-QS-17, US-ACC-01). */
function SignOutItem(props: React.ComponentProps<typeof SignOutRow>) {
  return (
    <li>
      <SignOutRow {...props} />
    </li>
  );
}

/** The row of the profile at the top of the index (US-QS-17): the initial of the name, the name and the e-mail. */
function ProfileRow(props: { account: Account; current: boolean }) {
  const name = props.account.displayName || props.account.email;
  return (
    <Row to={accountAddress("profile")} id={rowId("profile")} current={props.current}>
      <span
        aria-hidden="true"
        className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-accent text-base font-semibold text-accent-foreground"
      >
        {name.slice(0, 1).toUpperCase()}
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="font-semibold [overflow-wrap:anywhere]">{name}</span>
        <span className="text-sm text-muted-foreground [overflow-wrap:anywhere]">
          {props.account.email}
        </span>
      </span>
    </Row>
  );
}

type IndexProps = {
  api: string;
  token: Token;
  account: Account;
  /** The section that is open beside the index on a wide screen. */
  current: AccountSection | undefined;
  hasOverview: boolean;
  onSignOut: () => void;
  onEverywhereSignOut: () => void;
  /** The error of a failed sign-out (US-ACC-01), shown in its dialog. */
  error?: string;
  everywhereError?: string;
  /** "Auf allen Geräten abmelden" runs (US-ACC-01): busy until its answer. */
  everywhereBusy?: boolean;
};

/**
 * The index of "Konto" (US-QS-17): the profile row, one row per section with its name and current value, for an account
 * with a role the group "Verwaltung" with its rows "Prüfliste" and "Betreiber" (SG-NAV-01), and "Abmelden …". Each row opens
 * its section or page as a view of its own. The current section is marked by `aria-current`, a
 * bar and bold text, not by colour alone. Sections that are off (calm mode, the keeper's switch of the achievements,
 * function "ai", no overview) have no row.
 */
export function AccountIndex(props: IndexProps) {
  const ai = useFeature("ai");
  const values = useAccountValues(props.api, props.token);
  const rows = rowsOf(values, ai, props.hasOverview);
  return (
    <nav aria-label={t("nav")}>
      <ul className={LIST}>
        <li>
          <ProfileRow account={props.account} current={props.current === "profile"} />
        </li>
        {rows.map((s) => {
          const value = values[s.key];
          const retry = values.retries[s.key];
          return (
            <li key={s.key}>
              <Row to={accountAddress(s.key)} id={rowId(s.key)} current={props.current === s.key}>
                <span className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-3">
                  <span>{s.title}</span>
                  {typeof value === "string" && (
                    <span className="text-sm font-normal text-muted-foreground">{value}</span>
                  )}
                </span>
              </Row>
              {/* A failed section offers its retry beside its row; the link itself holds no control (US-QS-32). */}
              {retry ? (
                <div className="px-3 pb-2">
                  <RetryFailedLoad name={s.title} onRetry={retry} />
                </div>
              ) : null}
            </li>
          );
        })}
        <RoleRows account={props.account} />
        <InstallRow />
        <SignOutItem
          onSignOut={props.onSignOut}
          onEverywhereSignOut={props.onEverywhereSignOut}
          {...(props.error ? { error: props.error } : {})}
          {...(props.everywhereError ? { everywhereError: props.everywhereError } : {})}
          busy={props.everywhereBusy ?? false}
        />
      </ul>
    </nav>
  );
}
