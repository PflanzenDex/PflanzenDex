import type { TenantExceptions } from "../../kernel/index.ts";

// The component table has no `account_id`: catalog rows belong to everyone, own components to one account (P-04,
// US-SUB-01). `schema-check.ts` composes this into the tenant check.
export const EQUIPMENT_TENANT_EXCEPTIONS: TenantExceptions = {
  withoutAccountId: {
    substrate_component:
      "Substrate components (US-SUB-01, DM-SUB-01): shared catalog rows without an owner next to the keeper's own private components (owner_account_id); row rules by hand: everyone reads the catalog and the own rows, and inserts or deletes only own rows",
  },
  ruleRequired: ["substrate_component"],
};
