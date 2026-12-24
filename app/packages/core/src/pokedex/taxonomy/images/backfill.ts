import { commonsInfo, commonsRequest, commonsTitle } from "../../../kernel";
import type { Result, SourceClient } from "../../../kernel";
import { normalizeNames } from "../build/build";
import { enrichText } from "../enrich";
import type { CatalogNames, TaxonImage, TaxonImageStore } from "../types";
import { creditAuthor, imageLicenseOf } from "./license";
import { imageSlice, type ImageWindow } from "./window";

export const IMAGE_BACKFILL_JOB_TYPE = "pokedex.backfill_images";

/**
 * What happened to one species (US-POK-03). Every species ends in exactly one of these, so the report lists each of them
 * and nothing is dropped silently (P-10).
 */
export type ImageOutcome =
  | { readonly status: "stored" | "would_store"; readonly license: string }
  /** No Wikipedia article that Wikidata confirms as rank species. */
  | { readonly status: "no_article" }
  /** The article has no picture. */
  | { readonly status: "no_image" }
  /** The picture is no file of Commons (a file of one Wikipedia, a thumbnail address) or Commons does not know it. */
  | { readonly status: "not_on_commons" }
  /** The file has a license that the catalog may not show, or none; `license` is what Commons says. */
  | { readonly status: "license_not_allowed"; readonly license: string }
  /** A source failed for this species (after its retries); `code` is the error code. */
  | { readonly status: "failed"; readonly code: string };

export type ImageStatus = ImageOutcome["status"];

export interface ImageReport {
  readonly latinName: string;
  readonly lookupName: string;
  readonly outcome: ImageOutcome;
}

export interface ImageBackfillResult {
  readonly reports: readonly ImageReport[];
  /** Species per status; a status nobody reached counts 0. */
  readonly counts: Readonly<Record<ImageStatus, number>>;
  /** How often each refused license name came up, so the operator can see what a wider list would give. */
  readonly refusedLicenses: Readonly<Record<string, number>>;
}

export interface ImageBackfillDependencies {
  readonly names: CatalogNames;
  readonly store: TaxonImageStore;
  readonly sources: SourceClient;
}

type Found = Pick<TaxonImage, "imageUrl" | "fileUrl" | "license" | "author">;

const failure = (r: Extract<Result<unknown>, { ok: false }>): ImageOutcome => ({
  status: "failed",
  code: r.error.code,
});

/**
 * The file of a picture address at Commons for license and author, or why it is no picture of the catalog: the address must
 * name a Commons file, the answer must be about that file and give a page a keeper can read, and the license must be on the
 * list. Nothing is guessed.
 */
async function commonsPicture(
  sources: SourceClient,
  address: string,
): Promise<Found | ImageOutcome> {
  const title = commonsTitle(address);
  if (title === null) return { status: "not_on_commons" };
  const looked = await sources.get(commonsRequest(title));
  if (!looked.ok) return failure(looked);
  if (looked.value.kind === "not_found") return { status: "not_on_commons" };
  const info = commonsInfo(looked.value.data);
  if (info === null || commonsTitle(info.filePageUrl) !== title)
    return { status: "not_on_commons" };
  const license = info.nonFree ? null : imageLicenseOf(info.license);
  if (license === null)
    return {
      status: "license_not_allowed",
      license: info.nonFree ? "non-free" : info.license || "unknown",
    };
  return {
    imageUrl: info.downloadUrl,
    fileUrl: info.filePageUrl,
    license,
    author: creditAuthor(info.author),
  };
}

/**
 * The picture of one species with its credit, or why there is none. One request at a time: Wikipedia summary (de, else en)
 * of the name, accepted only when Wikidata confirms rank species (the logic of the taxonomy build, `enrichText`), then the
 * file of that article's picture at Commons (`commonsPicture`).
 */
async function pictureOf(sources: SourceClient, lookupName: string): Promise<Found | ImageOutcome> {
  const text = await enrichText(sources, lookupName);
  if (!text.ok) return failure(text);
  if (text.value === null) return { status: "no_article" };
  if (text.value.imageUrl === null) return { status: "no_image" };
  return commonsPicture(sources, text.value.imageUrl);
}

const isFound = (r: Found | ImageOutcome): r is Found => "imageUrl" in r;

const NO_COUNTS: Record<ImageStatus, number> = {
  stored: 0,
  would_store: 0,
  no_article: 0,
  no_image: 0,
  not_on_commons: 0,
  license_not_allowed: 0,
  failed: 0,
};

/**
 * Backfill of the catalog pictures (US-POK-03, FR-POK-07, issue 2979): for each approved species without a stored picture,
 * find its Wikipedia/Commons picture with license and author and store it apart from the replaced taxonomy tree. Species
 * are independent: a source failure for one is reported and the run goes on (never all or nothing), and each picture is
 * written as soon as it is found, so a stopped run keeps what it did. A rerun only asks the species that still have no
 * picture (idempotent). `write: false` is the dry run: it asks the sources and writes nothing. `onReport` sees each species
 * as it ends, for a live log. `window` limits a run of the job; without it all species are asked (the operator command).
 */
export async function runImageBackfill(
  deps: ImageBackfillDependencies & {
    readonly write: boolean;
    readonly now: () => Date;
    readonly onReport?: (report: ImageReport) => void;
    readonly window?: ImageWindow;
  },
): Promise<ImageBackfillResult> {
  const missing = await deps.store.missing(normalizeNames(await deps.names.latinNames()));
  const candidates = deps.window ? await imageSlice(missing, deps.window) : missing;
  const reports: ImageReport[] = [];
  const counts = { ...NO_COUNTS };
  const refusedLicenses: Record<string, number> = {};
  for (const { latinName, lookupName } of candidates) {
    const found = await pictureOf(deps.sources, lookupName);
    let outcome: ImageOutcome;
    if (isFound(found)) {
      outcome = { status: deps.write ? "stored" : "would_store", license: found.license };
      if (deps.write)
        await deps.store.save({ latinName, ...found, retrievedAt: deps.now().toISOString() });
    } else outcome = found;
    if (outcome.status === "license_not_allowed")
      refusedLicenses[outcome.license] = (refusedLicenses[outcome.license] ?? 0) + 1;
    counts[outcome.status] += 1;
    const report = { latinName, lookupName, outcome };
    reports.push(report);
    deps.onReport?.(report);
  }
  return { reports, counts, refusedLicenses };
}

/**
 * Queues the backfill when approved species have no stored picture; nothing otherwise. Open jobs share one dedupe key, so
 * repeated checks while the job is open order one (idempotent). A species whose article has no usable picture stays without
 * one and is asked again at the next run: the source client keeps "no hit" for a day, so that costs little.
 */
export async function orderImageBackfill(deps: {
  readonly names: CatalogNames;
  readonly store: TaxonImageStore;
  readonly order: (type: string, dedupeKey: string) => Promise<void>;
}): Promise<"queued" | "up_to_date"> {
  const names = normalizeNames(await deps.names.latinNames());
  if ((await deps.store.missing(names)).length === 0) return "up_to_date";
  await deps.order(IMAGE_BACKFILL_JOB_TYPE, "images");
  return "queued";
}
