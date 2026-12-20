import { defineFlow } from "../../flow";
import { keyboardCheck } from "./keyboard";

// FX-36 (issue 3008): the sheet "Profil" with the keyboard open keeps "Abbrechen", "Sichern" and the focused field in view.
export default defineFlow({
  name: "keyboard-profile-sheet",
  title:
    'Tastatur offen im Sheet "Profil": Abbrechen, Sichern und das Feld bleiben sichtbar, die Höhe bleibt (FX-36)',
  screen: "account-profile-sheet",
  run: (ctx) => keyboardCheck(ctx, "Profil"),
});
