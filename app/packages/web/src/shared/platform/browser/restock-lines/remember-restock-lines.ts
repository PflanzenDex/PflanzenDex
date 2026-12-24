import { accountRefusal } from "@/shared/data/write-action/tab-account/tab-account";
import { writeStored } from "../storage";
import { restockKey } from "./restock-lines";

/**
 * Keeps the lines of the restock card for the next loading picture of this account (US-WUN-02, issue 3139). Without an
 * account nothing is kept (P-04). A device that cannot keep them draws its usual picture (P-10: no crash).
 */
export function rememberRestock(account: string | undefined, lines: readonly string[]): void {
  // A tab whose account signed out, or made room for another one, in a second tab adds nothing back (P-04, P-05).
  if (account === undefined || accountRefusal()) return;
  writeStored(restockKey(account), JSON.stringify(lines));
}
