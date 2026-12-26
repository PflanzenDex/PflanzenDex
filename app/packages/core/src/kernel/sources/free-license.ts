// Which licenses of a Commons file are free to show and to keep (US-WUN-04, US-POK-03): public domain, CC0, CC BY and
// CC BY-SA, never NC or ND. One rule for every feature that takes a file from Commons; a missing name is not free.

const VERSION = /^\d(\.\d)?$/;
const LOCALE = /^[a-z]{2,3}$/;

/** "CC BY 4.0", "CC BY-SA 3.0 de": the free Creative Commons licenses, without NC and ND. */
function isCcBy(license: string): boolean {
  const [cc, kind, version, locale, ...rest] = license.split(" ");
  return (
    cc === "cc" &&
    (kind === "by" || kind === "by-sa") &&
    VERSION.test(version ?? "") &&
    (locale === undefined || LOCALE.test(locale)) &&
    rest.length === 0
  );
}

/** `shortName` is the `LicenseShortName` of Commons, in any case. */
export function isFreeLicense(shortName: string): boolean {
  const l = shortName.toLowerCase();
  return l === "public domain" || l.startsWith("cc0") || /^pd\b/.test(l) || isCcBy(l);
}
