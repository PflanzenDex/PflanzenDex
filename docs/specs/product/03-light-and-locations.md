# 03 – Epic LIC: Light, Light Zones and Locations

Goal: every species gets the light level that enables its maximum growth, and the keeper sees where there is still room. Locations are named places that are assigned to a light zone.

Prototype reference: epic LIC. In the prototype the four lamp levels are **character-identical strings** in five places (B-07) and locations are **free text with exact comparison** (FR-PHA-03). In the app both are entities.

Note (US-QS-14): locations and light zones are managed from the view "Pflanzen" of the destination "Sammlung" ("Standorte verwalten") and from a link in the section "Einstellungen" of "Konto"; the former destination "Standorte und Licht" no longer exists and its address leads there. The plants can be grouped by location and zone.

## Default light zones

| Zone   | Purpose                                             | Lux value | PPFD (approx.) |
| ------ | --------------------------------------------------- | --------- | -------------- |
| Lamp 1 | Cutting light, never an assignment level for adults | 1,500     | 36 µmol/m²/s   |
| Lamp 2 | Understory, partial shade                           | 15,000    | 300            |
| Lamp 3 | Subtropical full sun, stem succulents               | 100,000   | 1600           |
| Lamp 4 | Desert full sun, CAM cacti                          | 110,000   | 2000           |

These four are the default for new accounts. The keeper can adjust names and values and add zones (US-LIC-05).

## User stories

### US-LIC-01 · Assign a species to the right light zone · ✅ (prototype ✅)

As a **plant keeper** I want every species to be assigned to a zone based on its biological demand, so that it grows and does not merely survive.

Acceptance criteria:

- The catalog carries the lux demand for maximum growth as an integer and a default level 2–4 of the default. The account's zone is derived from it (FR-BES-10) and can be overridden in the care profile (US-BES-09).
- The assignment follows the saturation point of photosynthesis.
- Cutting light is **never** the target zone for adults.
- Move up only if the demand reaches at least 80 % of the lux ceiling of the current level. If the demand is more than 30 % below the ceiling of the next zone, the species stays there (more light brings stress). The 30 % are an assumption (starting value, decided by the PO), measured against the lux ceiling of the next zone, as the code does.
- C3 plants with soft leaves ("sun-loving") are not automatically classified into the strong zone.
- Given a species whose lux demand or default level is unknown (P-08, DM-BES-01), when its zone is derived (card, distribution, light overview, comparison, care profile), then the zone reads "unbekannt", never a guessed zone, and the view names the next step "Lichtbedarf eintragen" (P-09); the keeper's own zone in the care profile still applies (US-BES-09).

State of implementation (2026-11-09, issue #65, owner decisions of 2026-11-07 and 2026-11-09): complete for the criteria above, and tested. (1) The soft-leaf flag may be unknown: migration 0116 makes it nullable and sets every stored "no" to unknown; an empty answer in the proposal form stores unknown, "Nein" stores no, and an unknown flag does not apply the soft-leaf rule (DM-BES-01). An unknown soft leaf is a gap of the catalog (US-BES-13) with the next step research. (2) The light overview uses my care-profile zone first, then the derived zone, else unknown (the same order as the card and the distribution, which also read the location and the specimen). (3) "Lichtbedarf eintragen" is the one next step for an unknown lux need or default level, on the card, in the distribution (once, as an inline link at the end of its line; the line names the species without lux need), in the light overview (per row), in the comparison, and in the care profile. It opens the species' care profile at the zone choice; inside the profile it moves the focus to the zone choice. The derivation form "Zone ermitteln" has no species and requires the lux need, so its result is never unknown; its reason text names the same step. (4) A species without lux need stays in the light overview (US-LIC-03). (5) The 30 % rule is an assumption, measured against the next zone's ceiling.

### US-LIC-02 · Know where there is still room · ✅ (prototype ✅)

As a **plant keeper** I want to see the distribution of my specimens across the zones.

Acceptance criteria:

- Count per zone 2–4 at specimen level (the specimen's own light zone before that of its location and of its species); cutting light does not count.
- The display names the thinnest zone. On a tie all equally placed ones, with a hint to the wishlist.
- Given the form "Lichtzone" of a specimen, when I open it, then its address names the form and the specimen (`?form=light-zone&plant=<id>`); Back after a changed zone asks "Eingabe verwerfen?" first (US-QS-15).

State of implementation: complete for the criteria above. The distribution (`GET /specimens/distribution`, derived live, P-01) counts the effective zone of each active specimen (FR-LIC-02: own zone of the specimen before location and species; cutting light does not count), names the thinnest zone, on a tie all tied ones, and the hint points to the wishlist or to the own light zone of a specimen. A specimen stands behind one count only: the plants under the cutting light are listed behind the cutting-light row, and the list of plants that are not counted holds the plants of unknown zone (owner decision 2026-12-15, issue 1917). The own zone of an existing specimen is set, changed or cleared with the card action "Lichtzone" (`POST /specimens/:id/light-zone`, zone chosen from the own zones; clearing says which zone applies again, or that it is unknown and what to do next, P-08, P-09; a refusal stays visible in the form, P-10), and at creation with the field "Eigene Lichtzone".

Note: the growth form of each species (US-ENT-11) is shown in the zone overview and the location list and can filter the list; it is display only and derives no fit rule between a form and a place (P-08).

### US-LIC-03 · Know how close the plant belongs to the lamp · ✅ (prototype ✅)

As a **plant keeper** I want an overview by light hunger with a position recommendation.

Acceptance criteria:

- One row per species with at least one active specimen, sorted descending by demand. A species with an unknown lux demand stays in the overview, listed last, with "unbekannt" and the next step "Lichtbedarf eintragen" (US-LIC-01, P-08, P-09, P-10; owner decision 2026-11-09, replacing the earlier rule that such species leave the list).
- Position mapping by lux demand:

  | Demand                                                 | Position                 |
  | ------------------------------------------------------ | ------------------------ |
  | ≥ 50,000 <!-- const: POSITION_THRESHOLD_DEFAULTS.0 --> | directly under the lamp  |
  | ≥ 15,000 <!-- const: POSITION_THRESHOLD_DEFAULTS.1 --> | very close (~10 cm)      |
  | ≥ 8,000 <!-- const: POSITION_THRESHOLD_DEFAULTS.2 -->  | close (~20–30 cm)        |
  | ≥ 4,000 <!-- const: POSITION_THRESHOLD_DEFAULTS.3 -->  | medium distance (~40 cm) |
  | below                                                  | may stand further away   |

- Columns: plant, zone, lux demand (locale-formatted), position. The thresholds are defaults and adjustable.
- The four thresholds are an account setting in Account > Settings (`account.update_profile`, `positionThresholds`): four whole lux values from 1 <!-- const: POSITION_THRESHOLD_LIMITS.min --> to 200,000 <!-- const: POSITION_THRESHOLD_LIMITS.max -->, strictly descending; not set means the defaults of the table (assumption, starting values, decided by the PO). The four values are shown as four labelled fields, each with the unit Lux and German grouping (10.000); the stored format does not change. The light overview uses the thresholds of the asking account only (P-04); an invalid input is refused with the field named (P-10).

### US-LIC-04 · Look up the classification rules · ✅ (prototype ✅)

As a **plant keeper** I want to read the reference on levels, indicators and warning signs.

Acceptance criteria:

- A page "Light" contains the keeper's zone table, indicators for higher levels (CAM + arid origin, "full sun", thick cuticle, spines) and warning signs.
- The collection table (plant, zone, demand) updates without manual maintenance.

Decisions (assumption, decided by the PO): the zone table shows the keeper's own zones (name, lux ceiling, PPFD or "unbekannt"), not the four defaults. The collection table is the light overview of US-LIC-03, derived live. Indicators and warning signs are static reference text (`classificationRules()` in `core`); the percentages come from the derivation constants of US-LIC-01. The warning signs (etiolation, light stress, soft-leaved C3 plant, missing demand) are a starting set, each with a next step; no new API route is needed because the zones are already loaded.

### US-LIC-05 · Manage locations and light zones · ✅ new

As a **plant keeper** I want to define my locations and light zones myself, so that the app reflects my setup.

Acceptance criteria:

- A **location** has a name, light zone and kind (`indoor` / `outdoor`); any number, each assigned to one zone.
- A **light zone** has a name, lux ceiling, optional PPFD, an order and a daylight mark (US-LIC-06). Deleting a zone that locations, plants or species use is rejected and names which ones (no silent disappearing).
- **The zone form** (issue 1955, F-0187; owner answers Q-123, Q-124): "Lichtzone anlegen" and "… ändern" ask for the name and the lux ceiling. The PPFD waits behind "Mehr Angaben" with one line that says what it is ("PPFD ist die Lichtstärke, die Lampen für Pflanzen angeben. Du kannst sie leer lassen."); it opens by itself while it holds a value or a refusal. There is no field "Reihenfolge": the order follows the lux ceiling. A zone without an order (what the form sends) stands directly behind the cutting light, the first zone, which stays first by its own rule, and before the first zone with a higher ceiling; behind a zone with the same ceiling. A change of the ceiling moves the zone the same way; a change of the name moves nothing. An order that the caller gives (the undo of a delete) is kept as given. The error text of a limit groups thousands ("Gib eine ganze Zahl zwischen 1 und 200.000 ein.").
- **Delete a light zone** (issue 1952, owner answer Q-122): the edit sheet of a zone ("… ändern") holds a red plain button "Lichtzone löschen" below the form, apart from it by a section gap, and it asks no question. Given a zone that nothing uses, when the keeper taps it, then the zone is deleted at once and the sheet closes. The keeper lands on "Standorte und Lichtzonen", where the former row shows "Gelöscht · Rückgängig" for 8 seconds, announced in the live region ("Lichtzone „Zone 2“ gelöscht."); "Rückgängig" creates the zone again with the same name, values and place (it has a new id, which nothing refers to) and says "Lichtzone „Zone 2“ ist wieder da."; a name that is taken meanwhile is refused with its text.
- Given a zone that locations, plants or other entries use, when the keeper taps "Lichtzone löschen", then nothing is deleted and the sheet stays open. A red banner names the reason and the counts ("Noch 1 Standort und 2 Pflanzen nutzen „Zone 2“. Ordne zuerst alles einer anderen Lichtzone zu."), and a list "Noch zugeordnet" names each user: a plant is a link to the plant, a location is a named row (a sheet opens no second sheet, SG-SHEET-03; the list of locations stands behind it). The refusal is `light_zone.in_use` with the users as data (P-10); a zone of another account answers as not found (P-04).
- Given a zone that locations, plants or other entries use (owner decision 2026-12-14, issue 1917), when the keeper opens its edit sheet, then "Lichtzone löschen" is off and the reason with the counts and the list "Noch zugeordnet" stand under it before any tap; the sheet reads the users when it opens (`GET /light-zones/:id/users`; a zone of another account answers as not found, P-04). A zone that nothing uses keeps the delete at once with the undo (Q-122). When the read fails, the refusal after the tap (`light_zone.in_use`) still holds.
- **The location form** (issue 1953; owner answer Q-121): a new location starts in the zone that the keeper chose for the last location saved on this device (owner decision 2026-12-14, issue 1917; kept in the device storage, no table) while that zone still exists, otherwise in the first zone for adult plants (the second zone of the account; the first one is the cutting light), or in none when the account has fewer zones. "Keine Lichtzone" is the last choice, and its line ("Ohne Lichtzone fehlen die Hinweise zum Licht.") stands under the field only while it is chosen. "Innen oder außen" is a segmented control with "Innen" first and chosen.
- Renaming a location changes no assignments (reference via id, no text comparison).
- A location without a light zone says "Lichtzone fehlt" in its own row, and these rows stand first in the list of locations; the row opens the edit sheet of the location, where the zone is set (US-BES-08, owner answer Q-110, issue 1855). There is no separate layer or button "Hinweise".
- **Delete a location** (issue 1987, F-0226; owner answers Q-126, Q-122): the edit sheet of a location ("Standort bearbeiten") holds a red plain button "Standort löschen" below the fields, apart from them by a section gap.
- Given a location that no plant, care profile or sensor uses, when the keeper taps "Standort löschen", then it is deleted at once, without a confirmation dialog. The sheet closes and the keeper lands on the list "Standorte und Lichtzonen" (the parent view). There the former row shows "Gelöscht · Rückgängig" for 8 seconds, announced in the live region; "Rückgängig" sets the location up again with the same name, zone and kind.
- Given a location where only archived plants stand (owner decision 2026-12-13), when the keeper taps "Standort löschen", then the location is deleted: the archived plants lose the location and show "Kein Standort", and their history keeps what it shows today. Only active plants, care profiles and sensors refuse a delete, and the count in the refusal counts active plants only. "Rückgängig" restores the location and the location of those archived plants too.
- Given a location where plants stand, when the keeper taps "Standort löschen", then nothing is deleted and the sheet stays open. It names the reason and the count ("Hier stehen noch 6 Pflanzen. Stelle sie zuerst um."), with no dialog (P-10). The same refusal (`location.in_use`) applies to care profiles and sensors that use the location; no plant, profile or zone is moved or changed by a delete, and a location of another account answers as not found (P-04).
- Given a location with plants, when the keeper opens its edit sheet, then the field "Lichtzone" shows the line "Gilt für 6 Pflanzen in „Bad“." under it (owner answer Q-139); without plants the line is absent. After a save that changes the zone, the result says in place how many plants moved to the new zone.

### US-LIC-06 · Mark a light zone as daylight · ✅ new

As a **plant keeper** I want to mark a light zone as daylight (a window place, a balcony), so that the app does not ask me for a lamp that this zone does not need.

Owner answer Q-103 (2026-11-13, issue 1940), made concrete on 2026-12-19 (issue 3003): a zone that the keeper marks as daylight raises no need. Data model (DM-LIC-01): a light zone carries `Daylight`, yes or no. It is no for every zone that exists before this story and for a new zone that does not say otherwise. It is a plain attribute of the zone, like its name: there is no own operation. `light_zone.create` and `light_zone.update` take it, and refuse a value that is not yes or no (P-03). A request without the value (an older app version) is valid: it creates a zone with no and leaves the stored value of an existing zone as it is.

Acceptance criteria:

- Given the form "Lichtzone anlegen" or "… ändern", when it opens, then it shows a switch "Tageslicht reicht" with the line "Diese Zone braucht keine Lampe." under its label. The switch is off for a new zone and shows the stored state for an existing zone. It is part of the form: it takes effect with "Sichern", like the other fields, and a cancelled form changes nothing. The wording says what is true when the switch is on (SG-CTRL-05).
- Given the keeper turns the switch on and saves, when the zone is read again (list, other device), then it carries `daylight: true`; turned off and saved, it carries `daylight: false`. The save of a zone changes no other value of it (name, lux ceiling, PPFD, place).
- Given a request with a `daylight` value that is not yes or no, when `light_zone.create` or `light_zone.update` runs, then it is refused with `input.invalid` for the field `daylight` and nothing is written.
- Given a zone of another account, when its `daylight` is changed, then the answer is `light_zone.not_found` and the zone stays as it was; the lists of two accounts never show the mark of the other one (P-04).
- Given a deleted zone that had the mark, when the keeper takes the delete back ("Rückgängig"), then the new zone carries the mark again.
- Given a daylight zone without an active lamp, when the needs are derived (US-EQU-07), then no item "Lampe für … erfassen" arises for it, whether plants live there or wishes aim at it; the warning "hat Pflanzen, aber keine aktive Lampe" of the zone view (US-EQU-02) does not appear for it either.
- Given a daylight zone with a lamp, then the lamp stays valid and listed: the mark never removes or hides a device, and it does not raise a need (US-EQU-07). The hint "Lampe leuchtet für keine Pflanze" (US-EQU-02) still applies when the lamp is active and no plant stands there.
- The mark changes no derivation of light (US-LIC-01 to US-LIC-03): a daylight zone keeps its lux ceiling and takes part in the counting like any zone.
- No output that leaves the account carries the mark: friend views, shared equipment and swap cards list the same fields as before (P-05).

Decisions (assumption, decided by the PO): the mark belongs to the zone, not to a location, so every location in the zone is a daylight place. The AI client (US-KI-07) reads the zone as before (name, lux ceiling, PPFD); showing it the mark waits for a story that asks for it.

## Data model

### DM-LIC-01 Light zone

| Field         | Required | Meaning                                                                                                    |
| ------------- | -------- | ---------------------------------------------------------------------------------------------------------- |
| `Name`        | yes      | 1 to 60 characters, unique per account                                                                     |
| `Lux_Ceiling` | yes      | Whole number, 1 to 200,000                                                                                 |
| `PPFD`        | no       | Whole number, 1 to 3,000; unknown stays unknown (P-08)                                                     |
| `Sort_Order`  | yes      | Whole number, 0 to 999; follows the lux ceiling (US-LIC-05)                                                |
| `Daylight`    | yes      | Yes or no, no by default (US-LIC-06): the zone needs no lamp, so it raises no lamp need (US-EQU-07, Q-103) |

## Requirements

| ID        | Requirement                                                                                                                                                                                                                                      | Status                                                                                                                                                                                                                                                                                                                    |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| FR-LIC-01 | Light zones are data of the account with a default, not hard-coded; counting, wishlist and recommendations read them centrally (solves B-07).                                                                                                    | 🟨 Data and default (LIC-05); reading by counting, wishlist and recommendations follows                                                                                                                                                                                                                                   |
| FR-LIC-02 | A specimen's light zone overrides that of the species (cutting → cutting light).                                                                                                                                                                 | 🟨 In the distribution (LIC-02) and on the card (BES-06), one shared rule: status cutting, the own zone field of the specimen (`specimen.set_light_zone`, or chosen on creation in the form field "Eigene Lichtzone"), zone of the location, else the species zone; changing it on an existing specimen follows in the UI |
| FR-LIC-03 | If the lux demand is missing, the species stays in the light overview, listed last with "unbekannt" and the next step "Lichtbedarf eintragen" (owner decision 2026-11-09, P-10: nothing disappears silently); it does not drop out into "Hints". | ✅ Light overview (`GET /specimens/light-overview`, per row the next step, US-LIC-01)                                                                                                                                                                                                                                     |
| FR-LIC-04 | Distribution and wishlist prioritization use the same counting (specimen level, only zones 2–4).                                                                                                                                                 | 🟨 Counting as a reusable function (LIC-02); the wishlist (WUN) does not use it yet                                                                                                                                                                                                                                       |
| FR-LIC-05 | The light overview (species view) uses the species' lux demand also for cuttings; the distribution (specimen view) respects the override. Intended and explained in the interface.                                                               | 🟨 Thresholds are an account setting (LIC-03); the cutting rule and its explanation in the interface are open                                                                                                                                                                                                             |
| FR-LIC-06 | A measured light intensity per lamp (phone app) can be stored per device (US-EQU-03). If it is missing, the zone's value applies, marked as "not measured".                                                                                      | 🟨                                                                                                                                                                                                                                                                                                                        |
| FR-LIC-07 | A light zone can be marked as daylight; a daylight zone raises no lamp need (Q-103, US-LIC-06).                                                                                                                                                  | ✅                                                                                                                                                                                                                                                                                                                        |
