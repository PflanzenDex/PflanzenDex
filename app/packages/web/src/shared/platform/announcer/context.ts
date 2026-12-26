import { createContext, useContext } from "react";
import type { Response } from "@/shared/data/api";
import type { Write } from "../outbox/outbox";

/** The announcer's channel: what a sender calls. Stable for the life of the provider. */
export type Channel = {
  /** Says `text` to screen readers; `shown` also puts a text on screen as the note of the shell's banner, `null` takes the note away. */
  announce: (text: string, shown?: string | null) => void;
  /** Holds a write until the network is back and says so; loads the buffer on first use (DS-08). Settles on delivery. */
  buffer: (write: Write) => Promise<Response<unknown>>;
};

/** The channel plus the note on screen (the buffered-write state or a delivery result), `null` when there is none. */
export type Api = Channel & {
  /** The note on screen; the shell shows it in its banner at the top of the content, in place of the offline text (US-QS-10, SG-FEED-02). */
  note: string | null;
};

export const Context = createContext<Api | null>(null);

/**
 * Tells a screen reader what the app did (US-QS-10, WCAG 4.1.3) without moving the focus. `null` outside an
 * announcer (stories, isolated tests): there is nobody to tell, and callers then behave as before.
 */
export const useAnnounce = () => useContext(Context);
