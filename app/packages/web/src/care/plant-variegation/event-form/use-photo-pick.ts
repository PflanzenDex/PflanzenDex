import { useState } from "react";
import { photoProblem } from "../../measure/measurement-header/measurement-photo";

/**
 * The optional photo of the form, held outside the fields (US-WAC-06): the chosen file, the refusal of a wrong type or
 * size, and the key that starts the file field over after a removal.
 */
export function usePhotoPick() {
  const [photo, setPhoto] = useState<File | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [inputKey, setInputKey] = useState(0);
  return {
    photo,
    problem,
    inputKey,
    pick: (file: File | null) => {
      setPhoto(file);
      setProblem(null);
    },
    /** Checked before the event is saved: the server checks again (P-03). `false` keeps the form open with the reason. */
    check: (): boolean => {
      const found = photo ? photoProblem(photo) : null;
      setProblem(found);
      return found === null;
    },
    clear: () => {
      setPhoto(null);
      setProblem(null);
      setInputKey((k) => k + 1);
    },
  };
}
