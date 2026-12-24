import { useCallback } from "react";
import { RefusalClose } from "@/shared/patterns/states/banner/banner";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { Button } from "@/shared/ui/button";
import { accountKey, useInvalidate, useWriteAction } from "../../../shared/data";
import { LoadFrame } from "@/shared/patterns/states/request-state/load-frame/load-frame";
import { loadSubscriptions, removeSubscription } from "../../api/reminders-api";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../monitoring.de.json";
import { SubscriptionsSkeleton } from "./subscriptions.skeleton";

const ui = texts(table);

type Token = () => Promise<string | undefined>;
const KEY = ["monitoring", "subscriptions"] as const;

/** The service of a push address, enough to tell the browsers apart without showing the long secret path. */
const host = (endpoint: string) => {
  try {
    return new URL(endpoint).host;
  } catch {
    return endpoint;
  }
};

function List(props: { api: string; token: Token; endpoints: readonly string[] }) {
  const again = useInvalidate(KEY);
  const write = useWriteAction(props.token, again);
  return (
    <div className="max-w-xl">
      <Stack>
        <p className="m-0 text-sm text-muted-foreground">{ui("subscriptions.intro")}</p>
        {props.endpoints.length === 0 ? (
          <p className="m-0">{ui("subscriptions.none")}</p>
        ) : (
          <Stack as="ul" dense label={ui("subscriptions.list")}>
            {props.endpoints.map((endpoint) => (
              <li key={endpoint} className="rounded-lg border border-border p-3">
                <ControlRow justify="split">
                  <span>{ui("subscriptions.browser", { host: host(endpoint) })}</span>
                  <Button
                    variant="tinted"
                    size="sm"
                    disabled={write.running}
                    aria-label={ui("subscriptions.removeLabel", { host: host(endpoint) })}
                    onClick={() =>
                      void write.run(
                        (t, opts) => removeSubscription(props.api, t, endpoint, opts),
                        ui("subscriptions.removed"),
                        accountKey(`unsubscribe:${endpoint}`),
                      )
                    }
                  >
                    {ui("subscriptions.remove")}
                  </Button>
                </ControlRow>
              </li>
            ))}
          </Stack>
        )}
        {write.error && (
          <p role="alert" className="rounded-lg border border-destructive p-3">
            {write.error.text}
            <RefusalClose error={write.error} />
          </p>
        )}
        {write.message && (
          <p role="status" className="rounded-lg border border-border p-3">
            {write.message}
          </p>
        )}
      </Stack>
    </div>
  );
}

/** Management of the push subscriptions (US-MON-08): the registered browsers and the way to remove one. */
export function Subscriptions(props: { api: string; token: Token }) {
  const load = useCallback((t: string) => loadSubscriptions(props.api, t), [props.api]);
  return (
    <LoadFrame
      queryKey={KEY}
      token={props.token}
      load={load}
      loadingText={ui("subscriptions.loading")}
      loadingFallback={<SubscriptionsSkeleton label={ui("subscriptions.loading")} />}
    >
      {(endpoints) => <List api={props.api} token={props.token} endpoints={endpoints} />}
    </LoadFrame>
  );
}
