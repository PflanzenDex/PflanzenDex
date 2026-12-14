import { Banner } from "@/shared/patterns/states/banner/banner";
import type { Account } from "../../api/account-api";

const NOTICE = "rounded-lg border border-warning-border bg-warning p-3 text-warning-foreground";

/** What needs attention before anything else: the unconfirmed e-mail address and the error of the last sign-in step. */
function Notices(props: { account: Account; error?: string }) {
  return (
    <>
      {!props.account.emailConfirmed && (
        <p role="alert" className={NOTICE}>
          E-Mail-Adresse bestätigen: Wir haben dir einen Link geschickt. Teilen mit Freunden ist
          erst danach möglich.
        </p>
      )}
      {props.error && <Banner variant="error">{props.error}</Banner>}
    </>
  );
}

/**
 * The profile card of "Konto" (US-QS-14): avatar tile, name and e-mail. It has no heading of its own: the destination
 * names it "Profil" and carries the one h1. It offers no sign-out: the one way out is "Abmelden …" in the index of
 * "Konto", which always asks first (issue 1098).
 */
export function AccountView(props: { account: Account; error?: string }) {
  const { account } = props;
  const name = account.displayName || account.email;
  return (
    <div className="flex w-full min-w-0 max-w-xl flex-col gap-4 rounded-card bg-card p-5 shadow-elevation-1">
      <div className="flex min-w-0 items-center gap-4">
        <span
          aria-hidden="true"
          className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-accent text-xl font-semibold text-accent-foreground"
        >
          {name.slice(0, 1).toUpperCase()}
        </span>
        <dl className="m-0 min-w-0">
          <dt className="sr-only">Name</dt>
          <dd className="m-0 text-base font-semibold [overflow-wrap:anywhere]">
            Hallo{account.displayName ? `, ${account.displayName}` : ""}
          </dd>
          <dt className="sr-only">E-Mail</dt>
          <dd className="m-0 text-sm text-muted-foreground [overflow-wrap:anywhere]">
            {account.email}
          </dd>
        </dl>
      </div>
      <Notices account={account} {...(props.error ? { error: props.error } : {})} />
    </div>
  );
}
