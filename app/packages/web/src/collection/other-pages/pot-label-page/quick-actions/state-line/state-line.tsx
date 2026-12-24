// The one line beside an action of a pot label (US-BES-17, owner answer Q-136): what the read says in one sentence. A failed
// read says why and offers a retry (P-10); the line keeps its place while it loads.
import type { useRequest } from "@/shared/data";
import { errorText } from "@/shared/lib/error-text";
import { RequestState } from "@/shared/patterns/states/request-state/request-state";

export type StateRead<T> = ReturnType<typeof useRequest<T>>;

export function StateLine<T>({ read, text }: { read: StateRead<T>; text: (value: T) => string }) {
  return (
    <RequestState
      status={read.status}
      {...(read.error ? { errorText: errorText(read.error.code) } : {})}
      onRetry={read.retry}
      skeleton={<p aria-hidden="true" className="min-h-5 text-sm" />}
    >
      <p className="m-0 text-sm">{read.value === undefined ? null : text(read.value)}</p>
    </RequestState>
  );
}
