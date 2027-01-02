# 11 – Epic EQU: Equipment and Recommendations

Goal: the keeper records their plant equipment (lamps, timers, sensors, substrate, fertilizer, pots, …). This ties the light zones to real devices, makes gaps and maintenance visible and is the **honest basis for labeled affiliate recommendations** (stage 2 in `13-Business-Case.md`). The recommendation is a by-product of a real need, not the purpose of the tracking.

Note (US-BES-19): a pot is an equipment record of type `Pot` (DM-EQU-05). The repot planner that uses pots, with the free-pot list and the repot hints, is US-BES-19 in `02-collection.md`.

Replacement: replaces `../prototype/13-equipment-and-affiliate.md`. Dropped: equipment notes in the vault, `processFrontMatter`, "equipment in the vault is the truth" (FR-EQU-02). In terms of content the stories and the rules for recommendations apply unchanged.

## Terms

| Term           | Meaning                                                                                                                    |
| -------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Equipment      | Everything material for care except the plants. One record per device or per consumable type.                              |
| Device         | Equipment with lifetime and operation (lamp, timer, sensor, fan, pump).                                                    |
| Consumable     | Is used up (substrate, fertilizer, plant agents); has supply instead of operating data.                                    |
| Pot            | Equipment with a state and a size that holds one plant at a time (DM-EQU-05, US-BES-19); no lifetime, operation or supply. |
| Lamp device    | Device of type lamp, assigned to a light zone (US-LIC-05).                                                                 |
| Product id     | Manufacturer-neutral (manufacturer, model, optional GTIN/EAN). Belongs in the record, the affiliate URL does not.          |
| Recommendation | Product suggestion shown by the system with reasoning from own data.                                                       |
| Affiliate link | Labeled product link with commission; arises only at display time.                                                         |

## User stories

### US-EQU-01 · Record equipment · 🟨 new

Acceptance criteria:

- A form or AI input ("I have a new lamp …") creates a record (DM-EQU-01).
- Required: `Type`, `Name`. Everything else (manufacturer, model, price, purchase date, product id) optional; what is missing appears as "unknown", never guessed (P-08).
- The name is unique; for multiples ` – <distinction>`.
- From a photo or product link the AI may **suggest** fields; the keeper confirms before saving.
- Given a recorded device, when the keeper chooses "Bearbeiten" in its layer, then the form "Gerät bearbeiten" opens with every field filled, the state included for a device; the type cannot change. The saved change shows in the layer, the lists, the costs and the item count at once, and the live region says it once (US-QS-32, issue 1988).
- Given a recorded device, when the keeper chooses "Gerät löschen" in the menu "Mehr", then the layer closes at once without a question and the list row says "Gelöscht" with "Rückgängig" for 8 s; "Rückgängig" brings the device back unchanged and sends nothing (US-QS-32, SG-FEED-03, P-10).
- Given a device in a layer, list or zone row, when its state is `defective`, then an amber badge "Defekt" stands beside the title and at the trailing edge of the row; `active` shows no badge, and `retired` leads the meta line as plain muted text (US-QS-32, issue 1988).
- Given no recorded device, when the keeper opens Geräte, then the page shows one empty state with the action "Gerät erfassen" and no tiles; the need says "unbekannt" until the first device exists (US-QS-32, issue 1911, P-08).
- Given at least one recorded device, then the one add action of the page is the "+" named "Gerät erfassen" at the end of the top bar, which opens the form "Neues Gerät"; it waits inactive while the list loads, and the content holds no add button above the list (SG-HEAD-05, US-QS-32, issue 3070).

Decisions (assumption, decided by the PO): limits are starting values (name 80, other texts 80, product id 60, note 500 characters, price 0 to 100,000 EUR with at most two decimals). A device starts `active`; a consumable type (Substrate, Fertilizer, Plant agent) has no status. The product id must not be a URL (FR-EQU-03). The name is unique per account, case-insensitive. The AI suggestion path (US-KI-05, draft type equipment) is open. A change replaces the optional fields of the record (an empty field clears it) and keeps the type; a changed type is refused with `equipment.type_locked`, because a type decides the fields and the state (delete and record again). A change without a state keeps the state; a state for a consumable is refused. A delete removes the record for good (hard delete, no migration) together with its light measurements and pot placements; a pot that holds a plant that is not archived is refused with `equipment.in_use` (P-10). The 8 s undo window runs in the client: the delete request goes out when the window ends, when the page closes or when the keeper leaves, so "Rückgängig" needs no server state. The record of a device is a page pushed onto the stack, `/collection/device/<id>` (HIG object details, FX-41 step "wishes and devices"), like the page of a wish. The page has the back control "Zurück zu Geräte", which also after a direct link leads to the list page `/collection/devices`, and the actions "Bearbeiten" and "Mehr" ("Gerät löschen"). "Bearbeiten" opens a layer of its own over the page (`?sheet=edit`, title "Gerät"); "Zurück" or Escape in that layer returns to the page, never to a layer under a layer. The layer `?sheet=new` ("Neues Gerät") is always the blank form. A device that does not exist (any more) shows the empty state "Dieses Gerät gibt es nicht mehr" with the action "Zu den Geräten". The old address `/collection?view=equipment&sheet=item-<id>` redirects to the page. The list of all devices is the page `/collection/devices` (US-QS-22); the old address `?sheet=items` redirects to it.

### US-EQU-02 · Bind lamps to light zones · 🟨 new

Acceptance criteria:

- A lamp device belongs to exactly one light zone (selection, no text). Its row names this one zone and nothing else: there is no list of "other zones" a lamp lights (owner decision 2026-12-19, issue 1939).
- The zone view shows per zone the assigned devices and their state (`active`, `defective`, `retired`).
- Given a changed state of a device, when it is saved, then its control shows the new state and "Rückgängig" stands for 8 s at the end of the row of "Zustand", which writes the previous state back, and the live region says it once (US-QS-32, SG-FEED-03, P-10; owner decision 2026-12-22, issue 3119).
- Warning if a zone 2–4 has specimens but **no active lamp device** (P-10). A daylight zone (US-LIC-06) gets no warning: it needs no lamp.
- Hint (no error) if an active lamp device serves no occupied zone (unused capacity).
- The distribution of the specimens (US-LIC-02) stays unchanged; equipment extends it with the device list.

Decisions (assumption, decided by the PO): the warning and the hint apply to the zones that US-LIC-02 counts (zones 2 to 4); the cutting light (zone 1) has no specimen count, so it shows its lamps but no warning or hint (P-08). The state of a device is set with its own operation (`active`, `defective`, `retired`; consumables have none). A zone with a lamp cannot be deleted (P-10); move the lamp first. Lamps recorded before the zone was required stay valid and are listed as "without zone" until the keeper assigns one.

### US-EQU-03 · Record the measured light intensity per lamp · 🟨 new

Acceptance criteria:

- Measurement log per lamp device: `{Date, Lux, Distance_cm, Method}`; one entry makes it "measured".
- The display separates **manufacturer value** and **measured** (last measurement with date); without a measurement "not measured".
- The opened lamp shows the manufacturer value, the measurement and the ceiling of its zone first, above "Zustand" and "Lichtzone"; the history, the form to measure and the manufacturer's data follow below the fields. A lamp that the light view does not know shows its values as "unbekannt" (P-08), so their rows have their place from the first paint (SG-FEED-05; owner decision 2026-12-22, issue 3119).
- If the last measurement deviates from the zone ceiling by more than a configurable share (default open, **to be set by the keeper**), "Check zone" appears.
- Fulfills FR-LIC-06.

Decisions (assumption, decided by the PO): `Date` and `Lux` are required, `Distance_cm` and `Method` are optional and read "unknown" when empty; lux 1 to 200,000, distance 1 to 1,000 cm, method up to 60 characters (starting values). The log is append-only: a wrong entry is corrected by a newer measurement. The latest measurement is the newest date. The deviation is `|last lux − zone ceiling| / zone ceiling`, below or above, as a whole percent; the share is one setting per account, 1 to 100 percent, without a default: until the keeper sets it no check runs and the view says so (P-08). `Power_W` and `Lux_Statement` (DM-EQU-02) are set with their own operation; `Lux_Statement` is the manufacturer's value and never replaces a measurement.

### US-EQU-04 · Keep operation and maintenance in view · 🟨 new

Acceptance criteria:

- Optional `In_Operation_Since` and `Check_Interval_Days` (set by the keeper).
- If an interval is set and the last check (for lamps: last measurement) is older, "Check due: <device>" appears in "Today" and as a reminder (US-MON-01).
- No lifetime or wear values without an entry; manufacturer values only as `Lifetime_Statement` with `Source`. Without an interval no due date.
- Given a device whose type runs (lamp, timer, sensor, ventilation, pump) or that already holds an operation entry, then its page shows the part "Betrieb und Wartung"; a pot or "Sonstiges" without an entry shows none (P-10, US-QS-32, issue 1961). The form is one column, the source field appears once a lifetime statement is typed, and a refused value is marked at its field (SG-FORM-01).

Decisions (assumption, decided by the PO): only a device (a record with a state) has operation data; a consumable has none. `In_Operation_Since` is a calendar date, `Check_Interval_Days` is 1 to 3,650 (starting values), `Lifetime_Statement` is free text up to 80 characters and is stored only together with its source (up to 80 characters), never alone (P-08). The keeper confirms a check with "Prüfung eintragen" (date of today in the keeper's time zone); for a lamp the last measurement counts as a check as well, the newer one wins. A check is due when the days since the last check reach the interval; before the first check the interval counts from `In_Operation_Since`, and with neither the device counts as never checked and is due (the keeper asked for checks, none happened). A `defective` or `retired` device is not reported (it needs repair or replacement, US-EQU-07). The reminder is its own occasion `equipment` ("Geräte-Prüfung") that can be switched off or paused like the others (US-MON-08).

### US-EQU-05 · Consumables and supply · 🟨 new

Acceptance criteria:

- A consumable has `Type` (`Fertilizer | Plant agent | Other`) and `Supply` (`available | low | empty`); change by tap. Substrate is in the substrate stock of US-SUB-01.
- `low`/`empty` creates an entry in "Rebuy" (US-EQU-07).
- A plant agent can be linked to `Treatment.Agent`; without a link the free text stays unchanged.
- The species' `Substrate` stays free text; optional link to a consumable.
- Given a changed supply, when it is saved, then the control shows the new level and "Rückgängig" stands for 8 s at the end of the row of "Vorrat", which writes the previous level back, and the live region says it once (US-QS-32, SG-FEED-03, P-10; owner decision 2026-12-22, issue 3119).

Decisions (assumption, decided by the PO): the consumable types are `Fertilizer` and `Plant agent`; `Other` stays a device with a state, because a generic record cannot be both. A new consumable starts `available`; a consumable recorded before has no value and reads `available`; a device has no supply. The supply changes by tap and may jump to any level. `Agent_Link` is a text of up to 80 characters that the keeper links to a plant agent; it is matched against `Treatment.Agent` case-insensitively and never changes the free text of a treatment. The entry in "Rebuy" is derived by US-EQU-07, not stored. The link from the species' `Substrate` to a consumable is open: a species is shared, equipment is private to the account (P-05), so the link needs its own decision.

The substrate model of epic SUB replaces the consumable type `Substrate` (US-SUB-01). An existing record of that type moves into the substrate stock (owner decision 2027-01-01). Supports (US-SUB-08) are equipment items. The shop links of the epics VAR, SUB and DEAL carry no affiliate parameter; FR-EQU-03 to FR-EQU-05 apply to any later partner link.

### US-EQU-06 · Assign sensors and accessories · 🟨 new

Acceptance criteria:

- Sensors are devices (`Type: Sensor`) with optional assignment to a specimen or location.
- A savings goal "sensor set" can turn into equipment on purchase (US-EQU-08).
- Raw values are not part of equipment (FR-MON-07).

Decisions (assumption, decided by the PO): a sensor sits at one specimen or at one location, never both; both empty means not assigned. Only active specimens are offered; if the specimen is archived the sensor reads as not assigned and stays listed. If a target is deleted the assignment is cleared and the sensor stays. Accessories are recorded as `Other` and need no assignment. The turn from a savings goal into equipment comes with US-EQU-08.

### US-EQU-07 · What is missing? Derive need from own data · 🟨 new

Acceptance criteria:

- Block "Missing / Rebuy": derived items, each with reason and source:
  1. Consumable or substrate component (US-SUB-01) `low`/`empty`.
  2. Zone without an active lamp device (not a daylight zone, US-LIC-06).
  3. Wish with a target zone without an active lamp device (not a daylight zone, US-LIC-06).
  4. Device `defective`/`retired` without replacement.
- Every item says what to do (P-09), without invented urgency. Purely computed (NFR-04).
- Given the needs, when the page "Bedarf" opens, then each item is one flat row: the step as its title ("Aroid-Mix nachkaufen", "Lampe für Zone 3 erfassen", "Stecklingslampe 15 W ersetzen"), one meta line with the cause ("wird knapp", "14 Pflanzen und 6 Wünsche ohne aktive Lampe", "defekt"), a chevron, and the whole row is the target: it opens the device (consumable, defective device), the page "Substrat" (substrate component, US-SUB-01) or the form "Neues Gerät" with the type Lampe and the zone preset (zone). The row shows no source line and the page no second heading (US-QS-32, F-0153).
- Given a zone, when its plants and its wishes both lack an active lamp, then they make one row, not two. A zone with no lamp and no plant or wish is no item.
- Given a light zone that the keeper marked as daylight (US-LIC-06, owner answer Q-103), when the needs are derived, then the zone raises no item: not for its plants and not for the wishes that aim at it, with or without a lamp, and a lamp of the zone stays listed. Given the keeper turns the mark off again, then the zone is a normal zone and the item appears again when it has no active lamp. A daylight zone does not change the other items: a consumable that is low and a device that is defective without replacement (a lamp of a daylight zone included) still arise.
- Given no recommendation exists, when the page opens, then it shows no section "Empfehlungen zu deinem Bedarf" (F-0154).
- Given nothing to report while the need cannot be derived (no device recorded; or no light zone; or a zone that needs a lamp and no lamp recorded), then the row reads "unbekannt", the page says in one line what is missing and offers that step ("Gerät erfassen", "Lichtzone anlegen", "Lampe erfassen"), and neither says "nichts fehlt" (P-08, P-09, US-QS-32, issue 1911). The need carries this as `missingBasis`.

Decisions (assumption, decided by the PO): the zone rule counts only zones 2 to 4 with specimens, as in US-EQU-02, and no daylight zone (owner answer Q-103, 2026-11-13; made concrete on 2026-12-19, issue 3003). A wish counts when its target zone has no active lamp, whether or not the zone holds specimens; the plants and the wishes of one zone are one item, whose cause counts both (owner decision 2026-12-19, issue 1940). The source stays in the data (reason, source and next action for the AI client and for recommendations) and is not shown in the row. A defective or retired device has a replacement when another active device of the same type exists; for a lamp the replacement must serve the same zone. Items are listed by kind in the order above and carry no priority, urgency or price (P-08). The block also appears when nothing is missing and then says so, unless the need cannot be derived (above). Showing the items in "Today" is open.

### US-EQU-08 · Take over a purchase · 🟨 new

Acceptance criteria:

- The wishlist knows wishes of type equipment; "Gekauft" opens US-EQU-01 with prefilled fields (name, product id, type, price) and writes nothing. The wish moves to "Gekauft" only when the device is saved; "Abbrechen" or closing the form leaves the wish open as it was (P-10).
- Given the device was saved but marking the wish fails, then the device stays saved, the wish stays open, and the refusal shows in place with the text of its code; the live region says that the device is saved (P-10). Given both writes worked, then the live region says it once: the device is saved and the wish is marked bought.
- Price and purchase date go, if set, into the cost view (US-EQU-09); if they are missing, nothing is invented.
- Given a wish for a substrate component, when I tap "Gekauft", then no form opens: the stock of the component is "available" (US-SUB-01).
- Given "Gekauft" is written for an open equipment wish, then the wish stores the purchase date (`bought_at`), the local calendar date of the keeper that the client sends as `on` (NFR-08), and the row under "Gekauft" shows "gekauft <Datum>" in its meta line. Given a wish that was bought before this date was stored, or bought without `on`, then `bought_at` stays empty and the row shows no date (P-08). A repeated call does not change the stored date.
- Plant and equipment wishes are counted separately; the buffer check (US-WUN-02) counts only plants.
- Given the page "Geräte-Wünsche", then a segmented control "Offen | Gekauft | Verworfen" with the count of each shows one group as a list that scrolls with the page (US-QS-15), and "Geräte-Wunsch erfassen" opens the form as a sheet; saving or "Abbrechen" returns to the wishes. Built (issue 1855): the page `/collection/equipment-wishes` with the chevron "Zurück zur Sammlung"; the form is a sheet above it (`?sheet=new-equipment-wish`). With an open wish the top bar has "+" (named "Geräte-Wunsch erfassen") and the page holds no add button; with none, only the empty state offers it (SG-LIST-02). The old address `?sheet=wishes` leads to the page.
- Given no open wish, then "Offen" shows one line "Kein offener Geräte-Wunsch." with "Geräte-Wunsch erfassen" and no second such button; "Gekauft" and "Verworfen" without a wish show one line each; the count of a group stands only in its segment (US-QS-32, issue 1942).
- Given an open wish, then it is one flat row with its name, one meta line with its type and price ("Lampe · 79,00 €"; a missing price is left out, and the product id is not shown), and "Gekauft" as its one tinted action. A tap on the row opens a sheet with all facts, an unknown one as "unbekannt" (P-08), and "Verwerfen" (SG-BTN-02, SG-LIST-03, issue 1943).
- Given a wish under "Gekauft" or "Verworfen", then its row opens no sheet, so its meta line also names a known product id and says nothing about an unknown one (P-10).
- Given "Verwerfen" is chosen, then nothing asks for a confirmation: the sheet closes and the row reads "Verworfen · Rückgängig" for 8 s. The discard is sent when this time ends or the keeper leaves the page; "Rückgängig" sends nothing. A refused discard brings the row back and shows the refusal (SG-FEED-03, Q-28, P-10). A wish that was discarded cannot be taken back later under "Verworfen": no operation reopens it yet.

Decisions (assumption, decided by the PO): an equipment wish lives in the same table as the plant wishes (`Type: equipment`) with the equipment `Type`, an optional product id and an optional planned price; it has no target zone and no difficulty. The name is unique among all wishes of the account (FR-WUN-06). It is created, bought and discarded through its own operations (`equipment_wish.*`); every plant query keeps filtering on `Type: plant`, so the candidate list, the buffer and the zone hints of the plant wishes are unchanged and the equipment wishes are counted apart. `equipment_wish.buy` sets the status `bought`, keeps the wish under "bought" (P-10) and returns the prefill (type, name, product id, price); the AI interface uses it as it is. The app does not call it when "Gekauft" is tapped: it builds the prefill from the wish row, opens the form of US-EQU-01 and writes nothing. It calls `equipment_wish.buy` for that wish once the device was saved (two writes in sequence, the second idempotent; the wish is not linked to the record). A device that was saved while the second write failed stays saved (P-10). The purchase date is not prefilled (nothing invented, P-08); the price only reaches the cost view (US-EQU-09) once the equipment is recorded. The schema change is additive (expand, migration 0061); the previous app version ignores it.

### US-EQU-09 · See costs · 🟨 new

Acceptance criteria:

- Sum of the acquisition costs per type and in total, **only** across devices with a set price.
- The display states for how many devices the price is missing ("sum over 7 of 11 devices").
- No estimate of electricity or replacement costs without input.

Decisions (assumption, decided by the PO): "devices" means every equipment record, consumables included, because each has an optional price (DM-EQU-01). The entries of the substrate stock (US-SUB-01) count too, with the type "Substrat"; with at least one of them the coverage sentence says "Einträge" instead of "Geräte", and their gaps have a row of their own ("1 Komponente ohne Preis") that opens the page "Substrat". The sum is derived on every view from the keeper's own records (`equipmentCosts`), nothing is stored, and it uses only the `Price` and never a purchase date, so no time range or depreciation is implied. Per type and in total the view shows the sum; where no record of a type has a price the sum reads "unbekannt", never 0, while a price of 0 counts as a price. The view names only what is missing (owner answer Q-101, issue 1937): a type with a gap has the line "1 von 3 ohne Preis", a complete type has no line. While a price is missing, the view shows one row "2 Geräte ohne Preis" ("1 Gerät ohne Preis" for one record). The row opens the page "Geräte" (US-QS-22) filtered to exactly those records ("Ohne Preis"). Each record opens its device page, where "Bearbeiten" records the price (US-EQU-01), and Back returns to the list. When the last price is recorded, the list says so in one line and offers "Fertig", which goes back to the costs (P-09). The row "Kosten" of the equipment shows the sum with the second line "2 ohne Preis"; it shows the sum alone when every price is known, and "unbekannt" alone when no price is known (P-08). Sums are added in whole cents (at most two decimals). A line says what is not included: electricity and replacement costs. The price of a wish (US-EQU-08) enters only once the equipment is recorded. Friends never see prices (US-EQU-12).

### US-EQU-10 · See matching recommendations · 🟨 new

Acceptance criteria:

- Recommendations appear **only in the context of a derived need** (US-EQU-07), not as an advertising block of their own, not on plant, Pokédex or swap cards.
- Every recommendation names the product (product id), **reasoning from own data** ("Lamp 3 has no active device, 4 specimens need it"), source of the product data and date.
- Every affiliate link is labeled as advertising **directly at the link** ("Advertisement · affiliate link").
- Prices only with source and retrieval date ("As of DD.MM.YYYY"); otherwise no price.
- There is always a non-commissioned path: product name and manufacturer are displayed, the keeper can buy elsewhere.
- The **order** follows the fit to the need (zone, lux, area), **not** the commission (FR-EQU-06).

Decisions (assumption, decided by the PO): the first slice is a pure function over the needs of US-EQU-07 and an operator catalog (`ProductEntry`: product id, name, manufacturer, the kinds of need it serves, fit 0 to 1, source and retrieval date, optional price with its own source and date). The catalog is empty until the operator supplies one, so nothing is recommended and nothing is invented (FR-EQU-09, P-08). An entry without source or retrieval date is dropped; a price without both is left out. The order is fit, then name; the entry has no commission field (FR-EQU-06). Every item is labeled "Empfehlung" and says the keeper may buy anywhere. This slice builds no link, so the advertising label at the link, partner configuration and click measurement wait for TE-11 (legal). `GET /equipment/recommendations` exists and answers 404 while the switch `recommendations` is off (US-DEV-06). The equipment page shows the block "Empfehlungen zu deinem Bedarf" below "Fehlt / Nachkaufen": label, reason, source with date, price only with source and date, no link; without a catalog or match it says what to do next (P-09); with the switch off the block is hidden and the route is not asked.

### US-EQU-11 · Control and understand recommendations · ⬜ new

Acceptance criteria:

- The global option "No recommendations" hides all affiliate links; equipment tracking and derived lists stay unchanged (FR-EQU-01).
- Per recommendation "Why do I see this?" and "Do not show again" (per need or product).
- The page "What is measured?" names data for recommendations and click counting (FR-EQU-08).
- The keeper can delete their recommendation data (hidden items, consents) without losing equipment.

### US-EQU-12 · Share equipment with friends (optional) · 🟨 new

Acceptance criteria:

- Sharing setting `private` (default) or `friends` per device.
- At most type, name/model, light zone level and a free-text experience note are shared. **Never** price, place of purchase, serial number, location, purchase date.
- A shared device does not appear in the feed (US-SOZ-05), only in the friend's device list (US-SOZ-07).
- Sharing triggers **no** recommendation for others; a friend never becomes the keeper's sales channel (FR-EQU-07).

Decisions (assumption, decided by the PO): the setting `private` (default) or `friends` is per piece of equipment, devices and consumables alike (substrate stock of US-SUB-01 is no equipment record and is never shared), stored on the equipment record (`shared`, `share_note`); no setting means private. The experience note is free text of 1 to 300 characters (starting value) and exists only while shared; withdrawing clears it, and a note together with `private` is refused. "Light zone level" is the lux ceiling of the lamp's zone (a number, not the zone name, which is the keeper's own); a device that is not a lamp has none. A retired device is not listed to friends; the status is not shared. Friends read through a database function that returns the whitelist only, and only while both sides of the friendship are confirmed (P-05, like US-SOZ-04); the global switch "Everything private" suspends it without deleting (P-10), ending a friendship withdraws everything at once. Withdrawing takes effect for the next retrieval; what was delivered cannot be retrieved. The devices appear only in the friend's collection page (US-SOZ-07), not in the feed (US-SOZ-05), and show no recommendation, link or price.

## Data model

### DM-EQU-01 Equipment

| Field                                                                 | Required | Meaning                                                                                                    |
| --------------------------------------------------------------------- | -------- | ---------------------------------------------------------------------------------------------------------- |
| `Type`                                                                | yes      | `Lamp \| Timer \| Sensor \| Ventilation \| Pump \| Pot \| Substrate \| Fertilizer \| Plant agent \| Other` |
| `Name`                                                                | yes      | Display name, unique                                                                                       |
| `Status`                                                              | yes      | `active \| defective \| retired` (not used for consumables)                                                |
| `Manufacturer`, `Model`                                               | no       | Free text                                                                                                  |
| `Product_Id`                                                          | no       | GTIN/EAN or manufacturer + model; **no URL**                                                               |
| `Price_EUR`, `Bought_At`, `In_Operation_Since`, `Check_Interval_Days` | no       |                                                                                                            |
| `Location`                                                            | no       | Reference to a location (US-LIC-05)                                                                        |
| `Share`                                                               | no       | `private` (default) or `friends`                                                                           |
| `Note`                                                                | no       | Free text                                                                                                  |

### DM-EQU-02 Lamp device (extension)

`Light_Zone` (required), `Power_W`, `Lux_Statement`, `Lifetime_Statement` (`{Value, Source}`), `Measurements` (`{Date, Lux, Distance_cm, Method}`).

### DM-EQU-03 Consumable (extension)

`Supply` (required), `Agent_Link` (text that occurs in `Treatment.Agent`). The type `Substrate` of DM-EQU-01 stays only for equipment wishes: substrate is recorded in the substrate stock (US-SUB-01).

### DM-EQU-04 Recommendation configuration

Per account: `Recommendations_Active` (default `true`), `Hidden`, `Click_Measurement_Consent` (date or empty). The **partner configuration** (programs, partner IDs) belongs to the operator and never to user data (FR-EQU-04).

### DM-EQU-05 Pot (extension)

`Diameter_cm` and `Height_cm` (centimeters, 1 to 300, starting value, assumption), `Material` (text up to 60 characters) and `Drainage` (`yes | no`) are optional; an unknown value reads "unbekannt" (P-08). A pot is an equipment record of type `Pot` with a `Status` (`active | defective | retired`, DM-EQU-01) and no operation data. It holds one plant at a time (US-BES-19). Shared under US-EQU-12, a pot shows only the whitelist (type, name or model, note); its size, material, drainage and location are never shared. Assumption, to confirm by the owner: US-EQU-04 counts every record with a state as a device, which would include pots; a pot carries no operation data and no check interval.

### DM-EQU-06 Pot placement (pot × plant)

| Field     | Required | Meaning                                                                                                      |
| --------- | -------- | ------------------------------------------------------------------------------------------------------------ |
| Pot       | yes      | Own equipment record of type `Pot` (DM-EQU-05)                                                               |
| Plant     | yes      | Own specimen (DM-BES-02)                                                                                     |
| Placed on | yes      | Local calendar day the plant went into the pot, usually the day of a repot (US-BES-19, NFR-08)               |
| Left on   | no       | Local calendar day the plant left the pot; empty = the plant is in it now. Placements stay as history (P-10) |

A pot has at most one open placement and a plant at most one. A pot is free when it is `active` and has no open placement of a plant that is not archived, so archiving a plant frees its pot without a write (US-BES-19).

## Requirements

| ID        | Requirement                                                                                                                                                                                                                          | Status |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------ |
| FR-EQU-01 | Equipment tracking is independent of recommendations: all stories except US-EQU-10/11 work without partner integration.                                                                                                              | ⬜     |
| FR-EQU-02 | Equipment data belongs to the account. Friends see it only after sharing (US-EQU-12).                                                                                                                                                | ⬜     |
| FR-EQU-03 | **Product id instead of URL:** what is stored is _what_ the product is. Affiliate URLs arise only at display time from product id + partner configuration. A program change changes no record.                                       | ⬜     |
| FR-EQU-04 | Partner IDs live with the operator, never in user data, never in the export. Link generation is a pure function with tests.                                                                                                          | ⬜     |
| FR-EQU-05 | **Labeling duty:** every affiliate link is labeled as advertising. Obligations from the partner program and law (DE/EU: advertising labeling, privacy) are to be checked **before** stage 2; this document replaces no legal review. | ⬜     |
| FR-EQU-06 | **Need before commission:** selection and order follow the fit, never the commission level. Test: a changed commission table does not change the order.                                                                              | ⬜     |
| FR-EQU-07 | **No recommendations in sensitive contexts:** no links on plant agents against pests/diseases (approval, health), none in friend views, in the Pokédex or in swap offers.                                                            | ⬜     |
| FR-EQU-08 | **Data minimization:** collection data (plants, locations, measurements, photos) never goes to partners. Click measurement only aggregated and only with consent.                                                                    | ⬜     |
| FR-EQU-09 | **No invented product data:** names, prices, availability come from a citable source with retrieval date. The AI may **research and suggest** products, but writes them only after confirmation and with a source (US-KI-05).        | ⬜     |
| FR-EQU-10 | **Lock no function behind recommendations:** no purchase obligation, no dark pattern, no restriction of tracking under "No recommendations".                                                                                         | ⬜     |
