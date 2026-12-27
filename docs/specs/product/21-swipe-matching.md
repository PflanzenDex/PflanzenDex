# 21 – Epic TAU: Swipe Matching for Swapping

Goal: swapping cuttings and plants becomes as light as Discover (ENT). The keeper swipes through the **open offers of friends that match their own wishlist** and answers Yes, No or Later. Only "Yes" creates a swap request. If a friend wants something of the keeper in return, the card says so, without ranking and without a score.

Prototype reference: none, idea of the PO from 2026-10-17. Builds on SOZ (friends US-SOZ-01/02, offers US-SOZ-08, exchange US-SOZ-09, answering US-SOZ-10, handover US-SOZ-11), WUN (wish DM-WUN-01, privacy FR-WUN-07), ENT (card and deck style, US-ENT-01), QS (accessibility NFR-13, US-QS-14), ACH (calm mode US-ACH-08) and DEV (feature switch `social`, US-DEV-06).

Delimitation from ENT: Discover suggests **species from the shared catalog** to fill the wishlist. TAU shows **concrete offers of friends** that already match a wish. The two never mix: a card in TAU is an offer of a friend, not a catalog species.

Delimitation from SOZ-09: the swap exchange (US-SOZ-09) stays the complete list with filters. TAU is a second, faster view on the same data and the same request operation; it adds no new way to reach strangers or to see more of a friend than the exchange shows.

Delimitation from the non-goals in `16`: no leaderboards, no ranking of friends or offers, no chat, no selling for money, no strangers (FR-SOZ-11).

## Problem

1. **The list is work:** the swap exchange (US-SOZ-09) shows every open offer of all friends. With a few friends and many offers the keeper scrolls past most of them to find the one that matches a wish.
2. **A wish is matched by eye:** the hint "on your wishlist" exists, but nothing collects the matching offers in one place.
3. **A "no" is not allowed to cost anything:** declining an offer in the exchange simply leaves it in the list again and again.
4. **Mutual interest is invisible:** a swap works best when both sides want something, but neither side can see this before one of them asks.

## Terms

| Term             | Meaning                                                                                                                                                                             |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Match card       | Open offer of a friend (US-SOZ-08) whose species is on the keeper's own wishlist with status `Wishlist`, shown as a card. Not to be confused with a Discover suggestion (epic ENT). |
| Match deck       | The sequence of match cards the keeper has not decided on yet. Limited by the offers that exist, no endless feed.                                                                   |
| Yes / No / Later | Request the offer (US-SOZ-09) / not interested / decide later.                                                                                                                      |
| Fit reason       | The verifiable fact why a card appears: the species of the offer is on the keeper's own wishlist (US-TAU-04).                                                                       |
| Fits both ways   | The giver also wants something the keeper offers: the keeper has an open offer whose species the giver marked as wanted for friends (US-TAU-05) or has an open request on.          |
| Later list       | The keeper's own list of cards answered with "Later" or "No", reachable at any time (US-TAU-06).                                                                                    |

## User stories

### US-TAU-01 · See matching offers of friends as cards · 🟨 new

As a **plant keeper** I want to see the open offers of my friends that match my wishlist one by one as a card, so that I find a swap without scrolling through the whole exchange.

Acceptance criteria:

- Given a friend has an open offer (US-SOZ-08) and its species is on my wishlist with status `Wishlist` (compared by the folded Latin name, as in the hint of US-SOZ-09), when I open the match deck, then the offer appears as a card.
- Given an offer matches no wish of mine, then it does not appear in the deck (it stays in the swap exchange).
- The front of the card shows: the catalog picture with its credit, species (German and Latin name), "Von <giver's display name>", one reason badge (the most specific: "Passt in beide Richtungen" before "Auf deiner Wunschliste"), type and mode as one fact ("Steckling · Tauschen") and, while a treatment is open, "Behandlung offen" as the second fact (the offer holds no pest name, follow-up issue 2577); wish and note of the offer, health details and dormancy hint as in US-SOZ-09 and the fit reasons (US-TAU-04) are on the page that "Mehr" pushes in the stack of the tab (two-level card, US-QS-15; built, #2931: `/friends/match/card/<offer id>`, the card title in the bar, the back control "Zurück zu Passende Angebote"; Back and the chevron return to the same card of the deck). No percentage, no "match" score, no stars.
- Given the offer is mine, or the giver is not a confirmed friend (any more), or the offer is no longer open, then it never appears (P-05).
- Order: oldest open offer first, then giver name, then species. The order is fixed for the same data (FR-TAU-05) and contains no ranking.
- Given I am on a 360 px viewport, then one card fills the width and the three actions are reachable with one thumb (NFR-13, US-QS-14).
- Given a window lower than 780 px and narrower than 640 px, then the picture of the card is narrower and centred, still a 4:3 box and never narrower than 120 px, as on the suggestion card (US-ENT-01), so that the names (each on up to two lines), the giver (on one line), the reason and the facts stand above the decision row at 360 × 640 px without scrolling (owner decision 2026-12-22, issue 3072).
- Given the match deck, then no help block stands under the card. The help of requests opens in a sheet (a dialog from 768 px) from an info button "Hilfe zu Anfragen" in the row of the counter "Karte n von m" (US-QS-15). The sheet "So funktionieren Anfragen" says that the giver learns only of a request ("<name> erfährt nur von einer Anfrage."; "Ein Freund" when the card has no name) and what "Anfragen", "Ablehnen" and "Später" do. The button is a 44 px target; the focus returns to the button when the sheet closes.

### US-TAU-02 · Answer with Yes, No or Later · ✅ new

As a **plant keeper** I want to answer a card with buttons or a swipe, so that deciding is quick and works without a gesture.

Acceptance criteria:

- Actions: **No** · **Later** · **Yes**, always as buttons with a text label, additionally by swipe gesture on the phone (left = No, right = Yes, up or down = Later). Status is never conveyed by color or icon alone (NFR-13).
- Given I use a keyboard or a screen reader, then every action is reachable and announced with species and giver ("Yes: request Echeveria elegans from Anna"); the result of an action is announced as text (FR-TAU-08).
- Given `prefers-reduced-motion: reduce`, then the card leaves without motion and the next card appears at once (US-QS-14).
- Given I answered No or Later, when I press "Undo" (shown for the next card), then my last answer is taken back.
- Given I answered Yes less than 8 s ago, when I press "Rückgängig", then the system deletes the request silently and the card returns to the deck (US-TAU-03). Given more than 8 s have passed, then the deck offers no undo for the Yes; I withdraw the request in "Requests" (US-SOZ-10). The 8 s window is a starting value (assumption) and is the same as the undo window of the giver's visibility (US-TAU-03).
- Given a swipe is shorter than the threshold or ends in a scroll, then no answer is recorded (starting value of the threshold: 40 percent of the card width, assumption; a flick of at least 0.6 px per ms over at least 15 percent of the width decides too, starting value, assumption).
- Given a drag up or down past the threshold, then the card leaves as Later; the drag starts on the grip at the top edge of the card, so that scrolling the text keeps working.
- Given the match deck at any width, then its decision row has the layout of the deck "Entdecken": "Anfragen" (Yes, the filled button) first, at full width on a row of its own, and below it "Ablehnen" (No) and "Später" (Later) side by side; each button is 44 px high (SG-BTN-07, SG-BTN-08, owner decision 2026-12-22, issue 3079).
- Given a drag to the right past the threshold, or a press on the button Yes, then the system writes the request at once (US-TAU-03). This is also true on a card that fits both ways (US-TAU-05). No confirmation asks first, and no question follows the swipe; the card does not return to ask. The undo is the safeguard (FR-TAU-03; owner decision 2026-12-14/15, issue 2768).
- Given I answered Yes, then the result line over the top of the card stack shows "Angefragt · Rückgängig" for 8 s (starting value, assumption). The deck uses its shared undo line (as in US-ENT-01).
- Given I answered Yes and the request was written, then the focus goes to the badge "Angefragt" of the result line, also when the next card or the end card appears (SG-BASE-01; owner decision 2026-12-16, issues 2935 and 3034). The badge takes the focus by script only, so it is no stop of the Tab key: the next stop is "Rückgängig", then the decision buttons. Given the 8 s window ends while the focus is on the badge, then the focus moves to the heading of the card (or of the end card), never to the page body (SC 2.4.3). Every other answer, and a Yes on an offer that was requested already, moves the focus to the heading of the next card.
- Given the result line, then it lies over the top of the card stack, on a surface of its own: "Angefragt · Rückgängig" reserves no room, moves no other element and covers no control of the card (SG-FEED-05, issue 3072). "Rückgängig" is a target of at least 44 px that neither the card stack nor the decision row covers (NFR-13). After a No or a Later the message of the answer ("Abgelehnt: {Name}. Der Freund erfährt davon nichts." or "Später: {Name}. Du findest die Karte unter „Später ansehen“.") and "Rückgängig" lie there together: nothing stands above the card and nothing moves; given the message does not fit on one line, then it wraps inside that surface, which is higher by it (owner decision 2026-12-22, issue 3072). Given the next answer is refused while such a message shows, then the message and its "Rückgängig" leave and the error shows on a refusal card (P-10, US-TAU-06).
- Given a drag in any direction or a button answers a card, then the card flies off in the direction of the answer and the answer is written once it has left; a refused write brings the card back under a refusal card with the error (P-10, US-TAU-06).
- Given `prefers-reduced-motion: reduce`, then a drag does not move the card and the answer, the stamp and the next card appear at once (NFR-13).
- After the last card: "Done for now. N requested, M for later." with the next step (open "Requests" or the Later list, P-09). N counts my open requests on matching offers, read from the server, so it stays right after a reload (P-10).
- Given I open the first match deck of my account, when the hint `match_gestures` is due (US-ONB-07), then one calm note stands above the card stack. It names the three gestures and says that up is "Später", not a stronger Yes. It is the gesture note of US-ENT-01 with the words of the buttons of the match deck: "Wischen: rechts Anfragen, links Ablehnen, hoch Später. Hoch ist kein stärkeres Ja." and the chips "Ablehnen" (arrow left), "Später" (arrow up), "Anfragen" (arrow right); in a window lower than 780 px it shows the short text "Rechts Anfragen, links Ablehnen, hoch Später." without the chips (US-ENT-01). Later here keeps the card in the Later list (US-TAU-06); the note does not change that.
- Given the gesture note of the match deck is shown, when I tap "Hinweis schließen" (44 px) or answer one card by swipe, button or key, then the note leaves and counts as dismissed for my account (DM-ONB-03). The rules of calm mode, style `many`, the 7-day limit and a failed load are those of US-ENT-01 (P-10).

State of implementation (gesture note, issue 2440): built. The match deck names its gestures once, with its own occasion `match_gestures` (the app's `DeckNoteHost` wired in the route of the match deck), so a dismissal on the Discover deck does not hide the note here. The note stands first in the column of the deck, above the counter; the first answered card (Yes, No or Later by swipe or button, after the write succeeded) dismisses it; taking an answer back, a refused write and an ended offer do not. A card answered before the note arrives and a refused save follow the rules of US-ENT-01. **Wording and fit:** the note names Anfragen, Ablehnen and Später. The card of the match deck is already at its least height at 360 × 640 px, so the room for the note comes from the answers region below the buttons, which may shrink to 2.5 rem (4 rem otherwise) below 700 px of window height. Measured at 360 × 640 px, 100 % text, in the pinned Playwright container with the answer about the hint given by a script: with the short note (46 px) the deck fits its frame (528 of 528 px; the answers region is 40 px high, 87 px without the note); with the long note (141 px at 360 px width) the deck fits from 758 px of window height on, which is why the long text shows from 780 px only; at 360 × 800 px it fits (688 of 688 px, region 98 px). The one-screen register has no account that shows the note, so the fit is measured by a script, not by the gate.

### US-TAU-03 · A request arises only from Yes · ✅ new

As a **plant keeper** I want a swap request to be created only when I say Yes, so that nobody is bothered by a swipe that I did not mean.

Acceptance criteria:

- Given I answer **Yes**, then exactly one swap request arises with the operation of US-SOZ-09 (same checks, states and limits, DM-SOZ-03); for the mode `swap` the request has an open return (free text empty), which I can complete in "Requests".
- Given I already have an open request on this offer, then Yes creates no second one (US-SOZ-09: one open request per offer) and the card says "Already requested".
- Given I have an open request on an offer, when the deck loads, then that offer is not in the deck (it is listed under "Requests"). A request that was withdrawn, declined or canceled no longer counts: the offer is open again and is a card again.
- Given the offer was withdrawn, reserved or handed over in the meantime, then Yes creates nothing, the card says that the offer is no longer available with the one general text of US-TAU-06, which does not say which reason applies (P-05, P-10), and the card leaves the deck. The Yes stores no entry in the Later list; an entry that I stored with Later before stays there as unavailable (US-TAU-06; owner decision 2026-12-27, issue 3376).
- Given I answer **No** or **Later**, then no request, no notification and no change reaches the giver (FR-TAU-02).
- Given I answer **Yes**, then the system writes the request at once and sets its visible-from time to the time of the write plus 8 s (starting value, assumption; DM-SOZ-03). Before that time the giver does not see the request: the giver's list, the count of requests and the notification (US-SOZ-12) read only requests whose visible-from time has passed.
- Given I press "Rückgängig" before the visible-from time, then the system deletes the request silently. The giver never learns of it: no list row, no count, no notification, no history entry (US-SOZ-13).
- Given the visible-from time has passed, then the deck offers no undo for the request; I withdraw it in "Requests" (US-SOZ-10), and the giver sees the withdrawal there.
- Writing happens only through the validating operations (P-03). The request is the record of the Yes; no second copy of it is stored (NFR-04).
- The giver is notified about the request as for any request (US-SOZ-12), with nothing that tells them the request came from a swipe.

### US-TAU-04 · Understand why a card appears · ✅ new

As a **plant keeper** I want to see why an offer is shown to me, so that I trust the deck.

Acceptance criteria:

- Every card names its reason from my own data: "Auf deiner Wunschliste" (US-WUN-01). The text does not repeat the species, because the offer always has the species of the wish (owner decision 2026-12-27). More than this is not claimed.
- Given the wish has a reasoning, then the reasoning is shown as written by me, never rewritten.
- An offer whose species the catalog does not know gets no card: cards stay limited to species on the wishlist (FR-TAU-04). Such an offer stays in the swap list (US-SOZ-09). The earlier criterion for its card is removed (owner decision 2026-12-27, issue #841).
- No comparison with species averages, no similarity guess by genus or family: the match is the species of the wish and nothing else (P-08).
- Reasons arise from the domain logic, never from a model (P-01).

### US-TAU-05 · See that it fits both ways · ✅ new

As a **plant keeper** I want to see when the giver also wants something I offer, so that I can propose a fair swap.

Acceptance criteria:

- Given the giver has an open request on one of my open offers, or has marked a wish as "visible to friends as wanted" (DM-TAU-02) whose species is one of my open offers, when the card of the giver's offer appears, then it shows the chip "Fits both ways" and the sentence "<Giver> wants <species> from you" naming my offer.
- Given the giver has neither, then no chip appears and nothing is said about the giver's wishes: a wish that is not marked stays private (FR-WUN-07, P-05).
- The chip is a fact, not a rating: cards that fit both ways are **not** moved to the front (FR-TAU-06). The deck order stays that of US-TAU-01.
- Given the card fits both ways and I answer Yes, then the request is sent the same way as on any card (US-TAU-02, US-TAU-03), without a confirmation step. The proposal of the request is my matching offer as the counter-offer (US-SOZ-09). Inside the 8 s window "Rückgängig" takes the whole request back (owner decision 2026-12-14/15, issue 2768). Changing the counter-offer later is an open question (see "Open questions").
- The mutual matching is optional for the giver: marking a wish as visible is a deliberate action per wish, off by default (assumption, decided by the PO), and can be taken back at any time; the chip then disappears at the next view.

### US-TAU-06 · Find Later and No again · ✅ new

As a **plant keeper** I want to find the cards I answered with Later or No, so that nothing disappears silently.

Acceptance criteria:

- Given I answered **Later**, then the offer stays in the Later list with the answer date (local date, NFR-08) and shows again in the deck on the next day (starting value: 1 day, assumption), until I answer it with Yes or No.
- Given I answered **No**, then the offer does not show in the deck again, but stays findable in the list "Declined" with the answer date and a button "Reconsider" that puts it back into the deck (P-10).
- Given an offer ends (withdrawn, handed over to someone else, friendship ended), then its entry stays in the list marked "not available" with one general text that names the possible reasons and does not say which one applies: "Not available: the offer was withdrawn or given away, or the friendship ended." The keeper must not learn from the app that someone ended the friendship (P-05, owner decision 2026-12-27). The entry is removed only by me ("Remove from list"), never silently (P-10).
- Given the keeper's wish is no longer on the wishlist (bought or discarded), then the entry shows "Wish is done" and the offer leaves the deck (US-WUN-03).
- The lists are private: the giver sees neither No nor Later (FR-TAU-02).
- Every list and every empty list says what to do next (P-09).
- Given an answer or a "Rückgängig" is refused or fails, then a refusal card with the reason lies on top of the card stack, and the card in front stays complete under it (owner decision 2026-12-24). "Weiter", a swipe, an arrow key or Escape passes the refusal card. It decides nothing and changes no counter. A second refusal is announced again. Given no card is left, then the reason shows as a message on the end card (P-10).
- Given the keeper removes an entry from a list, then the focus stays on a control near its place and never goes to the page (SC 2.4.3). While the write runs, the button keeps the focus and does nothing.

### US-TAU-07 · Respect the social switch, calm mode and empty states · 🟨 new

As a **plant keeper** I want the match deck to follow my settings and to tell me what to do when it is empty, so that it never nags or dead-ends.

Acceptance criteria:

- Given the feature switch `social` is off (globally or for my account, US-DEV-06), then the match deck, its entry point and its API are absent like the rest of the social functions; the data of earlier answers is kept and shown again when the switch is on.
- Given calm mode is on (US-ACH-08), then the deck shows no celebration, no animation beyond the card change, no counters like "N requested" and no push; the chip "Fits both ways" stays, because it is information and not a reward.
- The deck is a mode of the destination "Freunde" next to the swap exchange (US-QS-14: at most five main destinations; no new one).
- Given there is no card, then the empty state names the reason and the next step (P-09): no friends yet ("Invite a friend", US-SOZ-01); wishlist empty ("Add a wish", US-WUN-01 or "Discover", ENT); no friend offers anything ("Open the swap exchange"); every matching offer already has my open request ("Open Requests", reason `all_requested`); no card is left because my No or Later holds the rest ("Open the Later list", reason `all_answered`).
- Given I am offline, then the deck shows the last loaded state with "As of DD.MM.YYYY" and answers are not possible until the connection is back (FR-SOZ-03).
- No notification is sent for new match cards (FR-TAU-09).

## Data model

### DM-TAU-01 Swipe answer (private, per account)

`Account`, `Offer` (reference into DM-SOZ-02), `Answer` (`no | later`), `Answered_At` (local date, NFR-08), `Reconsider_At?`. Tenant table of the keeper (P-04). A Yes is not stored here: it is the swap request (DM-SOZ-03). Whether a card is open, requested, for later or declined is **derived** on every read from the offer, the request and this answer (NFR-04).

### DM-TAU-02 Wanted for friends (extension of DM-WUN-01)

`Visible_To_Friends` (yes / no, default **no**) per wish with `Type: Plant`. Only the species name of a wish with this flag is readable by friends, through a database function and only for the question "does this friend want one of the species I offer", never the list (FR-WUN-07). Never shown in the feed.

## Requirements

| ID        | Requirement                                                                                                                                                                                                                                                             | Status          |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| FR-TAU-01 | Matching, order and reasons are pure domain logic without I/O with tests (P-02, P-06). Deck, list and AI client use the same logic.                                                                                                                                     | 🟨              |
| FR-TAU-02 | **Private by default:** only confirmed friends, only offers they have shared (`Share = friends`), never strangers. The answers No and Later and the wishlist are invisible to friends (P-05, FR-WUN-07). Tenant isolation is tested (P-04, NFR-09).                     | 🟨              |
| FR-TAU-03 | A swap request arises only from an explicit Yes through the operation of US-SOZ-09. A gesture alone never sends anything that the keeper cannot take back with the visible undo inside 8 s (US-TAU-02, US-TAU-03). No confirmation step (owner decision 2026-12-14/15). | ✅              |
| FR-TAU-04 | No invented values: the fit is the species of a wish and nothing else; an offer with an unknown species gets no card (P-08).                                                                                                                                            | 🟨              |
| FR-TAU-05 | Same data, same date and same viewer yield the same deck in the same order.                                                                                                                                                                                             | ✅              |
| FR-TAU-06 | No ranking, no score, no percentage, no sorting of friends or offers by popularity or match strength; "Fits both ways" is a chip, not an order (FR-SOZ-11, P-08).                                                                                                       | ⬜              |
| FR-TAU-07 | Every view says what to do next, including every empty state (P-09). Nothing disappears silently: Later, No and ended offers stay findable until the keeper removes them (P-10).                                                                                        | 🟨              |
| FR-TAU-08 | Accessibility (NFR-13): all actions as buttons with text, operable by keyboard, announced by screen reader, 360 px layout, targets large enough, reduced motion respected; the swipe is only an extra.                                                                  | ⬜              |
| FR-TAU-09 | Out of scope: endless feed, notifications about new match cards, matching against strangers or the public, rankings, chat, selling for money, matching by genus or family, suggestions of species the giver does not offer (that is ENT).                               | ⬜ (deliberate) |
| FR-TAU-10 | Hidden with the feature switch `social` (US-DEV-06) and under calm mode as described in US-TAU-07 and by the keeper switch (US-ONB-09, P-12); dates are local dates (NFR-08).                                                                                           | 🟨              |

## Assumptions, decided by the PO (revisable)

- Fit is exact species only (folded Latin name, as in US-SOZ-09); no genus or family fallback, so that every reason is checkable (P-08).
- "Later" returns after 1 day, the swipe threshold is 40 percent of the card width (starting values, not measured).
- "Fits both ways" counts a friend's open request on my offer, or a wish the friend deliberately marked as visible; unmarked wishes are never read (P-05). The default is off.
- Yes on a card that fits both ways proposes my matching offer as the counter-offer, without a confirmation step (owner decision 2026-12-14/15, replaces the earlier confirmation step).
- Yes writes the request at once; the giver sees it 8 s later, and inside that window "Rückgängig" deletes it silently (owner decision 2026-12-14/15; 8 s is a starting value).
- Release R5 (after the exchange and Discover are in use) and priority P3 (rule of thumb in `docs/guides/operations/parallel-work.md`); the owner may overrule.
- The deck lives in the destination "Freunde" next to the exchange; it is no new main destination.

## Open questions

1. **Wish visibility:** is a per-wish flag the right grain, or should one setting "friends may see which species I look for" per account be enough?
2. **Later interval:** 1 day is a starting value; adjust after real use?
3. **Group of offers:** should the deck also show offers without any matching wish, in a separate mode "Everything"? Today this is the swap exchange (US-SOZ-09).
4. **Change the counter-offer after a Yes (US-TAU-05):** US-SOZ-10 lets only the giver replace the counter-offer ("Propose something else"); the requester can only withdraw. So after the 8 s window the requester cannot change the proposed matching offer. Recommendation: add a requester action "Change counter-offer" for an open request to US-SOZ-10. Until the owner decides, the proposal is the matching offer.

## Risks

| Risk                                                            | Countermeasure                                                                                                         |
| --------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Few friends and few offers: the deck is empty most of the time. | Honest empty state with next steps (US-TAU-07); the exchange stays the full list.                                      |
| A swipe sends a request by accident.                            | Buttons first, swipe threshold, undo for every answer, a Yes reaches the giver only after 8 s, withdraw in "Requests". |
| Mutual matching leaks a friend's wishlist.                      | Opt-in per wish, default off, only the yes/no question per own offer, contract test for the output (QG-D2).            |
| Swiping turns swapping into a game that pressures friends.      | No ranking, no counters in calm mode, no notification, the giver sees only a normal request (FR-TAU-02, FR-TAU-06).    |
