# 01 – Epic ACC: Accounts and Onboarding

Goal: every person has their own account with their own data. Getting started takes a few minutes, also for the three start users with data from the prototype.

The prototype had no account. Everything in this epic is new.

Note (US-QS-14): the account view (US-ACC-01) and the settings (US-ACC-02) are the sections "Profil" and "Einstellungen" of one destination "Konto".

## User stories

### US-ACC-01 · Register and sign in · ✅ new

As a **plant keeper** I want to create an account and sign in securely.

Acceptance criteria:

- Registration with email and an established sign-in method (password, magic link or sign-in via a third-party provider; choice in E-03).
- The email address is confirmed before the account can share data with friends.
- The sign-in stays on the device but is revocable ("sign out on all devices").
- Wrong credentials do not reveal whether the email exists.
- Given the sign-in service still has a live session for this browser but the app holds no sign-in (lost token, other port, cleared site data), when the app opens, then the person is signed in without seeing a login page; without a live session the welcome page shows, and the attempt is made once per tab and never after an explicit sign-out.
- Given the welcome page shows "Konto wechseln", which it does only while this tab knows of a live session at the sign-in service (the silent check found it, or a sign-in in this tab left it), when I choose "Konto wechseln", then that session ends at the sign-in service first and the sign-in form opens for the other account (owner decision 2026-11-14), with no "Du bist abgemeldet." in between; the next sign-in asks for credentials, it never ends on the sign-in service's "already signed in with another user" page.
- Given a visitor without a live session at the sign-in service, then the welcome page shows only "Anmelden" and "Konto anlegen" and no "Du bist abgemeldet.".
- Given the sign-in service still has a live session of another person for this browser, when I choose "Konto anlegen", then that session ends at the sign-in service before the registration opens, and the registration never ends on the "already signed in with another user" page. Given no live session, when I choose "Konto anlegen", then the registration opens with no sign-out page in between (the silent check is not shown).
- Given the sign-in service cannot be reached, when I choose "Anmelden" or "Konto anlegen", then the welcome page says so and what to do next, the buttons stay for another try, and what the tab remembers about sign-out, registration and the silent attempt is as it was before the press.
- Given the sign-in service cannot be reached when the app opens, then the welcome page shows and says so and what to do next, and nothing blames the account.
- Given the sign-in library cannot be loaded, when the app opens, then the page says so and offers "Seite neu laden", and it never stays on the loading state.
- Given the sign-in service does not answer, then a sign-in call gives up after 15 s (starting value, assumption) and the failure is shown as above.
- Given our API does not answer while the account loads, then the call gives up after 15 s (starting value, assumption), the page says what failed in plain German from the message table (no connection, or the server is not reachable, or the account could not be loaded, with the text of a known refusal code) and offers "Erneut versuchen", and it never stays on the loading state. A retry that fails again says so ("Wieder keine Verbindung."), and a keeper signed in on this device sees the failure inside the frame with both bars (US-QS-32, finding F-0059).
- Given I am signed in in two tabs, or in the installed app and a tab of the same device, when the access token is renewed, then the session goes on in both, and "Deine Sitzung wurde beendet" shows only when the session really ended (issue 2274).
- Given I signed in and then do not use the app for 7 days, when I open it again, then my session has ended and the app asks me to sign in again. The same limit applies to every keeper.
- Given I use the app regularly, when 30 days have passed since I signed in, then my session ends and the app asks me to sign in again, even if I used it the day before.
- Given I am signed in, when the sign-in service sends an answer that was used already or that the app did not ask for (for example because Back leads through the sign-in again), then I stay signed in and see no error. Every other failure of a sign-in shows as above, and so does this one without a valid sign-in.
- Given I am signed in, and my access token ran out while the app was closed (an update or a restart), when the app opens, then it renews the sign-in with the refresh token kept on this device and I stay signed in: no sign-in page and no welcome page show (issue 3343).
- Given the sign-in service refuses that renewal (its answer is `invalid_grant`, `invalid_client` or `unauthorized_client`, or one of the codes that mean no signed-in user: `login_required`, `consent_required`, `interaction_required`, `account_selection_required`; or the demo session ends), when the app opens, then the sign-in kept on this device is removed, unless another tab has stored a newer refresh token meanwhile, and the start goes on as for a device without a sign-in (issue 3343).
- Given the renewal gets no answer (offline, a timeout, an error code that is not in the list above, or an answer that is no OAuth answer), when the app opens, then the kept sign-in and its data stay, the app opens with the kept account, and the account is read again when the network returns (US-QS-30, issue 3343).
- Given the renewal answers nothing and no sign-in is kept on this device any more (another tab signed out meanwhile), when the app opens, then the start is the welcome, not an error (issue 3343).
- Given my access token ran out and no renewal has reached the sign-in service, when a request is sent with it, then the API's refusal of that expired token counts as no answer: the stored copy stays, a write waits on this device, and I am not asked to sign in again, and my session stays (issue 3343).
- Given our API cannot load the keys of the sign-in service, when a request arrives with my token, then the request is answered "cannot be checked" (503, `account.token_check_unavailable`) and not as "not signed in": I stay signed in, and a write that waits on this device is kept and sent later, not dropped (issue 3343).
- Given a demo session ends (US-ACC-07), then it ends as a session end, and the renewal is not called for it at the sign-in service (issue 3343).
- Given I started a sign-in with "Anmelden" on a page of the app (also on another address, and also after a wrong password once), when the sign-in is done and I press Back once, then the browser leaves the app, and Back never shows the sign-in service's page again (issue 3215).
- Given I signed out in another tab of this device (or a sign-in with another account is kept on it) and I come back to a signed-in page of the app with Back, when the page is restored from the browser's cache, then the page loads again and shows the sign-in page, and no content of the account I left stays on screen (issue 3246).
- Given I chose "Konto wechseln" or "Konto anlegen" on the welcome page, when the detour through the sign-in service is done and I press Back once, then the browser leaves the app, and Back never shows the sign-in service's page again, neither the logout page, nor the sign-in form of the other account, nor the registration form (issue 3245).

- **Session lifetime:** a session ends after 7 days without use or after 30 days in total, whichever comes first. The limits are the same for every keeper; the app offers no "stay signed in" choice. The sign-in service enforces both limits. The deployed realm sets an idle limit of 604800 s (7 days) and a total limit of 2592000 s (30 days) (`app/config/deploy/keycloak/pflanzendex-realm.json`). The local development realm keeps longer limits (30 days idle, 90 days in total) and is not what keepers use.
- **Accepted risk (owner decision Q-157, 2026-12-03):** the browser keeps the renewal token of the session in its local storage. On a shared device the keeper therefore stays signed in until a limit above ends the session. The owner accepts this risk. The remedy is in the keeper's hands: "Abmelden" in the app ends the session on this device. "Auf anderen Geräten abmelden" on the password pages of the sign-in service ends the sessions on every other device (US-QS-32, FX-56, PR #2751).

### US-ACC-02 · Profile and settings · 🟨 new

As a **plant keeper** I want to set display name, time zone and notifications.

Acceptance criteria:

- Display name (freely chosen, not unique; friends find each other via invitation, not via name search, see FR-SOZ-08).
- Given I save the profile with no display name (`null` or left out), when it is saved, then my stored display name stays unchanged; a display name can only be changed to a non-empty one (1 to 80 characters after trimming), an empty one is refused with `input.invalid` on `displayName` (owner decision 2026-10-05). Saving the other settings never needs a name.
- Time zone, prefilled from the device (the device's zone is only the prefill and the fallback while none is chosen). Phases, due dates and reminders use it (NFR-08).
- Given I open "Profil" in "Konto" (`/account/profile`), then it is one page that shows the display name, the e-mail, the time zone, the wishlist buffer and the light zones as rows, each with its label; an unknown value says "unbekannt" with its label (Q08, P-08). While the device's zone is in use, the time zone row says "vom Gerät" (Q23). "Bearbeiten" in the top bar opens the form as a sheet; the form saves only on "Sichern", which is inactive until something changed (Q-42), and a saved group closes its sheet. The page has no other save (explicit save, Q23).
- Notifications can be switched on and off per occasion (US-MON-08).
- Global switches "Everything private" (US-SOZ-04) and "No recommendations" (US-EQU-11).
- Buffer of the wishlist warning (US-WUN-02): whole number 0 <!-- const: REPLENISH_BUFFER_LIMITS.min --> to 10 <!-- const: REPLENISH_BUFFER_LIMITS.max -->, 2 <!-- const: REPLENISH_BUFFER_LIMITS.default --> until changed (assumption, decided by the PO), 0 switches the warning off; `null` or left out keeps the stored value, a value outside the range or not a whole number is refused with `input.invalid` naming `replenishBuffer`. The wishlist warning and the Today list use the saved value at once.
- Global switch "Include my collection in the rarity of PflanzenDex" (US-POK-14): off until switched on (decided by the PO), `null` or left out keeps the stored value, anything but a boolean is refused with `input.invalid` naming `rarityConsent`.
- Motion: "Wie auf dem Gerät" (default) or "Bewegung aus" (US-QS-33); defined there, listed here so the settings stay in one list.

### US-ACC-03 · Guided onboarding · ✅ new

As a **plant keeper** I want to get to my first plant quickly.

Acceptance criteria:

- The onboarding asks for: locations (where plants stand), light zones (take over the default four levels or adjust), first plant. Order and scope are replaced by epic ONB: first plant first, locations and zones later with defaults (US-ONB-01, US-ONB-02); the other criteria stay valid.
- Every step can be skipped; the app is usable afterwards. Missing details are shown later as a hint, never as an error.
- Without a plant "Heute" shows a clear next action instead of an empty page (moved to Heute by US-QS-16, 2026-10-29).
- Given an account whose plants are all archived, when it opens "Heute", then it is a returning keeper: it gets the normal "Heute" with the day's tasks and "Zum Bestand" as the next action when nothing is due, never the onboarding for a new account (owner decision 2026-10-04). The onboarding is only for an account without active and without archived plants.

### US-ACC-04 · Export data and delete account · 🟨 new

As a **plant keeper** I want to be able to take my data with me or remove it completely.

Acceptance criteria:

- Export of all own data (specimens, measurements, treatments, wishlist, equipment, swap and friend data) in an open format; photos as files. The export is reproducible (same data, same file).
- Deleting the account removes all personal data, photos and sharing settings. Completed swaps remain with the swap partner with the stored display name, without any further connection.
- Deleting requires a confirmation and names what is removed. Running swaps are canceled (`canceled`, see US-SOZ-10).
- Given a species I proposed that a reviewer has decided, when I export my data, then the export holds the review case with its decision and reason, but not who decided (the reviewer's identity is another account's data, P-05; US-BES-10; issue 2914). The same holds for a correction I proposed (US-BES-16).
- Given the day of the last swap push to a requester (US-SOZ-12), when I export my data, then the export holds none of it: the row names another account (P-05), so it is not exported.
- Given a species whose approval an operator took back (US-BES-10), when a keeper writes on it (a specimen, a care profile or a swap handover), then the write is refused with `species_unknown` and writes nothing, also when it waited for the take-back; a take-back that finds another keeper's specimen or care profile on the species is refused and changes nothing (P-10, FR-BES-11; issue 3382).
- Given "Konto löschen" on the page "Daten und Datenschutz", when the keeper chooses it, then one alert "Konto löschen?" opens with "Abbrechen" as the default (it has the focus) and the red "Konto in 7 Tagen löschen"; the one line of text names the date ("Dein Konto und alle Daten werden am … gelöscht. Bis dahin kannst du es zurücknehmen."), and what goes and what stays stands once behind "Mehr erfahren" (Q14). The confirming button requests the deletion, and "Abbrechen" closes the alert and requests nothing. The alert asks to type no word and has no second step; the 7-day wait before the removal is the way back ("Löschung zurücknehmen", SG-SHEET-05, owner answer Q-153). Built in FX-41.7 (FX-72).
- Given a deletion is planned, then the page "Daten und Datenschutz" shows its date and "Löschung zurücknehmen" instead of "Konto löschen", the row "Daten und Datenschutz" of "Konto" names the date, and a banner "Löschung zurücknehmen" with the date stands on every other page until the deletion is withdrawn (issue 2056, P-10). While the banner stands, the news banner "Neu in PflanzenDéx" on "Heute" waits and counts nothing as seen; it shows on the first visit after the withdrawal (SG-SYS-02).
- Given the export has run, then its result line names the photos ("Fotos: n" or "Fotos: keine", header `X-Photo-Count`, owner answer Q-155) and says what the archive holds.
- Given a photo that cannot be read while the archive is sent, when the export is running, then the download fails and the archive is never completed without that photo (P-10, NFR-12, issue 3459).
- Given a deletion request, when its deadline is computed, then the deadline is the request instant plus one calendar month in UTC (GDPR Art. 12(3)); a shorter month ends on its last day, so a request of 31 January is due on 28 February (29 February in a leap year). The operator reads every date in UTC; no keeper's time zone is involved.
- Given an open deletion (its data not yet removed) or an identity removal still open, when now is within the last 7 days before its deadline (warning window, starting value, assumption), then the operator area lists it under "near" on the card "Fristen", and `GET /health/details` answers `degraded` with `checks.deletionDeadlines.status = "near"`.
- Given such an item whose deadline has passed, then it is listed under "past" and `GET /health/details` answers `degraded` with `checks.deletionDeadlines.status = "deadline_passed"`. The application has no incident tool yet (NFR-18 is open), so this health entry and the card are the record, and the runbook names the next steps (P-10).
- Given a deletion whose data and identity are removed, or that never had an identity, then it appears in neither list and does not change the health status.
- Given the deadline view, when the operator reads it, then it shows dates, the deletion log entry and the sign-in subject, never the account or its data (P-05); a plant keeper or a reviewer gets `access.denied`, and the database checks the operator role again.
- Given a due deletion and a configured identity service, when the job runs, then it removes the user at the identity service first, through an administrative interface that holds only the right to delete users (no realm administration), then erases the data and marks the log entry removed. Nothing is erased before the removal succeeds, so a retry still finds the account and its subject.
- Given the identity service answers that the user does not exist (404), then the removal counts as done and the job goes on.
- Given the identity service refuses (401, 403, 5xx) or does not answer, then the job fails with the error code `privacy.identity_removal_failed`, nothing is erased, and the job retries like its other steps (P-10).
- Given the identity service is not configured (one of its settings missing), then the API starts, the startup log names the missing settings without any value, the removal stays pending, and the operator removes the user by hand (runbook) and marks it in "Fristen".
- Given open identity removals, when the operator opens "Löschfristen", then each shows its sign-in subject and its completion time, in pages of five (as the invitation list does).
- Given an open identity removal, when the operator marks it removed, then the log entry is closed (`identity_removed_at` set, subject cleared). A second mark changes nothing and answers success; an unknown entry answers 404 `privacy.entry_not_found`; a plant keeper gets `access.denied` and nothing changes.
- Given the identity service settings, when the application answers, logs or writes the database, then the client secret appears nowhere.
- Given a species of the deleted keeper that another keeper's merged proposal named (US-BES-10), whose approval the operator took back, or that a seed cultivar names as its parent, when the erasure runs, then the erasure succeeds: the other keeper's merged case stays decided as merged and keeps the target's Latin name, and the cultivar stays without its link to the species (assumption, issue 3352).
- Given a deleted keeper whose own species proposal was merged into another species (US-BES-10), when the erasure runs, then the erasure succeeds: the merged proposal is removed with the account, and the merge target and the other keepers' species and cases stay as they were (assumption, issue 3369).

State of implementation (export): `GET /account/export` answers a ZIP archive with `data.json` (every table row the keeper owns, read from the database catalog so a new table is included automatically; the guard test `privacy/tables.test.ts` fails for a table that is neither exported nor listed with a reason) and `photos/<name>` (measurement photos and stored wish images). The same data gives the same bytes (sorted keys and rows, fixed dates in the archive). Credentials (push endpoint and keys) and the operator's tables are left out; a photo the store no longer holds is listed with `file: null` and counted in the header `X-Missing-Photos` (P-10); the header `X-Photo-Count` counts the photos in the archive, so the page names them after the download (Q-155). Function groups that are switched off are exported all the same. Friendships and swaps appear with the keeper's own side.

State of implementation (deletion): `POST /account/deletion` with `{ "confirm": true }` requests the deletion; nothing is removed for **7 days** (assumption, decided by the PO deputy: long enough to change one's mind, short enough for the GDPR deadline of one month), `DELETE /account/deletion` withdraws it, `GET /account/deletion` says whether and when. After the deadline the background job `privacy.delete_account` (repeatable, retries while the object store is down) empties the object store by account prefix (also photos no row names any more), removes the user at the identity service (when configured, see the criteria above), then calls `erase_account()`: running swaps are canceled with the cause `account_deleted` (visible to the partner), every table with an `account_id` loses the rows of the account (the generic test fills all tables with the module fixtures and checks that no row is left; a new table is covered by its foreign key and fails the test if it is not), friendships disappear on the partner's side, completed swaps stay with the partner with the stored display name and no connection (`other_id` null). Contributions to the shared catalog (FR-BES-14, E-12): approved species stay, anonymized (the creator of the review case becomes null); proposals nobody else can see are removed with the keeper's own specimens and care profiles that point at them. Catalog corrections (US-BES-16, ADR 0027; decided 2026-12-27): an accepted correction stays with its value and its source, and the reason the keeper typed is replaced by the neutral citation "keeper correction" in the provenance of the field, also in the copies a revert made; open and rejected corrections and all votes of the account are removed. No name or id of the keeper is shown to anybody. The log `deletion_log` keeps one anonymous row per deletion with the sign-in subject until the user is removed at the sign-in service. The removal is automated (Keycloak, realm `pflanzendex`): a service client with the realm role `manage-users` of `realm-management` only, configured by `IDENTITY_ADMIN_URL`, `IDENTITY_TOKEN_URL`, `IDENTITY_ADMIN_CLIENT_ID` and `IDENTITY_ADMIN_CLIENT_SECRET` (all four or none; a partial set is named at start). Success and "user not found" count as removed. Without the settings the stub `identityKept` answers pending, and the operator removes the user by hand and marks it. Why automated: the owner decided (issue 1673) that the removal must not wait for a manual step, and the right is limited to deleting users, so the API gets no realm administration. The operator card "Fristen" lists the near and passed deadlines and the open removals; marking a removal closes its log entry. Runbook: `docs/guides/operations/account-deletion.md`.

State of implementation (screens): "Konto" has one page "Daten und Datenschutz" (`/account/data`; the former `/account/measured` and `/account/privacy` lead to it) with the download ("Meine Daten herunterladen", the result line names the archive and the photos), "Konto löschen" as a red row set apart below it, and the alert described above; afterwards the page shows the date of the deletion with "Löschung zurücknehmen". Not tried by hand in a real browser yet (no test protocol).

### US-ACC-05 · Access by invitation only (initial phase) · 🟨 new

As an **operator** I want to limit access at the beginning.

Acceptance criteria:

- Registration only with a valid invitation code, as long as the operator has set it that way. Codes are single-use and expire.
- The operator sees the number of accounts, active users and cost per user (NFR-16), no content.
- Given the operator switches "registration only with invitation code", when the switch is saved, then the API stores the mode and changes nothing at the sign-in service. The identity client of the API needs no realm role beyond `manage-users` of `realm-management`.
- Given the API answers `GET /registration/mode` with `{ "invitationOnly": true }`, when a person opens the sign-up page of the sign-in service, then the page names the invitation code in one line before the first field: "Du brauchst einen Einladungscode. Du gibst ihn nach dem ersten Anmelden ein." Given the answer is `false`, then the page shows no such line.
- Given the API does not answer, answers with an error, or the page runs without its script, when a person opens the sign-up page, then the page shows no such line and the sign-up works as before.
- Given a request to `GET /registration/mode` with no sign-in, then the answer is 200 with `{ "invitationOnly": <true or false> }` and nothing else: no account, subject or code. It sends `Access-Control-Allow-Origin: *` (the sign-up page runs on the sign-in host) and `Cache-Control: public, max-age=30`.

Note (issue 2765): the sign-up page takes the API address from the web client's base URL plus `/api`, the way the deployment's proxy routes the API, unless the theme property `pdxApiUrl` is set. The first version (issue 2077) had the API write a realm attribute, which needed the realm role `manage-realm`; that version is withdrawn, and no realm setting is written any more.

Details (decided with the story):

- The operator switches "registration only with invitation code" on and off in the operator area. It is off by default, so nothing changes for existing installations until the operator switches it on. Existing accounts always sign in as before.
- A person who signed in at the sign-in service but has no account yet enters the code before the account is created. Without a valid code no account and no data exist.
- A code is unguessable (120 bits), shown to the operator exactly once, and valid for 7 days by default (assumption, starting value; the operator picks 1 to 30 days). The system stores only a hash of it. An unknown, used, expired or malformed code gets the same answer, so a refusal says nothing about which case it was.
- **Limit on redeeming a code** (issue 305; starting values, assumption: 5 attempts per subject and 20 per address and minute). A code has 120 bits, so the limit bounds the database work of an attempt, not guessing. Only a verified token is counted, and the subject is checked first; a refused attempt counts nowhere. The address is the first `X-Forwarded-For` value, which the front proxy sets, so it is only as good as that proxy.
  - Given a subject that has made five attempts in the last minute, when it redeems a sixth code, then it gets 429 `request.rate_limited` with `Retry-After` in seconds, the database is not asked, and the code stays unused.
  - Given 20 attempts from one address in the last minute, when a 21st comes from another subject, then it gets the same 429.
  - Given a forged or invalid token, then it gets 401 and uses up no attempt of its address.
- **Share a new code** (owner answer Q-146, finding F-0377, on file in the fix plan of 2026-12-14): given a new code that the operator sees once, then "Code teilen" stands next to it and hands the code to the device's share function.
- **Withdraw an open code** (owner decision Q-162, 2026-11-14; issue 2080):
  - Given an open code in the list, when the operator taps "Code zurückziehen" on it, then the code is withdrawn in one step, without a question. The row reads "Zurückgezogen · Rückgängig" in place for 8 s (starting value, assumption; SG-FEED-03, SG-SHEET-06).
  - Given "Rückgängig" within that time, then the code is open again with its old expiry. After that time the withdrawal is final.
  - Given a withdrawn code, when a person redeems it, then the person gets the same answer as for an unknown, used or expired code, and the attempt counts against the redeem limit like any other.
  - Given a used or expired code, then its row offers no "Code zurückziehen", and a withdraw request changes nothing.
  - Given a plant keeper or a reviewer, when they withdraw a code, then it is refused with `access.denied`; the database checks the operator role again. The write goes through a validating operation with an `Idempotency-Key` (P-03).
- **Every invitation in pages** (owner decision 2026-11-06, issue 1613): given more invitations than one page, when the operator pages through the invitation list, then every invitation is reachable, and none drops off at a fixed row cap (today 100 rows, migration 0018). Nothing disappears silently (P-10).
- **Friend invitation link** (US-SOZ-01). A friend code or link is no access invitation. The friend code uses the same code alphabet and the same 120 bits, and the system stores only its hash. Unlike an access code, a refused friend code tells which case it is (US-SOZ-01 IL-12). Redeeming a friend code has the same limit as redeeming an access code (US-SOZ-01 IL-15; assumption, decided by the PO deputy, revisable).
  - Given registration by invitation is on and a person without an account opens a friend link, then the person first creates the account with an access invitation code. The friend link does not replace it. After the account exists, the app opens the friend code in the same session (US-SOZ-01 IL-7).
- An account counts as active if it opened the app in the last 30 days (assumption, starting value).
- Only the operator role (not the reviewer role) uses the operator area; the database checks the role again. The operator sees counts and the state of invitations, never the content of an account.
- **Cost per user from a manual monthly figure** (owner decision 2026-10-05, until TE-10 measures costs automatically): the operator enters the real hosting cost of one month (amount from 0 to 1,000,000.00 with at most two decimals, currency as a three-letter ISO 4217 code, month not after the current month in UTC; limits are an assumption, starting value). There is one figure per installation; a new entry replaces the old one. Only the operator can enter it, the database checks the role again; it is no tenant data.
  - Given a figure and at least one active account, when the operator opens the overview, then the cost per user is the amount divided by the number of active accounts, rounded half up to whole cents, shown with the currency, the month and "manuell eingetragen".
  - Given no figure, or a figure and no active account, then the cost per user is "unbekannt" with the reason (no figure entered / no active users); nothing is invented (P-08). The entered figure stays visible in both cases. The sheet "Zahlen" does not repeat the monthly cost, and without a figure it offers the button "Kosten eintragen" under "unbekannt", which opens the cost layer.
  - Given a plant keeper or a reviewer, when they enter a figure, then it is refused with `access.denied` and nothing is stored.
  - Given a month after the current month, then it is refused with `operator_cost.month_in_future`; an invalid amount or currency with `input.invalid` on the field.
  - Given a saved figure, when the operator removes it with "Betrag entfernen" (a red plain button, SG-BTN-03), then the figure is deleted at once, and "Entfernt · Rückgängig" shows in its place (SG-SHEET-06, SG-FEED-03). The overview then shows the cost per user as "unbekannt" with the reason "kein Betrag eingetragen" (P-08). Owner decision 2026-11-14, issue 2066.
  - Given "Rückgängig" within the undo time of SG-FEED-03, then the removed figure is back unchanged. Assumption: the undo restores amount, currency and month.
  - Given a plant keeper or a reviewer, when they remove the figure, then it is refused with `access.denied` and nothing changes; the database checks the operator role again.

Not yet (why this story is 🟨): the cost per user comes from the manual monthly figure above; an automatic cost measurement (NFR-16, TE-10) does not exist. Closing the self-registration at the sign-in service itself (Keycloak realm setting) is an operator configuration, not part of the app: the owner decided to close it when the invitation phase starts and to switch "registration only with invitation code" on for public deployments (decision 2026-10-05, #298; the default stays off for local development and tests). The steps are in the runbook `docs/guides/operations/invitation-phase.md`; they can run only once a public deployment with its own sign-in service exists. Until then a stranger can still create a sign-in identity, but the app gives it no account and no data.

### US-ACC-06 · Several accounts on one device · ⬜ new

As a **plant keeper** I want to add a second account in the app and switch between my accounts without signing in again, for example a household account next to my own, or a test account next to my real one.

Acceptance criteria:

- Given I am signed in, when I choose "Add account" and sign in as another person, then both accounts are listed (display name and email) and the added one is active.
- Given two or more accounts on the device, when I pick another account, then the app shows that account's data at once and asks for no password while its sign-in is valid.
- Given I switched accounts, then nothing of the previous account is visible or reachable in the new one: views, cached data, drafts and the outbox are separate per account (P-04, P-05).
- Given I add an account that is already listed, then the app switches to it; no duplicate entry appears.
- Given I sign out of one account, then only that account leaves the device and its session ends; the others stay signed in. "Sign out of all accounts" removes every account from the device.
- Given a listed account whose sign-in has expired or was revoked ("sign out on all devices"), when I pick it, then I am asked to sign in again for that account only; the entry stays listed with the note that the sign-in has expired (P-10).
- Given the device holds the limit of accounts, when I add another, then I am told the limit and offered to sign out of one.

Details:

- **Limit:** 5 accounts per device.
- **Local only:** the account list lives on the device. The server learns nothing about other accounts on the same device and never links them (P-05); there is no merging of data and no sharing between own accounts.
- **Same guarantees per account:** each sign-in stays revocable from the account itself (US-ACC-01), and a revoked account stops working on this device at the latest at its next request.
- **Adding must show the sign-in form** even if the sign-in service still holds a session for another person, and must never end in the "already signed in with another user" page. Whether that needs a prompt option or ending the service session first is an implementation spike (Keycloak behavior with `prompt=login` and with registration); the result goes into the implementation PR. Result for sign-in (issue 667, 2026-11-06, read from the Keycloak 26.8.1 source, not run): a prompt option does not help, because the service refuses another person while the first session is alive; the session ends first, as in US-ACC-01. Registration with a live session of another person ends in the same refusal (measured 2026-11-06 on Keycloak 26.8.1 with the app, at the password step); decided: "Konto anlegen" ends that session first (US-ACC-01).
- **Silent pick-up (US-ACC-01) only applies when no account is stored on the device;** once accounts are listed, the list decides who is active.
- **The active account is remembered** across reloads; with several accounts and no remembered choice the app asks which one to use instead of guessing.
- **Offline:** switching between accounts with a valid sign-in works offline; adding an account needs a connection.
- **Out of scope:** account linking, one login for several people, and an "admin acts as another user" mode.

### US-ACC-07 · Demo account for showing the app (test host) · 🟨 new

As the **owner** of a test host I want a visitor to open a seeded demo account with one tap on the sign-in screen, so that I can show the installed app on a phone without typing credentials.

Acceptance criteria:

- Given the demo mode is off (the default), when a person opens the sign-in screen, then no demo button is shown, `GET /demo` answers 404 and `POST /demo/session` answers 404.
- Given the demo mode is on, when a person opens the sign-in screen, then the secondary button "Demo ausprobieren" is shown.
- Given the demo mode is on, when a person taps "Demo ausprobieren" once, then the app is signed in as the demo account with no typing, and the seeded plants, measurements, care rows, friends and catalog are visible.
- Given a tap, when the demo account was last reset more than 30 seconds ago, then the account is reset to the seed before the session starts. A tap inside those 30 seconds starts a session on the current state and resets nothing. Every entry therefore starts from the same state, and one visitor cannot make the reset run in a loop.
- Given a reset that failed or ran longer than 20 seconds, when a tap follows, then no session starts and the app answers `demo.reset_unavailable` (503) with a text that asks for a new tap; a tap inside the next 30 seconds runs no reset again, and a reset never overlaps another one.
- Given the session starts of all visitors together, when more than 20 come within one minute, then the next start is refused with 429 `request.rate_limited`. The count is not kept per visitor, so a caller cannot dodge it with new subjects.
- Given a demo session, when it reads or writes data, then it reaches only the rows of the demo account; no row of another account is visible or changed (P-04, P-05).
- Given a demo session, when it creates or redeems a friend code or a friend request, makes an invitation, registers with an invitation code, or makes or answers an offer, a match or a swap, then the app refuses with `demo.not_available` and nothing changes; the demo account links to no account of a real person (P-05). Reads of the demo account's own lists, feed and the public exchange still work.
- Given a demo session token, when it is sent to a route other than the protected API routes, then it is refused with 401. The AI interface and the sign-in service never accept it.
- Given a token that is not a demo session token of the current server (another subject, another issuer, another audience, expired, or signed with another key), then it is refused with 401, as before.
- Given a demo session, when the person asks to delete the account or to sign out on all devices, then the app refuses with `demo.not_available` and nothing changes.
- Given a visitor changed or deleted demo data, when the next visitor taps "Demo ausprobieren", then the data is the seed again.
- Given the demo session expires (after 12 hours), when the person uses the app, then the app returns to the sign-in screen, where the demo button is offered again. No error page is shown.
- Given the demo account, then it is admitted under invitation-only registration (US-ACC-05) without an invitation code.
- Given the value of `DEMO_MODE` is neither `on`, `off` nor empty, or it is `on` while `PFLANZENDEX_ENV` is neither `test` nor `local` (unset counts as neither), then the API does not start, and the reason is written to the log (P-10).

Details:

- **Switch:** the environment variable `DEMO_MODE` (`on`, `off` or unset; unset means off). Only the test host's compose overlay sets `on`; the production compose file has no switch.
- **Not a hardened public demo:** while the switch is on, anyone with the address can enter the demo account. The demo account holds no personal data and is not a real person's account.
- **Key:** the server signs demo session tokens with a key that exists only in memory. A restart of the server ends every demo session; the next tap starts a new one.
- **Token lifetime:** 12 hours (starting value, assumption).
- **Reset:** the seed of the three demo accounts (Anna, Ben, Clara) with synthetic subjects, plus the catalog species the seed plants point at. Photos are seeded only when object storage is configured.
- **Demo subjects:** the demo accounts never sign in at the sign-in service and have no identity there.
- **Shared sandbox:** the demo account is one account for every visitor. Visitors see each other's changes inside the 30 seconds of a reset window. A reset also ends the real friendships of the synthetic friends (Anna, Ben, Clara), because it removes their rows. The owner accepts this (security review #2972, item 4).
- **Production guard:** the environment variable `PFLANZENDEX_ENV` is set to `test` by the test overlay only. The API refuses `DEMO_MODE=on` on any other value, so a copied overlay on another host does not open the demo.
- **Out of scope:** a hardened public demo, rate limits for other routes, and the demo as a product feature.

## Requirements

| ID        | Requirement                                                                                                                                                                                                                                                                                                       | Status |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| FR-ACC-01 | Account data (email, display name) is stored separately from collection data and accessible only to the account itself.                                                                                                                                                                                           | ✅     |
| FR-ACC-02 | Every user-related row carries the account id from the first version on (P-04, NFR-09).                                                                                                                                                                                                                           | ⬜     |
| FR-ACC-03 | Passwords and credentials are never stored by ourselves if an established service manages them (NFR-10).                                                                                                                                                                                                          | ✅     |
| FR-ACC-04 | **Minimum age:** the minimum age for an account is 16, and it is confirmed at sign-up (owner decision 2026-12-27, E-12, ADR [0030](../../adr/0030-legal-basics-before-the-opening.md)). This is in place before the app becomes public (NFR-11, issue #48). Open: how a person confirms the age, and the wording. | ⬜     |
| FR-ACC-05 | The sign-in service must also serve as an authorization server for AI connections (OAuth with own scopes, consent page, revocation; E-03, FR-KI-13).                                                                                                                                                              | ⬜     |
| FR-ACC-06 | Several accounts on one device are isolated per account (data, caches, outbox, drafts) and each keeps its own revocable sign-in (US-ACC-06, P-04, P-05).                                                                                                                                                          | ⬜     |
