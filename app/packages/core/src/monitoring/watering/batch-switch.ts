// The keeper switch of the batch actions (US-BES-20, US-ONB-09, P-12): while it is off, the server refuses the batch
// writes and the undo of "Gedüngt" too. The single writes and the undo of "Gegossen" do not belong to the switch.
import { appError, failed } from "../../kernel";

export const BATCH_KEEPER_SWITCH = "batch_actions";

export interface BatchSwitchDependencies {
  /** Whether this account switched the batch actions off. */
  readonly keeperOff: (userId: string) => Promise<boolean>;
}

export const batchSwitchedOff = () =>
  failed(appError("onboarding.keeper_off", { data: { id: BATCH_KEEPER_SWITCH } }));
