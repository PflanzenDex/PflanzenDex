import type { Species } from "../types";
import {
  DECISION_STATUS_REJECTED,
  DECISION_STATUS_REVIEWED,
  PROPOSAL_STATUS_AI_UNREVIEWED,
  PROPOSAL_STATUS_PROPOSAL,
  isApprovedSpecies,
} from "../../types";

export interface SpeciesHint {
  readonly text: string;
  /** P-09: every view says what to do next. */
  readonly nextAction: string;
}

/** Linear scan (no regular expression, the text is typed by a reviewer): cuts trailing `.`, `!`, `?` and whitespace. */
function withoutTrailingPunctuation(text: string): string {
  let end = text.length;
  while (end > 0 && ".!? \t\n\r".includes(text.charAt(end - 1))) end -= 1;
  return text.slice(0, end);
}

const CULTIVAR_ACTION = "Du kannst sie trotzdem als Pflanze anlegen.";
const GENUS_ACTION = "Kennst du die genaue Art, schlage sie mit Epitheton vor.";

/**
 * The hint of an entry without epithet: an approved cultivar without a species says so and can still be kept as a plant
 * (US-VAR-01, owner decision 2026-12-31); a genus alone and every unapproved entry keep the genus text.
 */
function withoutEpithetHint(species: Species): SpeciesHint {
  if (species.cultivar !== null && isApprovedSpecies(species)) {
    return {
      text: "Diese Sorte ist keiner Art zugeordnet. Sie zählt nicht als Pokédex-Fang.",
      nextAction: CULTIVAR_ACTION,
    };
  }
  return {
    text: "Nur die Gattung ist angegeben. Ein solcher Eintrag zählt nicht als Pokédex-Fang.",
    nextAction: GENUS_ACTION,
  };
}

/**
 * The hint of the creator's own approved entry (US-BES-10). Without an epithet it counts in no Pokédex, so the one hint says
 * both: approved, and no catch (US-VAR-01).
 */
function ownApprovedHint(species: Species): SpeciesHint {
  if (species.epithet !== null) {
    return {
      text: "Deine Art wurde geprüft und freigegeben. Sie ist jetzt für alle sichtbar und zählt im Pokédex.",
      nextAction: "Schau im Pokédex nach, was sich für dich geändert hat.",
    };
  }
  if (species.cultivar !== null) {
    return {
      text: "Deine Sorte wurde geprüft und freigegeben und ist jetzt für alle sichtbar. Sie ist keiner Art zugeordnet und zählt nicht als Pokédex-Fang.",
      nextAction: CULTIVAR_ACTION,
    };
  }
  return {
    text: "Dein Eintrag wurde geprüft und freigegeben und ist jetzt für alle sichtbar. Nur die Gattung ist angegeben, deshalb zählt er nicht als Pokédex-Fang.",
    nextAction: GENUS_ACTION,
  };
}

/** Hints on the status and Pokédex effect of a species (FR-BES-11, US-POK-06). Empty if there is nothing to say. */
export function speciesHints(species: Species): readonly SpeciesHint[] {
  const hints: SpeciesHint[] = [];
  if (
    species.reviewStatus === PROPOSAL_STATUS_PROPOSAL ||
    species.reviewStatus === PROPOSAL_STATUS_AI_UNREVIEWED
  ) {
    hints.push({
      text: "Dieses Profil ist ein Vorschlag, nur für dich sichtbar, und zählt noch nicht im Pokédex.",
      nextAction: "Art prüfen lassen, dann zählt sie.",
    });
  }
  if (species.reviewStatus === DECISION_STATUS_REJECTED) {
    hints.push({
      text: `Die Prüfung hat dieses Profil nicht freigegeben${
        species.reviewReason ? `: ${withoutTrailingPunctuation(species.reviewReason)}` : ""
      }. Es bleibt nur für dich sichtbar.`,
      nextAction: "Schlage die Art mit korrigierten Angaben erneut vor.",
    });
  }
  if (species.reviewStatus === DECISION_STATUS_REVIEWED && species.own) {
    hints.push(ownApprovedHint(species));
  } else if (species.epithet === null) {
    hints.push(withoutEpithetHint(species));
  }
  return hints;
}
