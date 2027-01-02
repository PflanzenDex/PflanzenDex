// The name an AI client states over MCP is kept before a call runs (US-KI-07, issue 3397). It is a label, not the answer:
// the core keeps the safe text, and this route must not fail a call over it.
import { nameByStatedClient } from "@pflanzendex/core";
import type { Context } from "hono";
import { runningVersion } from "../../kernel";
import type { AiEnv, ClientGuardOptions } from "../guard/client-auth";
import { statedClientInfo, type Call } from "./protocol";

/**
 * Keeps the name the client states; nothing usable changes nothing. A failed write is logged with its database code only,
 * never the client text or the token, and the call runs anyway.
 */
export async function keepStatedName(
  c: Context<AiEnv>,
  guard: ClientGuardOptions,
  call: Call,
): Promise<void> {
  try {
    await nameByStatedClient(
      { connections: guard.connections },
      c.get("account").id,
      c.get("ai").connection,
      statedClientInfo(call),
    );
  } catch (error) {
    const code = (error as { code?: unknown } | null)?.code;
    const reason = typeof code === "string" ? code : "unknown";
    console.warn(`AI client name not kept (version ${runningVersion()}): ${reason}`);
  }
}
