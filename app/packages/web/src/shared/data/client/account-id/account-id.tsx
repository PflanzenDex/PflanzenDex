import { createContext, useContext, type ReactNode } from "react";

const AccountIdContext = createContext<string | undefined>(undefined);

/**
 * The id of the signed-in account, for what this device keeps per account (P-04). The signed-in frame gives it; outside
 * of one (stories, isolated tests) there is no account, so nothing is kept and nothing is shown.
 */
export function AccountIdProvider(props: { account: string; children: ReactNode }) {
  return (
    <AccountIdContext.Provider value={props.account}>{props.children}</AccountIdContext.Provider>
  );
}

export const useAccountId = (): string | undefined => useContext(AccountIdContext);
