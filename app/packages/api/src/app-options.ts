import type { Pool } from "pg";
import type {
  TreatmentSource,
  ProvenanceSource,
  MeasurementSource,
  TargetLocationSource,
  PhaseLocationSource,
  ZoneStockSource,
  ObjectStore,
  ImageProcessor,
  FeatureSet,
  ProductEntry,
  IdentitySessions,
} from "@pflanzendex/core";
import type { TokenVerifier } from "./account";
import type { AiAccessOptions } from "./ai";
import type { WishImageSources } from "./wishlist";
import type { ExportOptions } from "./privacy";
import type { RedeemLimit, WriteLimit } from "./kernel";
import type { DemoOptions } from "./demo";

export type AppOptions = {
  /** The global feature switch (US-DEV-06, env `FEATURES`); without it every function is on (development and tests). */
  features?: FeatureSet;
  /** Verifies access tokens of the sign-in service; without it there are no protected routes. */
  reviewer?: TokenVerifier;
  pool?: Pool;
  /** The AI interface for the keeper's AI client (US-KI-07); without it there are no routes for connections. */
  ai?: AiAccessOptions;
  /** Origin of the web app for CORS (the API sets no cookies, sign-in runs via bearer token). */
  webOrigin?: string;
  /** Version of the running build: `git describe --tags --always`, e.g. v0.1.0 or v0.1.0-3-gabc1234 (from the build, not secret). */
  version?: string | undefined;
  /** Short commit hash of the running build (from the build, not secret). */
  commit?: string | undefined;
  /** Forces the registration mode (tests only); without it the setting of the operator decides (US-ACC-05). */
  invitationOnly?: boolean;
  /** The clock for "today" (NFR-08); defaults to system time. */
  clock?: () => Date;
  /** Replaces the stored keeper style per account (tests; US-ONB-03). */
  keeperStyle?: (userId: string) => Promise<"few" | "many">;
  /** Replaces the care profile as source of the target location of new specimens (tests). */
  targetLocation?: TargetLocationSource;
  /** Measurements and treatments for the specimen cards (US-BES-06); without it `care` supplies the measurements (WAC-01) and the planned treatments (BEH-01). */
  measurements?: MeasurementSource;
  treatments?: TreatmentSource;
  /** From whom received specimens came (US-SOZ-13); without it `swap` supplies it. */
  provenance?: ProvenanceSource;
  /** Object store and image processing for measurement photos (US-WAC-06); without them uploading a photo answers 502. */
  media?: { store: ObjectStore; processor: ImageProcessor };
  /** Source client and downloader for the local copy of wish images (US-WUN-04); without them storing an image answers 502. */
  wishImage?: WishImageSources;
  /** Gate and time limits of the account export (US-ACC-04, NFR-12); tests inject a small gate and short limits. */
  accountExport?: ExportOptions;
  /** Replaces the care profile as source of the location per phase (tests); without it the keeper's own care profile (US-BES-09) answers. */
  phaseLocation?: PhaseLocationSource;
  /** Replaces the light distribution as source of the stock per zone for the wishlist (tests); without it `collection` answers (US-LIC-02). */
  zoneStock?: ZoneStockSource;
  /**
   * Writes per client and window (TE-03, #762). The server (`main.ts`) passes `WRITE_LIMIT`; without it nothing is
   * limited, because tests and the demo seed write through the app in process, many times per minute.
   */
  writeLimit?: WriteLimit;
  /**
   * Redeeming invitation codes per subject and address (US-ACC-05, issue 305). The server (`main.ts`) passes
   * `REDEEM_LIMIT`; without it nothing is limited, as with `writeLimit`.
   */
  redeemLimit?: RedeemLimit;
  /** The operator's product catalog for equipment recommendations (US-EQU-10); without it nothing is recommended. */
  products?: readonly ProductEntry[];
  /** Ends the keeper's sessions at the sign-in service (US-ACC-01, sign out on all devices); without it the answer is 503 unavailable. */
  identitySessions?: IdentitySessions;
  /** The demo account of the test host (US-ACC-07); without it there are no demo routes and no demo tokens. */
  demo?: DemoOptions;
};
