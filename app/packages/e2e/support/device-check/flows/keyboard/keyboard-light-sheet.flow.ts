import { defineFlow } from "../../flow";
import { keyboardCheck } from "./keyboard";

// FX-36 (issue 3008): the sheet "Einstellungen: Licht" with the keyboard open keeps "Abbrechen", "Sichern" and the focused field in view.
export default defineFlow({
  name: "keyboard-light-sheet",
  title:
    'Tastatur offen im Sheet "Einstellungen: Licht": Abbrechen, Sichern und das Feld bleiben sichtbar, die Höhe bleibt (FX-36)',
  screen: "account-settings-sheet-light",
  run: (ctx) => keyboardCheck(ctx, "Licht"),
});
