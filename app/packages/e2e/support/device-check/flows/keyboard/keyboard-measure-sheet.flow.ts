import { defineFlow } from "../../flow";
import { keyboardCheck } from "./keyboard";

// FX-36 (issue 3008): the sheet "Messen" with the keyboard open keeps "Abbrechen", "Messung sichern" and the focused field in view.
export default defineFlow({
  name: "keyboard-measure-sheet",
  title:
    'Tastatur offen im Sheet "Messen": Abbrechen, Sichern und das Feld bleiben sichtbar, die Höhe bleibt (FX-36)',
  screen: "plant-measure",
  run: (ctx) => keyboardCheck(ctx, "Messen"),
});
