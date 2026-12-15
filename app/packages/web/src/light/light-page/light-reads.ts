import { SIGN_IN as KERNEL_SIGN_IN } from "../../shared/data";
import type { LightActions } from "../views/light-view/light-view";
import {
  loadDerivation,
  loadLocationUsers,
  loadZoneUsers,
  type ApiError,
  type Response,
} from "../shared/light-api/light-api";

/** The refusal of a missing sign-in, typed for this module. */
export const SIGN_IN: ApiError = { code: KERNEL_SIGN_IN.code, text: KERNEL_SIGN_IN.text };

export type Token = () => Promise<string | undefined>;

/**
 * The reads of the light page that a sheet or a form asks for on its own (derivation, users of a zone or a location): each
 * takes the token when it runs, and a missing sign-in answers with the refusal instead of a request.
 */
export function readActions(
  api: string,
  token: Token,
): Pick<LightActions, "zoneDerive" | "locationUsers" | "zoneUsers"> {
  const signed =
    <A extends readonly unknown[], V>(
      load: (api: string, token: string, ...a: A) => Promise<Response<V>>,
    ) =>
    async (...a: A) => {
      const t = await token();
      return t ? load(api, t, ...a) : { ok: false as const, error: SIGN_IN };
    };
  return {
    zoneDerive: signed(loadDerivation),
    locationUsers: signed(loadLocationUsers),
    zoneUsers: signed(loadZoneUsers),
  };
}
