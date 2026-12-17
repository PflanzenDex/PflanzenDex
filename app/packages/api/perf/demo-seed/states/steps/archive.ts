import { ensureSpecimens, speciesByLatin, TZ, type Ctx } from "../../accounts/common/shared.ts";

// The archive of a keeper (US-BES-07, US-QS-32, issue 1912). Each step looks at the current state first.

const LATIN = "Yucca elephantipes";
const MARKER = "Steckling";
const REASON = "eingegangen";

type Archived = { name: string };

/**
 * Clara's Yucca cutting is archived with the reason "eingegangen": the archive sheet of the Sammlung has a row, and the page of
 * an archived plant (`/collection/plant/<id>`, read only, with its history) can be opened. The handover of a cutting keeps the
 * cutting active (Q-149), so no other plant is archived in the demo. The cutting is made by its own name ("<Art> – Steckling"),
 * so a second run finds it in the archive and writes nothing.
 */
export async function archivedCutting(clara: Ctx): Promise<void> {
  const archived = ((await clara.api.ok(clara.sub, "GET", "/specimens/archived"))["archived"] ??
    []) as Archived[];
  if (archived.some((a) => a.name.endsWith(` – ${MARKER}`))) return;
  const made = await ensureSpecimens(clara, await speciesByLatin(clara, [LATIN]), new Map(), [
    { latin: LATIN, marker: MARKER, status: "cutting", caughtDaysAgo: 40 },
  ]);
  const id = made.get(`${LATIN}|${MARKER}`);
  if (!id) throw new Error("demo seed states: Clara's archived cutting is missing");
  await clara.api.ok(clara.sub, "POST", `/specimens/${id}/archive`, {
    timeZone: TZ,
    reason: REASON,
  });
}
