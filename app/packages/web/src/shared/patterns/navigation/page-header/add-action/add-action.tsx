import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/shared/ui/button";
import type { PageActions } from "@/shared/patterns/navigation/page-header/page-header";
import type { RequestStatus } from "@/shared/patterns/states/request-state/request-state";

/**
 * Takes the actions of a part's bar, "+" last, and the state of the list they belong to, from a host that shows them in its own
 * bar; `null` when they go away.
 */
export type ReportActions = (actions: PageActions | null, status?: RequestStatus) => void;

/**
 * The "+" of a bar (SG-HEAD-05, US-QS-32): the one add action of a view and the trailing-most item of its bar. Its name says
 * what it creates. Without `onAdd` it waits inactive, as while the list loads (SG-BTN-05).
 */
export function AddAction(props: {
  label: string;
  /** Gets the button, so a layer can give the focus back to it. */
  onAdd?: ((from: HTMLElement) => void) | undefined;
  /** The action opens a layer on the same page. */
  opensDialog?: boolean | undefined;
}) {
  const { onAdd } = props;
  return (
    <Button
      type="button"
      size="icon"
      aria-label={props.label}
      {...(props.opensDialog ? { "aria-haspopup": "dialog" as const } : {})}
      disabled={!onAdd}
      onClick={(event) => onAdd?.(event.currentTarget)}
    >
      <Plus aria-hidden="true" className="size-5" />
    </Button>
  );
}

/**
 * Gives the bar actions of a part to the host that shows them, or back to the part for its own header. They are reported
 * before the paint, so the bar never shows a frame without them (SG-STATE-02, US-QS-32).
 */
export function useReportActions(
  report: ReportActions | undefined,
  actions: PageActions | undefined,
  status?: RequestStatus,
): PageActions | undefined {
  useLayoutEffect(() => {
    if (!report) return;
    report(actions ?? null, status);
    return () => report(null);
  }, [report, actions, status]);
  return report ? undefined : actions;
}

/** The state of the list a bar belongs to: a count that is not known is a load, unless the load failed. */
export function listStatusOf(count: number | null, failed: boolean): RequestStatus {
  if (failed) return "error";
  if (count === null) return "pending";
  return count === 0 ? "empty" : "ready";
}

type AddArgs = {
  report: ReportActions | undefined;
  label: string;
  count: number | null;
  /** The load failed: the count stays unknown, but nothing is on its way. */
  failed?: boolean | undefined;
  /** Without it there is no action. */
  onAdd?: ((from: HTMLElement) => void) | undefined;
  opensDialog?: boolean | undefined;
};

/**
 * The "+" of a page that counts its list (SG-HEAD-05, US-QS-32): inactive while the count is unknown (`null`: the list loads
 * or its load failed), none for an empty list, whose empty state carries the one action (SG-STATE-01), ready otherwise.
 * The click goes through a ref, so a new handler of the parent does not report the action again.
 */
export function useAddAction(args: AddArgs): PageActions | undefined {
  const { label, count, opensDialog } = args;
  const latest = useRef(args.onAdd);
  latest.current = args.onAdd;
  const state = count === 0 || !args.onAdd ? "none" : count === null ? "waiting" : "ready";
  const actions = useMemo<PageActions | undefined>(() => {
    if (state === "none") return undefined;
    const add = state === "ready" ? (from: HTMLElement) => latest.current?.(from) : undefined;
    return [<AddAction key="add" label={label} onAdd={add} opensDialog={opensDialog} />];
  }, [state, label, opensDialog]);
  return useReportActions(args.report, actions, listStatusOf(count, args.failed === true));
}

/**
 * `useAddAction` of a page that learns its count inside its load frame: `setCount` takes what `ReportCount` tells, `setFailed`
 * what the frame tells (`LoadFrame.onFailed`).
 */
export function useCountedAdd(args: Omit<AddArgs, "count" | "failed">) {
  const [count, setCount] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  return { actions: useAddAction({ ...args, count, failed }), setCount, setFailed };
}

/**
 * Tells the page how many entries the loaded list has, and takes it back when the list goes away (a retry, a reload), so the
 * page knows the count outside its load frame.
 */
export function ReportCount({
  count,
  onChange,
}: {
  count: number;
  onChange: (count: number | null) => void;
}) {
  useLayoutEffect(() => {
    onChange(count);
    return () => onChange(null);
  }, [count, onChange]);
  return null;
}
