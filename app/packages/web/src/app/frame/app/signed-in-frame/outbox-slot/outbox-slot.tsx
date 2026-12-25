// The entries that wait on this device (US-QS-30), taken up by the signed-in frame: they are sent once signed in, when the
// network is back and when the app is looked at again, and those the server refused are shown until dismissed (P-10).
import { useEffect } from "react";
import { useQueryClient } from "@/shared/data";
import { useAnnounce } from "@/shared/platform/announcer/context";
import { connectOutbox } from "@/shared/platform/outbox/outbox";
import { RefusedNotices } from "@/shared/platform/outbox/refused-notices/refused-notices";

export function OutboxSlot({ token }: { token: () => Promise<string | undefined> }) {
  const announce = useAnnounce()?.announce;
  const client = useQueryClient();
  useEffect(() => {
    if (!announce) return;
    return connectOutbox({ announce, token, delivered: () => void client.invalidateQueries() });
  }, [announce, client, token]);
  return <RefusedNotices />;
}
