import { defineFlow } from "../../flow";
import { keyboardCheck } from "./keyboard";

// FX-36 (issue 3008): the sheet "Neues Gerät" with the keyboard open keeps "Abbrechen", "Sichern" and the focused field in view.
export default defineFlow({
  name: "keyboard-equipment-sheet",
  title:
    'Tastatur offen im Sheet "Neues Gerät": Abbrechen, Sichern und das Feld bleiben sichtbar, die Höhe bleibt (FX-36)',
  screen: "collection-view-equipment-sheet-new",
  run: (ctx) => keyboardCheck(ctx, "Neues Gerät"),
});
