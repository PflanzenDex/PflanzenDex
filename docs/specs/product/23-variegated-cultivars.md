# 23 – Epic VAR: Variegated Cultivars

Goal: a variegated cultivar is a thing of its own. The keeper finds it under any trade name, collects and wishes for it like a species, sees how stable its variegation is and what it costs, and is warned early when the variegation is being lost. Every fact and every price shows its source and date, or "unbekannt".

Prototype reference: none. Owner interview 2026-11-05, issues #1344 to #1347 and #1349. Builds on BES (catalog, review US-BES-10, corrections US-BES-14 and US-BES-16, provenance DM-BES-06), POK (cultivar chip US-POK-06, changed for variegated cultivars by this epic), WAC (history and photos US-WAC-05, photo assessment US-WAC-06), WUN (wishes, US-WUN-01), EQU (no invented product data FR-EQU-09), KI (research US-KI-05, photo assessment US-KI-04), the switches of P-12 (US-ONB-09) and the operator's feature switch `ai` (US-DEV-06). The research stories depend on the open decision E-19.

Delimitation from POK-06: an ordinary cultivar stays a chip on the species card. Only a variegated cultivar becomes its own catalog entry (scope, see assumptions). The cultivar entry is linked to its species; the species keeps its own entry and its own review.

Delimitation from BES: a cultivar entry is a proposal and a review like a species (US-BES-10). It never changes the species, and a merge never deletes a species.

Delimitation from DEAL: the prices here are researched on demand for one cultivar and show dated examples. Offers that shops and keepers report (epic DEAL) are a different thing and never fill this price list.

Delimitation from WAC: variegation events sit beside the growth course. They never change a growth measurement, and no growth value is derived from them (P-08).

## Problem

1. **Trade names do not find the plant.** One line is sold as 'Thai Constellation', 'White Monster' or 'Albo Borsigiana' ('White Tiger'). A search for one of these names finds nothing or the wrong entry.
2. **The risk is invisible before buying.** A variegated line can revert to green or go all white. The keeper cannot see whether a line is stable, a natural mutation or a bred line, or whether nobody has said so.
3. **Prices per size class are unknown.** Before buying, nothing shows what a rooted baby, a juvenile or an adult plant of the line costs.
4. **Variegation loss goes unnoticed.** Leaves that turn green or white are not recorded next to the growth course, so the loss cannot be read or acted on in time.
5. **The same line exists twice.** Two catalog entries under two names split the collection, the wishes and the Pokédex.

## Terms

| Term                   | Meaning                                                                                                                                                                              |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Variegated cultivar    | Named cultivar with variegated leaves that is its own shared catalog entry, linked to its species (US-VAR-01).                                                                       |
| Trade name (alias)     | A name under which a shop sells the line. Searchable on its entry and shown as "auch verkauft als …" (US-VAR-01).                                                                    |
| Variegation fact       | One sourced statement about a cultivar: stability, origin, type or pattern (US-VAR-04). Without a source it shows "unbekannt".                                                       |
| Stability              | The risks named in the sources: `stable`, `reverts to green`, `goes all white`. A line can carry both risks; a fact then lists both.                                                 |
| Origin                 | `natural mutation`, `bred` or `tissue-culture line`.                                                                                                                                 |
| Type and pattern       | Type is `chimera` or `genetic`. The pattern (for example sectoral, marginal, marbled) is a separate fact (US-VAR-04).                                                                |
| Variegation event      | A logged change or leaf of a variegated specimen: reverted green leaf, all-white leaf, half-moon leaf, cut back to a node, variegated leaf (a normal, good leaf) (US-VAR-07).        |
| Reversion              | Green leaves where the line should be variegated. The warning counts uninterrupted green leaves; any other event restarts the count (US-VAR-08).                                     |
| Size class             | Fixed class of a shop listing: `tissue culture` (jar or plug), `baby` (rooted cutting, 1 to 3 leaves), `juvenile`, `adult`. A listing without a class shows "unbekannt" (US-VAR-06). |
| Shop price             | Price of one listing: shop, size class, price in EUR incl. VAT, retrieval date and link. A dated example, never "the price".                                                         |
| Marketplace            | A private sellers' platform (eBay, Kleinanzeigen). Its prices are always labelled as marketplace offers.                                                                             |
| Research (variegation) | AI research of facts or prices, started by a keeper with an own AI key and only on request. It stores only what has a source and a date (FR-VAR-04).                                 |

## User stories

### US-VAR-01 · Find a variegated cultivar by any trade name · 🟨 new

Issue #1344. As a **plant keeper** I want to find a variegated cultivar under any trade name, so that I find the one entry and not several.

Acceptance criteria:

- Given a variegated cultivar entry with its trade names, when I search for any of them, then I find the one entry, and the entry shows the trade name that matched ("auch verkauft als …").
- Given a name is compared, then case and diacritics are folded as in the duplicate check of US-WUN-01 (FR-WUN-06).
- Given the entry is shown, then it names its species (linked) and the cultivar in the form `Monstera deliciosa 'Thai Constellation'`; the species name is the first two words of the Latin name (US-POK-06).
- Given a keeper proposes an alias that another entry already holds, then the proposal is shown to the reviewer as a duplicate hint (US-BES-10) and nothing changes until the review.
- Given a search without a hit, then the view says "Nicht im Katalog" and offers to propose the cultivar (P-09).
- Given a new cultivar from a keeper, then it enters the catalog as a proposal (like US-BES-01) and becomes visible to everyone only after a reviewer approves it (FR-BES-11).
- Given a well-documented variegated cultivar, then the operator adds it with a catalog seed as an approved operator batch (FR-BES-28; owner decision 2026-12-17, issue 2967). The fill job of US-BES-12 does not create cultivars.

Acceptance criteria for a trade name proposed for an existing cultivar entry (issue 3440):

- Given an approved cultivar entry, when a keeper proposes a trade name with a reason (a source is optional), then the proposal is stored as an open correction, and no name or value of the entry or its species changes.
- Given a proposal without a trade name, with a trade name of more than 160 characters, or with a name that has no letter or digit, then it is refused and nothing is stored.
- Given a plain species entry without a cultivar, then no trade name can be proposed for it.
- Given the entry already holds the name, as its name or as a trade name, then the proposal is refused as no change and nothing is stored.
- Given an open proposal of the same entry for the same name (folded as in US-WUN-01), when another keeper proposes it, then the keeper is pointed to the open proposal and nothing is stored twice.
- Given a reviewer opens the review of the proposal, then it names the other approved entries that hold the name, with their Latin names (duplicate hint, US-BES-10).
- Given a reviewer accepts the proposal and no other approved entry holds the name, then the name becomes a trade name of the entry, with no catalog version and no account or keeper name stored with it (FR-BES-21).
- Given another approved entry holds the name when the reviewer accepts, also when it was added in the meantime, then the accept is refused, the proposal stays open and nothing changes.
- Given only a pending or a rejected entry holds the name when the reviewer accepts, then the accept goes through: a pending or rejected entry holds no name (US-VAR-01, security review of issue 3440).
- Given a reviewer rejects the proposal with a reason, then the entry stays unchanged and the keeper sees the reason (P-10).
- Given the entry is merged into another entry (US-VAR-03), then an open trade-name proposal moves to the remaining entry. A duplicate open proposal, or a name the remaining entry already holds, is refused with the merge's reason.
- Given a keeper's proposal is merged into an approved entry (US-BES-10), then its trade names move to that entry with their sources, and the proposal keeps none (issue 3483).
- Given a keeper erases the account or exports its data, then the keeper's trade-name proposals are erased or exported with the rest of the account, and an accepted trade name stays on the entry without a link to the keeper (P-04, P-05).
- Given a cultivar entry with trade names from different sources, then the species page shows the source of each trade name; a name without a stored source shows "unbekannt" when other names have one (P-08).
- Given an entry with trade names whose approval was taken back or whose proposal was rejected, when its creator proposes it again, then its trade names and their sources stay on the entry (P-10; issues 3443 and 3462).
- Given its creator proposes the entry again under another Latin name, then its trade names stay on the entry and their sources are cleared, because the sources belong to the earlier name (owner decision 2027-01-01, issue 3484). The history keeps the sources. A quote or a case change of the Latin name is no rename: the sources stay. Names are compared by their name key.
- Given a reviewer opens a renamed proposal, then it shows each trade name with the source it still has, and names the Latin name the trade name was listed under before the rename (issue 3484).
- Given an approved entry of my own without a species epithet, then its hint says that the entry is approved and does not say that it counts in the Pokédex (owner decision 2026-12-31, line "Decided" below).

**Decided** (owner decision 2026-12-31): a hybrid cultivar, or a cultivar whose species is unknown, such as `Philodendron 'Pink Princess'`, has no species row. It is approved as its own entry and counts for no species in the Pokédex. The seed format writes it as a cultivar row with `species: null` and the Latin name `Genus 'Cultivar'`. It links to the approved entry of its genus alone when the catalog holds one, else to no entry (`parentAmong` on approval, `findGenusEntry` in the seed runner). The seeds add no genus entries.

**Data model of the cultivar entry** (owner decision 2026-12-17, issue 2967; DM-VAR-01, FR-BES-29). This part is built first; the views of the other VAR stories are not part of it.

- Given a cultivar entry, then its entry kind is `cultivar`, it links to exactly one approved species entry, and its name key is the name key of its whole Latin name, cultivar included.
- Given `Monstera deliciosa` and `Monstera deliciosa 'Albo Variegata'`, then they are two catalog entries. The cultivar entry links to the species entry and shows its family; it holds no family and no GBIF accepted key of its own.
- Given a cultivar entry with trade names, when a keeper searches the catalog for one of them, then the search finds the cultivar entry and names the trade name that matched.
- Given a trade name that another entry already holds as a name or a trade name, when a seed adds it, then the runner does not store it on the second entry and its report names the entry that holds it.
- Given a cultivar entry whose species is a synonym in the seed, then the link points to the accepted species.
- Given a cultivar entry whose seed cites a patent, a register, a garden, a university extension, a society or a trade listing (ADR 0026 item 7, issue 3439), then each trade name is stored with the source that states it, its link and its day; a trade listing proves only that the name is in use.

### US-VAR-02 · Catch a cultivar and see its species as caught · ✅ new

Issue #1344. As a **plant keeper** I want a variegated cultivar I own to count as its species and to have its own card, so that the Pokédex shows both.

Acceptance criteria:

- Given I have an active specimen of 'Thai Constellation', when I open the Pokédex, then Monstera deliciosa and the cultivar both show as caught; the cultivar is an extra card under its species (US-POK-01).
- Given a specimen that refers to a cultivar entry, when the caught status is derived, then the specimen counts for the cultivar entry and for its linked species. Nothing is stored for it; the status is derived live (data model, owner decision 2026-12-17, issue 2967).
- Given the cultivar entry is merged into another entry (US-VAR-03), then the caught status and the card follow the remaining entry; nothing is lost (P-10).
- Given a specimen of the species carries the cultivar only as a chip (no cultivar entry yet), then it counts for the species as today (US-POK-06) and the chip stays.
- Assumption: the cultivar card does not change the species count of the Pokédex; the owner decided the card, not the counting.

### US-VAR-03 · Merge two entries of one line · 🟨 new

Issue #1344. As a **reviewer** I want to merge two entries of the same line, so that specimens, wishes and names point to one entry.

Acceptance criteria:

- Given two approved cultivar entries for the same line, when a reviewer merges them, then specimens, wishes and trade names of both point to the remaining entry (US-BES-10).
- Given I chose both entries, when the preview shows, then it names both entries and the kinds that move: all plants, care profiles and wishes of the merged entry. It shows no account, plant, marker or text of a wish, and no count (P-05). The answer of the merge holds no count either. I confirm in a second step. The merge is final: there is no undo.
- Given an account without the reviewer or operator role, or an AI connection, when it asks for a preview or a merge, then it is refused (FR-VAR-04).
- Given the two entries link to different species, then the merge is refused. Given only the merged entry links to a species, then the merge is refused and the text says to merge the other way round. These merges are allowed: the same species, no species on both, or a species on the remaining entry only.
- Given one keeper has plants of both entries, then all plants stay, and the plants of the remaining entry are not renamed. A moved plant whose marker is taken gets a distinct marker (US-BES-03): `1` becomes `1 2`. A moved plant without a marker keeps none, unless the keeper has another active plant of the remaining entry. Then it gets the marker "Klammer".
- Given a wish carries the Latin or German name of the merged entry, then it takes the name of the remaining entry. Given the keeper has an open wish for the remaining entry already, then both wishes stay as they are and nothing is deleted. Given the new name is longer than a wish may hold, then the wish stays as it is and the merge still happens.
- Given a merge, then the name of the merged entry and its trade names become aliases of the remaining entry. A search for any of them finds it (P-10). A later merge of the remaining entry takes all former names with it.
- Given a merge, then the page of the cultivar and the page of the plant say "Früher als <old name> geführt". No push is sent and nothing shows on "Heute".
- Given anyone opens the address of the merged entry, then the app shows the remaining entry (P-10).
- Given the two entries hold facts or prices, then all of them are kept with their sources and dates. A conflicting fact becomes a correction for the review and is not overwritten (FR-BES-19). This criterion waits for US-VAR-04 to US-VAR-06: no entry holds a fact or a price yet.
- Given a merge is refused or fails, then nothing has been moved (all or nothing).
- Given a reviewer merges a proposal into an entry that another reviewer merges away at the same moment, then the merge of the proposal is refused and moves nothing (US-BES-10).
- Given the remaining entry was taken back and its proposer deleted the account, when the proposer of the merged entry deletes the account too, then the erasure succeeds and no other keeper loses a row (US-ACC-04).
- Given approved cultivar entries link to a species, when the operator withdraws the approval of that species, then the withdrawal is refused and the text names their number (US-BES-10).

**Decided** (owner decisions 2026-12-31):

1. There is no undo. The reviewer sees both entries and what moves, then confirms.
2. A keeper with colliding markers is no reason to stop. The moved plant gets a distinct marker and all plants stay.
3. A wish with the name of the merged entry takes the name of the remaining entry. A keeper who has both wishes keeps both.
4. Entries of different species cannot be merged. A merged entry with a species cannot move into an entry without one.
5. The pages of the cultivar and of the plant name the former entry for good. There is no push and no item on "Heute".
6. A species approval cannot be withdrawn while approved cultivar entries link to it.
7. Only cultivar entries merge here. The merge of two approved species is issue 1583 and can build on the same ports.

**Changed on 2027-01-01** (security review of the merge): the preview shows no counts, because a count can point at one keeper. The owner decision of 2026-12-31 allows counts at most, so showing none stays inside it.

Assumptions (to be confirmed by the owner):

- The remaining entry keeps its own catalog values.
- An open correction of the merged entry moves to the remaining entry. It is rejected with a reason when the same correction is open there already.
- A draft of the AI client that names the merged entry leads to the remaining entry.
- A keeper with a care profile for both entries keeps the one of the remaining entry. The other one stays stored and the page of the plant says so.
- A wish is matched by the Latin name and the German name only. A wish written with a trade name keeps its text, and the search still finds the entry.
- Records of the source of an entry stay on the merged entry, which stays stored.
- A plant of the merged entry moves to the remaining one, so its Pokédex card and caught state follow it.

State of implementation (issue 1344): the operations `catalog.merge_entries` and the preview run for reviewers and operators only, and the database checks the role again. The merge is one transaction (migrations `0048` to `0054`). The entry of the merged cultivar stays stored with the status `merged` and a pointer to the remaining one. The reviewer page "Sorten zusammenführen" searches both entries, shows the preview and asks for a confirmation. The status is 🟨: the criterion about facts and prices waits for US-VAR-04 to US-VAR-06.

### US-VAR-04 · See the variegation facts with source and date · ⬜ new

Issue #1345. As a **plant keeper** I want to see for each variegated cultivar whether its variegation is stable, whether it is a natural mutation, a bred line or a tissue-culture line, and of which type, so that I know the risk before I buy.

Acceptance criteria:

- Given a variegated cultivar, when I open it, then I see per fact: stability, origin, type and pattern, each with its source link and its retrieval date (local date, NFR-08).
- Given a fact without a source, when I open the entry, then the fact shows "unbekannt" and never a guess (P-08).
- Given a fact is shown, then its source link and date are one tap away (FR-BES-16).
- Given a keeper with an own AI key opens a cultivar whose facts were never researched, then the research may run; it stores only facts with a citable source and a retrieval date, and labels them as research (FR-VAR-04, FR-VAR-05).
- Given a fact comes from research, then it is shown at once with the label "from research" and is listed for the reviewer (assumption; see open questions).
- Given the operator switch `ai` or the keeper switch for variegation is off, then no research runs and the facts already stored stay visible (P-10, US-ONB-09).

### US-VAR-05 · Propose a correction of a fact · ⬜ new

Issue #1345. As a **plant keeper** I want to propose a correction with a source, so that a wrong or outdated fact is fixed by a review and not by a guess.

Acceptance criteria:

- Given I propose a corrected value, then it needs a source link and goes to the review queue (US-BES-14, US-BES-16). The fact stays unchanged until then.
- Given a reviewer approves the correction, then the fact shows the new value with its new source and date, and the old value stays in the history (FR-BES-12).
- Given a reviewer rejects the correction, then the fact stays unchanged, and I see the reason (US-BES-10).
- Given I propose a correction without a source, then it is refused with a clear message (P-08).
- Given a correction of a variegated form, whatever the field, then it needs a source, stricter than US-BES-14, which asks for a source only for the care fields (owner decision 2026-12-27, ADR 0027).
- Given other keepers vote on a fact, then the votes are a signal only and never change the fact (FR-BES-21, E-26).

### US-VAR-06 · See dated shop prices per size class · ⬜ new

Issue #1346. As a **plant keeper** I want to see current shop prices of a cultivar per size class, so that I know what it costs before I buy.

Acceptance criteria:

- Given a variegated cultivar, when I open its prices, then I see the size classes `tissue culture`, `baby`, `juvenile` and `adult`, and under each the listings: shop, price in EUR incl. VAT, retrieval date and link (FR-EQU-09).
- Given a listing is from a marketplace (eBay, Kleinanzeigen), then it is labelled "Marktplatz von Privatpersonen".
- Given a listing states no clear size class, then it shows the class "unbekannt" and is not assigned to a class (P-08).
- Given a shop does not ship to Germany or the EU, then its listings are not stored.
- Given no price research exists yet, when a keeper without an own AI key opens the entry, then it shows "keine Preise recherchiert" and how to enable research (P-09).
- Given the last research is older than 30 days (starting value, assumption), when a keeper with an own AI key opens the entry, then new prices are researched. The old prices stay visible with their date until they are replaced.
- Given research, then it runs only when a keeper opens the entry. No scheduled job researches prices.
- Given prices of several shops, then they are never averaged and never shown as "the price" (FR-VAR-03).
- Given a shop link, then it carries no affiliate parameter (FR-VAR-07).

### US-VAR-07 · Log a variegation event on my plant · ✅ new

Issue #1347. As a **plant keeper** I want to log variegation events with a photo, so that I see how the variegation of my plant develops.

Acceptance criteria:

- Given a specimen of a variegated cultivar, when I log an event of type reverted green leaf, all-white leaf, half-moon leaf, cut back to a node or variegated leaf, with a date and an optional leaf note and photo, then it appears in its variegation history with date and type, next to the growth course (US-WAC-05). A variegated leaf is a normal, good leaf (owner decision 2026-12-31).
- Given the event date, then it is a local date and not in the future (NFR-08).
- Given a photo, then the photo rules of WAC apply: location data is removed on the server (R-05).
- Given a specimen that is not a variegated cultivar, when I open it, then no variegation logging is offered, and the server refuses it (`variegation.not_variegated`).
- Given I logged events and the entry of the plant is no longer a cultivar (a catalog merge can do that), then the events stay visible in "Verlauf" and I can still correct or remove them. I cannot log a new one, and friends see none of them (P-10, US-SOZ-04).
- Given I logged an event by mistake, then I can correct or remove it myself with an explicit confirmation.
- Given a friend views a specimen that I share (US-SOZ-04) and its entry is a cultivar, then they see the type and the date of each event, and nothing else of it: never the leaf note, never the event photo (owner decision 2026-12-31). A private specimen, "Everything private" and a person who is not a friend show nothing.
- Given an archived plant with logged events, when I open its page, then I see them read only next to its measurements (US-QS-32).
- Given I export or erase my account (US-ACC-04), then the events and their photos follow.
- Given the keeper switch for variegation is off, then no event can be logged, corrected or removed. The logged events stay visible read only in "Verlauf" (P-12, US-ONB-09).

State of implementation (issue 1347): a specimen is variegated when it refers to a catalog entry of kind `cultivar`. The operations `variegation.record`, `variegation.correct`, `variegation.remove` and `variegation.photo` write the events (P-03). Correct and remove need `confirmed: true`. The database stores the types as `reverted_green_leaf`, `all_white_leaf`, `half_moon_leaf`, `cut_back_node` and `variegated_leaf` (table `variegation_event`, migration `0046`, tenant row rule). The note holds 500 characters at most. A photo goes through the photo pipeline of WAC, and removing an event removes its photo. The web shows "Panaschierung" as a third list of "Verlauf", next to "Messungen" and "Blätter". The friend view and the preview "So sehen Freunde dich" show a group per plant with the type and date of each event. The status is ✅.

Assumption: the keeper switch hides only the writes of the keeper. What a friend sees follows the sharing setting.

### US-VAR-08 · Warned early about reverting variegation · 🟨

Issue #1349. As a **plant keeper** I want a warning when my variegated plant shows a reverting trend or an all-white leaf, with a concrete next step, so that I can act before the variegation is lost.

Acceptance criteria:

- Given the newest events are N or more uninterrupted reverted green leaves (N = 3, starting value, assumption), when I open "Heute" or the page of the plant, then the warning names the finding, the risk and the next step, with a link to the source and its retrieval date (P-09). A half-moon or all-white leaf restarts the count, so only uninterrupted green leaves count (owner decision 2026-12-31).
- Given an all-white leaf event, when I open "Heute" or the page of the plant, then the warning names the risk and the next step, each with its own source.
- Given either warning, then it shows on "Heute" and on the page of the plant (owner decision in issue #1349). On the page it is visible when the plant is opened.
- Given both risks apply to one plant, then "Heute" shows one item and the page one block, and nothing is said twice.
- Given the next step has no source, then the warning names the risk and says that no sourced next step is known. It never invents one (P-08).
- Given a later variegated leaf (US-VAR-07) or a later cut back to a node, then both warnings end (owner decision 2026-12-31). A later green or half-moon leaf does not end the all-white warning.
- Given I correct or remove an event, then the warnings are computed again from the events that remain. No warning is stored.
- Given the warning is computed, then the code decides it from the logged events; the AI never writes the warning text on its own (P-01).
- Given an AI judgement of a new leaf photo (the share of the variegated area), then it is shown as "AI assessment" with the share and the date. No warning comes from the AI text alone (open question 4).
- Given the AI judgement is unavailable (operator switch `ai` off, no own AI key), then the warnings still work from the logged events (P-10).
- Given the keeper switch `variegation` is off, then no warning shows, and no reminder or push is sent for a warning (US-ONB-09).
- Given the plant is archived or its entry is no longer a cultivar, then no warning shows.
- Given calm mode is on (US-ACH-08), then the warning stays: it is information, not a celebration.

Sources of the warning texts, all retrieved 2026-12-31:

| Claim                                     | Source                                                                                                                                        |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Green leaves: risk and next step          | Royal Horticultural Society, "Reversion in Plants", https://www.rhs.org.uk/problems/reversion                                                 |
| All-white leaf: risk                      | University of Florida, UF/IFAS, "Variegation sensation", https://blogs.ifas.ufl.edu/charlotteco/2023/05/03/variegation-sensation-variegated-plants/ |
| All-white leaf: next step (collector site) | variegated.co, "reversion", https://variegated.co/reversion/                                                                                  |

The RHS page speaks mainly of trees and shrubs, so the warning says that its step is general advice on variegated shrubs and trees, not advice for the species. The step for an all-white leaf comes from a collector's directory. The owner allowed specialist growers and collector sites for this step (owner decision 2026-12-31), and the link text names the kind of source.

State of implementation (issue 1349): one pure function in `core` (`variegationWarning`) computes both warnings from the events, ordered by date, then time of logging, then id. "Heute" (`today.get`) reads the events of the account in one query and shows one item per plant, which opens the variegation list of its "Verlauf". The page of the plant shows the warning above "Überblick" and "Verlauf" and reads it together with the events of the plant. Open: the two criteria about the AI judgement of a leaf photo, which wait for E-19. The status is 🟨.

## Data model

### DM-VAR-01 Cultivar entry (extension of DM-BES-01)

Entry kind `cultivar` in the catalog (DM-BES-01). `Species` (required, reference to an approved species entry of the catalog; the entry shows its family and uses its GBIF accepted key), `Cultivar_Name` (without quotes, shown in quotes), `Name key` (the normalized whole Latin name, cultivar included, FR-BES-29), `Status` (`proposed | reviewed`, as DM-BES-01), `Aliases` (trade names, each with origin and date: source, reviewer or keeper proposal), `Merged_Into?` (reference of a merged entry; the entry is kept for search). A merge also records the former Latin and German name with its time (US-VAR-03). Shared catalog data, not tenant data; no keeper's name is stored on it.

### DM-VAR-02 Variegation fact (versioned, per cultivar)

`Cultivar`, `Kind` (`stability | origin | type | pattern`), `Value` (one or more allowed values, or `unknown`), `Source` (link, reference to the source snapshot of DM-BES-05 where one exists), `Retrieved_At` (local date), `Origin` (`research | correction | reviewer`), `Status` (`current | superseded`). A superseded fact is kept (FR-BES-12).

### DM-VAR-03 Shop price (dated, per cultivar)

`Cultivar`, `Size_Class` (`tissue culture | baby | juvenile | adult | unknown`), `Shop` (name), `Market` (`shop | marketplace`), `Ships_To_EU` (yes, required for storing), `Price_EUR` (incl. VAT), `Link`, `Retrieved_At` (local date). A price replaced by a new research stays with its date until replaced (US-VAR-06).

### DM-VAR-04 Variegation event (per specimen, private)

`Specimen`, `Type` (`reverted green leaf | all-white leaf | half-moon leaf | cut back to a node | variegated leaf`, the last by owner decision 2026-12-31), `Date` (local date), `Leaf_Note?` (free text, 500 characters, starting value), `Photo?` (WAC photo rules), `AI_Share?` (percent of the variegated area, labelled as AI assessment, with its date; not stored yet). Tenant table of the account (P-04, P-05).

## Requirements

| ID        | Requirement                                                                                                                                                                                                                                         | Status          |
| --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| FR-VAR-01 | Name matching, duplicate merge, alias folding and the species link are pure domain logic without I/O, with tests (P-02, P-06).                                                                                                                      | 🟨              |
| FR-VAR-02 | Every fact and every price carries its source link and retrieval date (local date, NFR-08), or it shows "unbekannt" (P-08, FR-BES-16).                                                                                                              | ⬜              |
| FR-VAR-03 | No averages, no ranking and no "the price" across shops, keepers or cultivars. A price is a dated example (FR-BES-17, P-08).                                                                                                                        | ⬜              |
| FR-VAR-04 | AI output is stored only with a source (facts, prices) or labelled "AI assessment" (photo share). No AI connection approves a fact, a merge or a correction (FR-BES-06, FR-BES-19, FR-KI-09).                                                       | 🟨              |
| FR-VAR-05 | Research runs only on a keeper's request, only for keepers with their own AI key, and never on a schedule. The mechanism is decided with E-19 (open).                                                                                               | ⬜              |
| FR-VAR-06 | Events, photos and notes are the account's data (P-04, P-05). Friends see them only through the sharing setting (US-SOZ-04). Catalog facts and prices carry no keeper's name (FR-BES-21).                                                           | 🟨              |
| FR-VAR-07 | Out of scope: community purchase averages, rating or ranking of cultivars or shops, selling, affiliate parameters in shop links (E-07, FR-EQU-03 to FR-EQU-05), a genus or family fallback for facts (P-08), a forecast of the variegation by code. | ⬜ (deliberate) |
| FR-VAR-08 | Accessibility (NFR-13, US-QS-14): event logging with buttons and photo, warnings as text, 360 px width, operation with one hand (P-11).                                                                                                             | 🟨              |
| FR-VAR-09 | Switches: the operator switch `ai` (US-DEV-06) and the keeper switch (US-ONB-09, P-12) hide research, photo judgement, warnings and logging. They never hide the cultivar entry or its Pokédex card, which are core data.                           | 🟨              |

## Dependencies and build order

Release R2, as placed in `16-releases-and-decisions.md` on 2026-11-05. Priority P2 by the rule of thumb in `docs/guides/operations/parallel-work.md` for R2 and R3; the owner may overrule per ticket.

| Order | Story     | Release | Depends on                               | Why here                                                    |
| ----- | --------- | ------- | ---------------------------------------- | ----------------------------------------------------------- |
| 1     | US-VAR-01 | R2      | US-BES-10, US-POK-06                     | Entries and names come first; everything else hangs on them |
| 2     | US-VAR-02 | R2      | US-VAR-01, US-POK-01                     | The Pokédex shows the cultivar once the entry exists        |
| 3     | US-VAR-03 | R2      | US-VAR-01, US-BES-10                     | Merges before the catalog grows                             |
| 4     | US-VAR-07 | R2      | US-VAR-01, US-WAC-05                     | Logging needs no research and no decision                   |
| 5     | US-VAR-04 | R2      | US-VAR-01; E-19 for research             | Sourced facts can be shown before research exists           |
| 6     | US-VAR-05 | R2      | US-VAR-04, US-BES-14, US-BES-16          | Corrections use the existing review queue                   |
| 7     | US-VAR-06 | R2      | US-VAR-01; E-19 for research             | Prices on demand; research waits for E-19                   |
| 8     | US-VAR-08 | R2      | US-VAR-07, US-WAC-06; E-19 for the photo | The warning uses the event history and comes last           |

## Assumptions (to be confirmed by the owner)

- **Scope:** variegated cultivars only. Issue #1344 says "each cultivar"; the title and the release note in `16` say variegated cultivars. Other cultivars stay a chip (US-POK-06).
- **Stability** is a set of risks: a line can revert to green and go all white at once.
- **Pattern list** (starting list, the reviewer checks it against sources): sectoral, marginal, marbled, speckled.
- **Size classes** are fixed. Juvenile and adult are taken from the listing's own words; no border in leaves or in centimetres is invented by us.
- **Starting values:** 3 green leaves in a row (US-VAR-08); a price research older than 30 days is repeated on request (US-VAR-06); the leaf note is 500 characters.
- **Research facts** are stored at once, labelled "from research", and listed for the reviewer.
- **Events** can be corrected or removed by the keeper, with confirmation.
- **Warnings (US-VAR-08):** events of the same date count in the order they were logged. An archived plant and a plant that is no longer a cultivar get no warning. On "Heute" the warning stands after the measurement items and before the incomplete plants.
- **Core or switchable (P-12):** the cultivar entry and its Pokédex card are core data. The facts, prices, events and warnings are switchable.

## Open questions

1. **Research mechanism:** does research run in the keeper's own AI client (US-KI-05, path A or B) or in a built-in chat with the keeper's own key (E-19)? Issues #1345 and #1346 name E-19 as the condition.
2. **Scope:** "each cultivar" (#1344) or variegated cultivars only (title, #1316)?
3. **Visibility of research facts:** are they visible before a reviewer approves them, as assumed here, or only after approval?
4. **AI share and warnings:** may the AI share of a leaf photo support a warning when the event history is empty or has no green leaves?
5. **Entry path:** answered in part by the owner on 2026-12-17 (issue 2967): the operator seeds well-documented variegated cultivars as an approved operator batch (FR-BES-28). Still assumed for all other cultivars: a keeper proposal (US-BES-01) that a reviewer approves (US-BES-10).

## Risks

| Risk                                                 | Countermeasure                                                                                                               |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Research states a wrong fact as sourced.             | Every fact has a source and date; without one it is "unbekannt"; corrections go through the review (US-VAR-05).              |
| Prices are read as "the price" and compared.         | Dated examples only, no averages, marketplace labelled, unknown class shown as "unbekannt" (FR-VAR-03).                      |
| A reversion warning alarms without reason.           | Count rule from the keeper's own events, sourced next step or "no sourced step known", calm mode keeps it as information.    |
| Duplicates split the collection.                     | Alias search, duplicate hint at proposal, merge that keeps every reference and name (US-VAR-01, US-VAR-03).                  |
| Research costs or privacy problems with keeper keys. | Only with the keeper's own key, on request, never on a schedule; no key is stored by the app until E-19 decides (FR-VAR-05). |
