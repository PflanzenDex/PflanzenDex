import { defineFlow } from "../../flow";
import { keyboardCheck } from "./keyboard";

// FX-36 (issue 3008): the sheet "Pflegeprofil" with the keyboard open keeps "Abbrechen", "Sichern" and the focused field in view.
export default defineFlow({
  name: "keyboard-care-profile-sheet",
  title:
    'Tastatur offen im Sheet "Pflegeprofil": Abbrechen, Sichern und das Feld bleiben sichtbar, die Höhe bleibt (FX-36)',
  screen: "collection-plants-care-profile",
  run: (ctx) => keyboardCheck(ctx, "Pflegeprofil"),
});
