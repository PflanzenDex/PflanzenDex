// Reads the seed folder (catalog-seed-format.md, "Files"): the file names, the content and the checksum of a file.
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

/**
 * `V<nnn>__<name>.json` (catalog seeds) or `C<nnn>__<name>.json` (care seeds, FR-BES-30): the letter is the series, the
 * version has three digits, the name is kebab-case (FR-BES-28; see `isKebab`). Group 1 is the series, 2 the version.
 */
export const SEED_FILE_NAME = /^([VC])(\d{3})__([a-z0-9-]+)\.json$/u;

/** A kebab-case name: letters and digits in parts, one hyphen between two parts (no leading, trailing or double hyphen). */
export const isKebab = (name: string): boolean =>
  name.split("-").every((part) => /^[a-z0-9]+$/u.test(part));

/** A file of the folder: `content` is null for an entry that is not a regular file (the check refuses its name). */
export interface SeedText {
  readonly name: string;
  readonly content: string | null;
}

/** The checksum of a file content as it is stored in `catalog_seed_history` (SHA-256, hex; FR-BES-28). */
export const checksumOf = (content: string): string =>
  createHash("sha256").update(content, "utf8").digest("hex");

/** Reads every entry of the folder in name order; a missing folder is an error (the start must not skip the seeds). */
export async function readSeedFolder(dir: string): Promise<SeedText[]> {
  // The folder is the repo's seed folder or a test folder, never user input.
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- the seed folder path is fixed by the caller
  const entries = await readdir(dir, { withFileTypes: true });
  // Names are unique within one folder, so two entries never compare equal.
  const sorted = entries.sort((a, b) => (a.name < b.name ? -1 : 1));
  return Promise.all(
    sorted.map(async (entry): Promise<SeedText> => {
      if (!entry.isFile()) return { name: entry.name, content: null };
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- the name is an entry of the fixed seed folder
      return { name: entry.name, content: await readFile(join(dir, entry.name), "utf8") };
    }),
  );
}
