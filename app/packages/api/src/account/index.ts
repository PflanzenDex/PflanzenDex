// Public interface of the `account` module (ADR 0003): sign-in and account route.
export { authentication, onlyWithConfirmedEmail } from "./auth/middleware";
export { createTokenVerifier, TokenCheckUnavailable } from "./auth/token";
export { redeemGuard } from "./auth/redeem-guard";
export type { TokenVerifier } from "./auth/token";
export { accountRoutes } from "./account-routes";
export { OPERATOR_PATHS, operatorRoutes } from "./operator-routes";
export { registrationRoutes } from "./registration-routes";
export { unlockListFor, unlockRoutes } from "./unlock";
export { signOutRoutes } from "./auth/sign-out-routes";
export { identitySessionsFor } from "./auth/keycloak-sessions";
