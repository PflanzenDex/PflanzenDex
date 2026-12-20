import { isKeyConflict, useKeepChange, type ApiError } from "../../../../shared/data";
import { texts } from "@/shared/lib/text-rules/texts";
import { RefusalAlert } from "../../../shared/notices/notices";
import type { KeepOffer } from "./keep-measurement";
import table from "./save-refusal.de.json";

const t = texts(table);

/**
 * A refusal of the save. A key conflict carries "Hinweis schließen" and, where the saved measurement can take the keeper's
 * change, "Änderung sichern" (US-QS-03); another refusal carries none and stays until the keeper acts (P-10).
 */
export function SaveRefusal(props: {
  error: ApiError;
  offer: KeepOffer | null;
  /** Corrects the saved measurement; the text of what is not saved, or `null` when it is saved. */
  onKeep: () => Promise<string | null>;
  onClose: () => void;
}) {
  const { error, offer, onKeep, onClose } = props;
  const { action, problem } = useKeepChange(error, offer?.kind === "keep" ? onKeep : undefined);
  const note = problem ?? (offer?.kind === "fixed" ? t("fixed") : null);
  return (
    <RefusalAlert
      error={error}
      action={action}
      note={note}
      {...(isKeyConflict(error) ? { onDismiss: onClose } : {})}
    />
  );
}
