import { useEffect, useState } from "react";
import { useUnsavedInput } from "@/shared/patterns/responsive/layer-sheet/use-layer.unsaved";

/**
 * Marks the input of the profile form as unsaved, so every way out of the page asks first (SG-FORM-06), and returns what
 * "Sichern" calls when it hands the input to the write. From then on that input counts as saved, unless the write is
 * still on its way or was refused since: the card only rereads the profile after the answer, and offline the input waits
 * in the buffer (US-QS-10). Without this the way out would ask "Eingabe verwerfen?" for saved input. The reread of the
 * stored profile ends the mark: the same input typed again later, after a reset for instance, is unsaved.
 */
export function useUnsavedProfile(
  form: { draft: object; stored: object },
  changed: boolean,
  write: { running: boolean; failures: number },
): () => void {
  const [sent, setSent] = useState<{ draft: string; stored: string; failures: number } | null>(
    null,
  );
  const draft = JSON.stringify(form.draft);
  const stored = JSON.stringify(form.stored);
  if (sent && sent.stored !== stored) setSent(null);
  const saved = sent?.draft === draft && sent.failures === write.failures && !write.running;
  // The form takes new stored values in an effect (`useProfileForm`): in the render that first has them the draft is still
  // the old one, so a clean form would report unsaved input, and a direct link would get a history entry for it.
  const [takenIn, setTakenIn] = useState(stored);
  useEffect(() => setTakenIn(stored), [stored]);
  useUnsavedInput(takenIn === stored && changed && !saved);
  return () => setSent({ draft, stored, failures: write.failures });
}
