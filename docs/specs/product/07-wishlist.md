# 07 – Epic WUN: Wishlist and Acquisition Planning

Goal: new plants are acquired where the light system has room, and the candidate list does not run empty unnoticed.

Prototype reference: epic WUN. Differences: a purchase leads, guided, to the plant (solves B-09), images are saved locally instead of hotlinked, equipment candidates are added (epic EQU).

Note (US-QS-14): the wishlist is shown as the view "Wunschliste" of the destination "Sammlung"; the former destination "Wunschliste" no longer exists and its address leads there.

## User stories

### US-WUN-01 · See candidates prioritized by space need · 🟨 (prototype ✅)

Acceptance criteria:

- Open candidates (`Status: Wishlist`) are shown, sorted ascending by the stock of the respective target light zone (specimen count, zones 2–4; unknown zone last).
- Per candidate: photo with source, "German (name)", target zone with current stock ("— N plants"), difficulty, reasoning, actions.
- Without open candidates: "No open candidates in the wishlist."
- Recording a wish: the main way is picking the species from the catalog, as with the first plant (US-ONB-01); the pick fills the Latin and the German name. The free fields (Latin name, German name, target zone, difficulty, reasoning, picture, source) stay as the fallback below "Mehr Angaben", which opens by itself when a field is refused (assumption, decided by the PO, revisable, #902).

State of implementation: partly done. The tab "Wunschliste" (`GET /wishes/candidates`) lists the open plant wishes (`status = wishlist`) sorted ascending by the specimen count of the target light zone (the same count as the light distribution, US-LIC-02: zones 2–4, `isActive`; ties by zone order, then name); a wish without a zone 2–4 comes last and says so. Each card shows the picture address as an explicit link "Bild ansehen (öffnet extern)" with its source next to it, "German (name)", "zone — N plants", difficulty (Easy/Medium/Hard), reasoning and why it stands there; the list says what to do next (P-09). Unknown values read "unbekannt" (P-08); nothing is compared with an average. A wish is recorded through the validating operation `wish.create` (name required, case-insensitive unique per account, picture only with source, zone only of the own account). Privacy decision: a keeper-typed address is never loaded by a viewer's browser (IP address, user agent, referrer; P-05); only an https address without credentials is accepted and it is a link the viewer follows on purpose (`rel="noopener noreferrer"`, no referrer). Since US-WUN-04 a Wikimedia Commons image can be stored locally with source and license; the card then shows that copy (fetched with the token, alternative text, "Quelle: …" and "Lizenz: …", unknown license reads "unbekannt") instead of the link. A wish whose target zone is not among zones 2–4 (for example cutting light) is kept, does not count and says so (FR-WUN-03); such wishes are listed in the hint section "Wünsche ohne passende Zone" (assumption, decided by the PO): each with name, its zone ("unbekannt" if there is none, P-08), a short reason (cutting light is no target for adult plants; no zone entered) and the next action (check the zone, or take the wish off the list through "Verwerfen"); nothing is removed or changed automatically (P-10). The cutting light zone is named through the optional port method `ZoneStockSource.uncounted`; the account's zones are only zone 1 (cutting light) and the counted zones 2 and up, so no other outside zone exists. Missing: the species link and the discover source of DM-WUN-01 follow with their stories (the specimen link exists since US-WUN-05).

Repair of duplicate names (FR-WUN-06, migration 0020, issue 303): names are unique per account after folding diacritics, letter case and white space. Wishes that existed before the migration and collide only after folding were kept unchanged (nothing is deleted or renamed, P-10), but are exempt from the new rule (`name_key is null`); the migration only reported them as a warning in its output. The wishlist now shows them: above the candidates a hint says that these open wishes have the same name as another wish ("Diese Wünsche heißen gleich wie ein anderer: umbenennen oder zusammenführen"), lists each of them and offers two validating actions per wish: rename (the new name is checked like a new wish, so the wish gets its key and leaves the exempt group; a name that is taken still is refused with `wish.name_taken`) and delete (merge: the keeper keeps the other wish; asked for confirmation first, P-10). Both operations work only on wishes of the own account that still have no key; any other wish is refused with `wish.not_duplicate`, a foreign or unknown wish with `wish.not_found` (P-04). Without such wishes the hint does not appear.

### US-WUN-02 · Be warned before the list is empty · 🟨 (prototype ✅)

Acceptance criteria:

- Per zone 2–4 there should be at least **2** <!-- const: REPLENISH_BUFFER_LIMITS.default --> open candidates (buffer, adjustable).
- If a zone falls below the buffer, a warning appears "Replenishment needed: <zone> (N open candidates)" with the actions "Discover for <zone>" (US-ENT-07) and "Fetch suggestions" (US-WUN-04).
- The warning can come as a reminder (US-MON-01).

State of implementation: partly done. `GET /wishes/candidates` returns `replenishment` and the wishlist tab shows it above the list: every zone 2 to 4 with fewer open candidates (`status = wishlist`, target zone = that zone) than the buffer gets the line "<zone> braucht Nachschub (N offene Kandidaten).", plus a next action that points to the form "Wunsch erfassen" (P-09). Wishes without a zone 2 to 4 count towards no zone (FR-WUN-03). Derived live, nothing stored (P-01). Assumption, decided by the PO: the buffer is an account setting next to the others of US-ACC-02 (the page "Konto", the same operation `account.update_profile`): whole number 0 to 10, 2 until changed (`REPLENISH_BUFFER_LIMITS`, column `account_data.replenish_buffer`), 0 switches the warning off. The wishlist warning and the Today list (US-QS-04) read it on every request through `ZoneStockSource.buffer`, so a change counts at once. Missing: the actions "Discover for <zone>" (US-ENT-07) and "Fetch suggestions" (US-WUN-04), which do not exist yet and are therefore not shown (`actions` in the answer says so); the reminder (US-MON-01).

### US-WUN-03 · Record a purchase · 🟨 (prototype ✅)

Acceptance criteria:

- "Bought" sets `Status: Bought` and hides the candidate from the list, but it stays in the history.
- The guided path to the plant follows (US-WUN-05).

Decision (assumption, decided by the orchestrator while the owner was away, 2026-11-30, issue 2437, rank 7 of the UX benchmark `docs/records/spikes/2026-11-22-ux-benchmark/`; to confirm): a bought or discarded plant wish can become open again. Nothing is lost when the keeper chose "Gekauft" or "Verwerfen" by mistake (P-10). The way back is not offered to the AI client; `12-ai-assistant.md` does not change.

- Given a discarded plant wish of my account, when I choose "Wieder offen" on its row in "Verworfen", then the validating operation `wish.reopen` (owner only, `Idempotency-Key`) sets it to `Status: Wishlist`. The wish leaves "Verworfen" and is back in the candidate list (FR-WUN-02). It keeps all its other fields (P-10).
- Given a bought plant wish without a specimen, when I choose "Wieder offen" on its row in "Gekauft", then `wish.reopen` sets it to `Status: Wishlist`. The wish leaves "Gekauft" and is back in the candidate list.
- Given "Wieder offen", then the app asks for no confirmation, because "Gekauft" or "Verwerfen" undoes it. The answer says what happened and where the wish is now: on the wishlist (P-09, P-10).
- Given a bought wish that is linked to a specimen, when I choose "Wieder offen", then the operation refuses with `wish.has_specimen` (409) and changes nothing. The page shows its German text: the wish stays bought, and the plant stays in the collection. The plant exists, so an open wish would contradict it. The page does not offer the button on such a row, because a button that always fails says nothing about what to do next (P-09); the refusal protects a stale page and the API.
- Given an open wish, when `wish.reopen` runs, then it answers with `changed: false` and "already open", without an error, and writes nothing. Two calls at the same moment give the same result (idempotent).
- Given a repeated request with the same `Idempotency-Key`, then the same answer comes back and nothing is written again.
- Given a wish of another account or an unknown id, when `wish.reopen` runs, then it refuses with `wish.not_found`, exactly as for an unknown wish (P-04).
- Given a discarded wish from a "No" in Discover that is open again, then "Rückgängig" in Discover refuses it with `discover.undo_changed`, as for every changed wish (US-ENT-04).
- Given the mode "Wunschliste" (and the page on its own), then its bar carries the two trailing actions of SG-HEAD-05: a "+" named "Wunsch erfassen" that opens the form as a layer (`?sheet=new-wish`), and one menu "Mehr" with "Gekauft" and "Verworfen". Both entries stay in the menu while their list is empty. The content no longer holds "Wunsch erfassen", "Gekauft" or "Verworfen" as buttons; the empty state still names "Wunsch erfassen" as its next action (US-QS-22, P-09).

State of implementation: partly done (both original criteria are met, "Wieder offen" and the bar are built (issue 2437), the guided path to the plant is US-WUN-05; the manual test protocol is missing). Every open candidate has the action "Gekauft". It runs the validating operation `wish.buy` (owner only, `Idempotency-Key`), which sets an open wish (`Status: Wishlist`) to `Bought` in one step; the wish leaves the candidate list (FR-WUN-02) but is never deleted and appears in the history, the section "Gekauft" below the list (bought wishes by name; readable on its own, without the page). The confirmation says what happened and what to do next: create the plant as a specimen (P-09, P-10). Decisions: buying a wish that is already bought changes nothing and answers with "already bought" instead of an error (idempotent, also for two calls at the same moment); only an open wish can be bought, a discarded wish is refused (`wish.not_open`) and stays discarded; a wish of another account is answered exactly like an unknown one (`wish.not_found`, P-04). The confirmation offers "Exemplar anlegen", the guided path from the purchase to the specimen (US-WUN-05). Not built: a purchase date (no date is invented, P-08; US-WUN-05 explains why it stays open). "Wieder offen" (issue 2437): the validating operation `wish.reopen` (`POST /wishes/:id/reopen`, owner only, `Idempotency-Key`, no body) sets a discarded wish, or a bought wish without a specimen, back to `Status: Wishlist` in one statement; every other field stays (P-10), the answer says "„<title>“ ist wieder offen und steht auf der Wunschliste." and what to do next, and no confirmation is asked. An open wish answers `changed: false` ("schon offen") and writes nothing, also for two calls at the same moment; a bought wish with a specimen is refused with `wish.has_specimen` (409, German text in `ERROR_TEXTS`) and stays bought; an unknown wish or one of another account is `wish.not_found` (P-04). It is not an AI operation. Each row of the layers "Gekauft" and "Verworfen" has the button "Wieder offen" (accessible name "Wieder offen: <title>", 48 px, tinted; plain beside "Pflanze anlegen"); a bought row with a specimen has none and says "Gekauft → Pflanze angelegt". The answer shows in the layer, because the page behind is covered, and the wish is in the candidate list again. A Discover "No" that was reopened is a changed wish: `discover.undo` refuses it with `discover.undo_changed`. The bar (SG-HEAD-05): "Wunsch erfassen" is the "+" and "Gekauft" and "Verworfen" are the entries of the menu "Mehr", in the top bar below `md` and in the heading row of the Sammlung from `md`; the content keeps only the button of the hints (with its count). The "+" and "Mehr" wait inactive while the list loads, because their layers are part of the loaded page (SG-BTN-05). An empty list of bought or discarded wishes says so in its layer with what to do next (P-09), and the empty candidate list names "Wunsch erfassen" (the plus) in its text. Tests: `wish.reopen` in core (`reopen.test.ts`), db (`wishes.test.ts`), API (`wishlist.test.ts`) and web (`actions.test.tsx`, `wishlist-page.bar.test.tsx`, `collection-area.test.tsx`); not checked yet: the layout in a real browser (`make one-screen`) and a manual test protocol.

### US-WUN-04 · Have new candidates researched · 🟨 (prototype ✅)

As a **plant keeper** I want suggestions that fit the zone.

Acceptance criteria:

- Request: target zone, number, exclusion (stock and existing candidates are excluded automatically).
- The keeper's AI client delivers drafts via US-KI-05 (path A) or a task (US-KI-08) where the botanical light demand **fits** the zone (not merely tolerates it), with a short reasoning (CAM, origin, leaf morphology).
- Image and image source are checked for reachability and license, not guessed; images are saved with source.
- Suggestions appear as a draft; the keeper accepts or discards them one by one.

State of implementation: partly done, the image half. A wish keeps its image only as a Wikimedia Commons address (file page `commons.wikimedia.org/wiki/File:…` or the upload address); "Bild sichern" on a candidate runs the validating operation `wish.store_image` (`POST /wishes/:id/image`, owner only, `Idempotency-Key`): the file is looked up at the Commons API through the source client (TE-09, new source `commons`), reachability and license are checked, not guessed, and only licenses that allow storing are used (assumption, decided by the PO: public domain, CC0, CC BY, CC BY-SA; no NC, no ND, none stated means refused). The original is downloaded from `upload.wikimedia.org` only (https, no redirect, size and time limit), processed by the media pipeline (TE-05: WebP, at most 1600 px, no metadata; issue 1289) and stored under the account; the original is never kept. The wish records the verified source (author and file page) and the license; `wish.image_source_unsupported` (any other address or host, 422), `wish.image_not_found` (404) and `wish.image_license_unsupported` (422) refuse with a German text and store nothing; an image that is stored already is kept. Without storage or sources the route answers 502 `media.storage_unavailable`. The copy is private (P-05): `GET /wishes/:id/image` serves it to the owner only, the candidate list carries just a flag `stored` and never the object name, and the web fetches it with the token (never a foreign address in the browser). Column `wish.image_object` (migration 0042). Missing: the request with target zone and number, the AI client's drafts (US-KI-05 path A, US-KI-08 task) with the reasoning, and accepting or discarding drafts one by one; so there is no automatic suggestion yet, and images of other sources (Wikipedia thumbnails, GBIF) are not stored because they are not accepted (every image needs a verified origin and license).

### US-WUN-05 · Get from purchase to plant · 🟨 (prototype 🟡)

As a **plant keeper** I want as few steps as possible from purchase to specimen.

Acceptance criteria:

- After "Bought", creating a specimen opens with the species preselected (from the catalog; if it is missing, US-BES-01 starts with the name).
- The wishlist entry is linked to the specimen ("bought → specimen").
- Price and purchase date go, if recorded, to the finances/cost view (US-EQU-09); if they are missing, nothing is invented.
- `Discarded` can be set by an action.

State of implementation: partly done. The way from purchase to plant (the tab "Wunschliste", wired by the app because `wishlist`, `catalog` and `collection` do not know each other, ADR 0003): after "Gekauft" the confirmation offers "Exemplar anlegen"; the same action stands next to every bought wish that has no specimen yet, so the path is never lost. The wish name is searched in the catalog (`GET /species?q=`); a species whose Latin name equals it (ignoring case and spacing, nothing guessed, P-08) opens the creation form with that species preselected (US-BES-02). If the catalog has no such species, the catalog search opens with the wish name already typed and says so (US-BES-01 then proposes the species with that name). While the keeper is on this way a banner says that the specimen is created for the wish and offers "Verknüpfung abbrechen"; leaving the species and collection pages drops the link, so an unrelated specimen is never linked. When the specimen exists the app calls the validating operation `wish.link_specimen` (`POST /wishes/:id/specimen`, owner only, `Idempotency-Key`): only a bought wish is linked (`wish.not_bought`), a wish keeps its first specimen and a specimen belongs to one wish (`wish.already_linked`), linking the same pair again changes nothing, a wish or specimen of another account looks unknown (`wish.not_found`, `specimen.not_found`, P-04; the specimen must belong to the same account by a composite foreign key, migration 0024). The bought list then reads "Gekauft → Exemplar angelegt". If the link fails after the specimen was created, the page says so with the German text of the code and offers "Erneut verknüpfen" (the specimen stays, P-10). "Verwerfen" on every open candidate asks first, then runs the validating operation `wish.discard` (`POST /wishes/:id/discard`, owner only, `Idempotency-Key`): an open wish becomes `Discarded`, leaves the candidate list, is kept and listed in the new section "Verworfen" (`GET /wishes/discarded`, P-10); discarding again changes nothing, a bought wish is refused (`wish.already_bought`) and stays bought. Gaps: the third criterion cannot be met yet: a wish has no price or purchase date field and the cost view (US-EQU-09) does not exist, so nothing is handed over and nothing is invented (P-08; the specimen's catch date stays today unless the keeper changes it, FR-BES-04); the species link of DM-WUN-01 (`Species?`) is not stored on the wish, the specimen link carries it; the way back from `Discarded` is "Wieder offen" (US-WUN-03, issue 2437); there is no manual test protocol yet.

### US-WUN-06 · See a small sharp picture and open it large · ✅ new

As a **plant keeper** I want a sharp small picture on the wish card that I can open large, so the card stays light and I can still look at the plant.

Decision (owner, 2026-11-06, issue 1419): the card shows a small picture next to the text instead of a full-width one, and a tap opens it large. No larger stored variant and no backfill: the 256 px thumbnail and the stored full copy (up to 1600 px) stay as they are.

Acceptance criteria:

- Given a wish with a stored picture, then its card shows the picture next to the text, about 128 CSS px wide (starting value, assumption), so the 256 px thumbnail stays sharp, with its source and license still shown (US-WUN-04).
- Given the small picture, when I choose it, then the picture opens large, and only then is the full copy loaded; the card itself never loads it (NFR-12).
- Given the large view, when the full copy is loading or fails, then it says so, with the error text on a failure (P-10).
- Given the large view, when I press Escape or choose the close button, then it closes and the focus returns to the picture; the small picture opens by keyboard and has a name that says what it does.
- Given a wish without a stored picture, then the card shows what it showed before ("Kein Bild", or the external link with "Bild sichern"), and nothing opens large (P-05, P-08).

State of implementation: done in code and unit tests. The card (`CandidateCard` in `candidate-card/candidate-card.tsx`) puts a stored picture next to the title in a 128 px box (starting value, assumption), with its source and license below the row; the small picture is a button named "Bild von … groß anzeigen". A tap opens `LargePicture` (`candidate-card/large-picture/large-picture.tsx`, `ResponsiveModal`), which asks for the full copy only then (no size, NFR-12) and shows its loading text or the error text of its code. Escape, the close button and the return of the focus to the picture are tested in jsdom (the phone sheet also returns the focus through Vaul). Not checked yet: the layout at 360 px in a real browser, the one-screen gate and a manual test protocol.

## Data model

### DM-WUN-01 Wish

`Name`, `German`, `Species?` (reference into the catalog), `Target_Light_Zone`, `Difficulty` (number 1–3), `Reasoning`, `Image`, `Image_Source`, `License`, `Type` (`Plant` | `Equipment`), `Status` (`Wishlist` | `Bought` | `Discarded`), `Specimen?` (reference after purchase), `Source` and `Decided_At` (DM-ENT-02).

A wish of type `Plant` can carry the optional flag `Visible_To_Friends` (default no, DM-TAU-02) so that friends' swipe matching can show "fits both ways" (US-TAU-05); without it the wishlist stays private (FR-WUN-07). Friends' open offers that match a wish are shown as cards in epic TAU (`21-swipe-matching.md`).

A wish can carry a match scope for shop offers (DM-DEAL-04, epic DEAL). A wish for an empty substrate component is an equipment wish (US-SUB-01). Wishes of variegated cultivars point to their own catalog entry (US-VAR-01).

New wishes also arise via yes/no in Discover (`17-Discover.md`); `Discarded` is a decision of its own there and a learning signal (US-ENT-05).

## Requirements

| ID        | Requirement                                                                                                                                                                                         | Status |
| --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| FR-WUN-01 | Wishes have a fixed format per DM-WUN-01.                                                                                                                                                           | ⬜     |
| FR-WUN-02 | Only `Status = Wishlist` counts as "open".                                                                                                                                                          | ⬜     |
| FR-WUN-03 | The target zone must be a zone 2–4 of the account, otherwise the wish is not considered in counting and buffer and appears in "Hints" (P-10).                                                       | ✅     |
| FR-WUN-04 | `Difficulty` is the same number 1–3 everywhere (solves B-05).                                                                                                                                       | ⬜     |
| FR-WUN-05 | Wishlist and Pokédex are **linked**: a wish with a species shows whether the species is still missing (new compared to the prototype, solves B-09).                                                 | ⬜     |
| FR-WUN-06 | Duplicate names are rejected on creation, regardless of letter case and diacritics ("Café" equals "Cafe"); status changes address via id. Older duplicates are shown and can be renamed or deleted. | ✅     |
| FR-WUN-07 | The wishlist is private. Visible only through sharing by the keeper; swap offers from friends that concern a wished species appear as a hint (US-SOZ-09), without disclosing the list.              | ⬜     |
