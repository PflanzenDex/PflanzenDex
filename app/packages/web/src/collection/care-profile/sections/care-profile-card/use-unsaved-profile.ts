import { useState } from "react";
import { useUnsavedInput } from "@/shared/patterns/responsive/layer-sheet/use-layer.unsaved";

/**
 * Marks the input of the profile form as unsaved, so every way out of the page asks first (SG-FORM-06), and returns what
 * "Sichern" calls when it hands the input to the write. From then on that input counts as saved, unless the write is
 * still on its way or was refused since: the card only rereads the profile after the answer, and offline the input waits
 * in the buffer (US-QS-10). Without this the way out would ask "Eingabe verwerfen?" for saved input.
 */
export function useUnsavedProfile(
  values: object,
  changed: boolean,
  write: { running: boolean; failures: number },
): () => void {
  const [sent, setSent] = useState<{ values: string; failures: number } | null>(null);
  const now = JSON.stringify(values);
  const saved = sent?.values === now && sent.failures === write.failures && !write.running;
  useUnsavedInput(changed && !saved);
  return () => setSent({ values: now, failures: write.failures });
}
