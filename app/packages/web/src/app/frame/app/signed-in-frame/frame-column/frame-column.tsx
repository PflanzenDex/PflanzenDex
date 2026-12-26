import { Suspense, type ReactNode } from "react";
import type { useSession } from "@/account";
import { DeletionNotice } from "@/privacy";
import { ChunkErrorBoundary } from "@/shared/platform/routing/route-boundary/route-boundary";
import { lazyPage } from "@/shared/platform/routing/lazy-page/lazy-page";
import { Stack } from "@/shared/patterns/layout/stack/stack";

type Token = ReturnType<typeof useSession>["token"];

/** Another account signed in in another tab (US-QS-07): its own chunk, mounted once for the signed-in shell; it draws nothing while the account is the tab's own. */
const OtherTabNotice = lazyPage(() =>
  import("../other-tab-notice/other-tab-notice").then((m) => ({ default: m.OtherTabNotice })),
);

/** The notice of another tab's account, in its boundary: a failed chunk shows nothing, the refused write still says why (P-10). */
const OtherTabSlot = () => (
  <ChunkErrorBoundary resetKey="other-tab-notice" errorView={() => null}>
    <Suspense fallback={null}>
      <OtherTabNotice />
    </Suspense>
  </ChunkErrorBoundary>
);

/** The entries that wait on this device (US-QS-30): its own chunk, mounted once for the signed-in shell, so what waits from before is sent after a start; it draws nothing while no entry was refused. */
const Outbox = lazyPage(() =>
  import("../outbox-slot/outbox-slot").then((m) => ({ default: m.OutboxSlot })),
);

const OutboxBoundary = ({ token }: { token: Token }) => (
  <ChunkErrorBoundary resetKey="outbox" errorView={() => null}>
    <Suspense fallback={null}>
      <Outbox token={token} />
    </Suspense>
  </ChunkErrorBoundary>
);

/** The notice of a requested account deletion (US-ACC-04, issue 2056), in its own chunk: it draws nothing while no deletion is requested. A failed chunk shows nothing, "Daten und Datenschutz" still names the state (P-10). */
const DeletionSlot = (props: { api: string; token: Token }) => (
  <ChunkErrorBoundary resetKey="deletion-notice" errorView={() => null}>
    <Suspense fallback={null}>
      <DeletionNotice api={props.api} token={props.token} />
    </Suspense>
  </ChunkErrorBoundary>
);

/**
 * The column under the shell: the notices, then the page. The width cap of the page is lifted for a destination with layers:
 * its frame takes the main column and caps only its content, so a pushed page fits beside it in the pane (US-QS-15, issue 1027).
 * The notices keep the cap. Their wrapper is `contents`, so each notice is one item of the stack: the stack puts them apart,
 * and without a notice the page starts at the top.
 */
export function FrameColumn(props: {
  api: string;
  token: Token;
  /** The hint a navigation carries to the page, read once. */
  hint: string | undefined;
  /** The notes of the wish path (US-WUN-05); nothing while no wish is on its way and no outcome stands. */
  notes: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="mx-auto w-full max-w-180 has-[[data-layer-host]]:max-w-none">
      <Stack>
        <div className="contents *:mx-auto *:w-full *:max-w-180">
          {/* Another account signed in in another tab: this tab's writes are refused, the notice says so (US-QS-07). */}
          <OtherTabSlot />
          <OutboxBoundary token={props.token} />
          <DeletionSlot api={props.api} token={props.token} />
          {props.hint && (
            <p role="alert" className="rounded-lg border border-border p-3">
              {props.hint}
            </p>
          )}
          {props.notes}
        </div>
        <div>{props.children}</div>
      </Stack>
    </div>
  );
}
