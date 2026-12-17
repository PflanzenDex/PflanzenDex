import { useEffect, useRef, type ReactNode } from "react";
import { texts } from "@/shared/lib/text-rules/texts";
import { useOnline } from "@/shared/platform/browser/network";
import { PageHeader } from "@/shared/patterns/navigation/page-header/page-header";
import type { PageBack } from "@/shared/patterns/navigation/page-header/header-row/header-row";
import { PlantLoader } from "@/shared/patterns/states/plant-loader/plant-loader";
import { DelayedSkeleton, SKELETON_DELAY_MS, useHeldLoader } from "@/shared/ui/skeleton.delayed";
import { EmptyState } from "../../elements/empty-state/empty-state";
import table from "./request-state.de.json";

const ui = texts(table);
/** The title of a failure while the device is offline: the view is not loaded yet, and the server did not fail (US-QS-32). */
const offlineTitle = ui("offline");
const offlineHint = ui("offlineHint");

export type RequestStatus = "pending" | "error" | "empty" | "ready";
/** The status of a request that came back with nothing: the empty state, not a failure. */
const REQUEST_EMPTY: RequestStatus = "empty";

export type RequestStateProps = {
  status: RequestStatus;
  /** The text of the failure (the German text of the error code), shown with "Erneut versuchen". */
  errorText?: string;
  onRetry: () => void;
  /** Mirrors the view while it loads (DS-52); it carries the one loading status. Never held (DS-57, D5). */
  skeleton?: ReactNode;
  /**
   * The skeleton shows in the first render, without the delay of DS-57 (US-QS-32, SG-STATE-02, issue 1932). Set it for a view
   * the keeper opened on purpose, a sheet or a pushed page: the keeper waits for exactly that view, and a title without rows
   * would move when the rows arrive. Parts of a page that load behind it keep the delay.
   */
  skeletonAtOnce?: boolean;
  /**
   * A shapeless loader instead of a skeleton: a centred status text without a shape (US-QS-14, D5, issue 1772). It is held
   * once it has shown. Without it and without `skeleton` a `PlantLoader` shows.
   */
  loader?: ReactNode;
  /** Shown for `empty`: an `EmptyState` with a next action (P-09). */
  empty?: ReactNode;
  /** Page level only: the main heading shown above the error, because a failed page has no content that carries it (US-QS-09). */
  heading?: string;
  /** With `heading`: the chevron back of a pushed page, so a failed page keeps its way back (SG-HEAD-04, US-QS-32). */
  back?: PageBack;
  /**
   * Called once the request has an outcome: it is no longer `pending` (ready, empty or failed). A host that reserves room
   * for what the request will bring, as the count line of a destination, gives the room back when there is no count to show
   * (SG-STATE-02, US-QS-32, issue 1910). It is not called while the request is on its way.
   */
  onSettled?: () => void;
  /**
   * The caller owns the offline failure (US-QS-32, issue 1884): it shows a failed write with its own text and already loads
   * again when the device is back online. Then the error keeps `errorText` while offline, and coming back online does not
   * call `onRetry`, so nothing runs twice. Without it an error while offline says the view is not loaded yet, and coming
   * back online while the error shows calls `onRetry` once. Only the callers that retry on their own set it.
   */
  ownOffline?: boolean;
  children?: ReactNode;
};

/**
 * The online state, and the one retry of a failure when the device comes back online (issue 1884). Only the moment of
 * coming back counts, so a failure that arrives online waits for the press. `ownOffline` leaves the retry to the caller.
 */
function useRetryOnReconnect(status: RequestStatus, onRetry: () => void, ownOffline?: boolean) {
  const online = useOnline();
  const wasOnline = useRef(online);
  useEffect(() => {
    const reconnected = online && !wasOnline.current;
    wasOnline.current = online;
    if (reconnected && status === "error" && !ownOffline) onRetry();
  }, [online, status, ownOffline, onRetry]);
  return online;
}

/** Tells the host once the request has an outcome, whatever it is (US-QS-32, SG-STATE-02, issue 1910). */
function useSettled(outcome: boolean, onSettled?: () => void) {
  useEffect(() => {
    if (outcome) onSettled?.();
  }, [outcome, onSettled]);
}

/** The error state: the text of the failure, or the offline text while the device has no connection, with the retry (P-10). */
function FailureState(props: { offline: boolean; text: string; onRetry: () => void }) {
  return (
    <EmptyState
      variant="error"
      title={props.offline ? offlineTitle : props.text}
      {...(props.offline ? { description: offlineHint } : {})}
      action={{ label: "Erneut versuchen", onClick: props.onRetry }}
    />
  );
}

/**
 * The one pattern for the four states of a request (DS-09, DS-26): pending shows the skeleton (or the loader) after the
 * delay of DS-57 (issue 1726), so a request that ends sooner shows no skeleton and no status; a shaped skeleton goes as
 * soon as the content is there, a shapeless loader stays at least `STATUS_HOLD_MS` once it has shown (US-QS-14, D5, issue
 * 1772); error the text with "Erneut versuchen" (P-10), empty the empty state with its next action (P-09), ready the
 * content, with a note when it is the cached copy. Takes data and callbacks only (DS-44).
 *
 * Offline (US-QS-32, issue 1884): a failure while the device has no connection says that the view is not loaded yet and
 * loads again by itself. The device coming back online while the failure shows calls `onRetry` once; only that moment
 * counts, so a failure that arrives online waits for the press. `ownOffline` leaves both to the caller.
 */
export function RequestState(props: RequestStateProps) {
  const {
    status,
    errorText,
    onRetry,
    skeleton,
    skeletonAtOnce,
    loader,
    empty,
    heading,
    back,
    onSettled,
    ownOffline,
    children,
  } = props;
  const shaped = skeleton !== undefined && skeleton !== null;
  const held = useHeldLoader(status === "pending" && !shaped);
  const online = useRetryOnReconnect(status, onRetry, ownOffline);
  useSettled(status !== "pending", onSettled);
  if (status === "pending" && shaped)
    return (
      <DelayedSkeleton delayMs={skeletonAtOnce ? 0 : SKELETON_DELAY_MS}>{skeleton}</DelayedSkeleton>
    );
  if (held)
    return (
      <DelayedSkeleton>
        {loader ?? <PlantLoader className="mx-auto my-8 flex" size="lg" />}
      </DelayedSkeleton>
    );
  if (status === "error")
    return (
      <>
        {heading ? (
          <PageHeader title={heading} className="mb-3" {...(back ? { back } : {})} />
        ) : null}
        <FailureState
          offline={!online && !ownOffline}
          text={errorText ?? "Das Laden ist fehlgeschlagen"}
          onRetry={onRetry}
        />
      </>
    );
  if (status === REQUEST_EMPTY) return <>{empty}</>;
  return <>{children}</>;
}
