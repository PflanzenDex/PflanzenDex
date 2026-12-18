# Demo account on the test host (US-ACC-07)

The reset runs on the API pool, which connects as the schema owner (`pflanzendex_owner`, `DATABASE_URL` of `docker-compose.yml`); only
requests switch to the application role per transaction. The demo tests run as that owner under row security.

The test host can offer a demo account. On the sign-in screen a visitor taps "Demo ausprobieren" and lands in a seeded account
with plants, measurements, care rows, friends and the species catalog, without typing credentials. The owner uses it to show
the installed app on a phone. It is not a hardened public demo.

## The switch and its default

- `DEMO_MODE` is `on`, `off` or unset. Unset and `off` mean off. Any other value stops the API at its start, with the reason in
  the log.
- `DEMO_MODE=on` also stops the start unless `PFLANZENDEX_ENV` is `test` or `local`. Unset counts as neither, so a host that
  does not name itself gets no demo (security review #2972, finding 2).
- Only the test overlay `app/config/deploy/docker-compose.test.yml` sets `DEMO_MODE: "on"` and `PFLANZENDEX_ENV: test` for the API.
  The deploy workflow adds this overlay for the environment `test` only. The production stack is `docker-compose.yml` alone, which
  has neither line, so production stays off.
- Turning the demo off on the test host means removing the overlay line and deploying again. Nothing else changes; the account
  data stays in the database until the next reset.

The API checks the switch once at its start. A server that restarts with the switch off has no demo routes.

## Use on the phone

1. Open the address of the test host in the phone browser. The address is the public address of the test environment (`APP_URL`
   in the environment's variables).
2. On the sign-in screen tap "Demo ausprobieren". The app opens the demo account at once. No e-mail address and no password are
   asked.
3. To install the app, use the browser menu and choose "Zum Startbildschirm hinzufügen" (Android Chrome) or "Zum Home-Bildschirm"
   (Safari on iOS). The installed app starts in the same state: tap "Demo ausprobieren" if the sign-in screen shows.

The demo button is shown only while the server answers `GET /demo` with `enabled: true`. With the switch off, the button does not
appear.

## What resets and when

- Every tap on "Demo ausprobieren" resets the demo accounts to the seed, unless the last reset is less than 30 seconds old. A tap
  inside those 30 seconds starts on the current state, so a visitor cannot make the server reset in a loop.
- A reset that fails, or runs longer than 20 seconds (starting values, assumptions), starts no session: the tap answers "Die Demo
  lässt sich gerade nicht zurücksetzen" (503 `demo.reset_unavailable`). Taps inside the next 30 seconds do not run the reset again,
  and two resets never overlap.
- The session starts of all visitors together are limited to 20 per minute (starting value, assumption). The limit counts all
  callers together, so a caller cannot dodge it with new subjects. A start over the limit answers 429 `request.rate_limited`.
- The seed is the base demo data of `make db-seed` for three accounts: Anna (the account the session opens), Ben and Clara, with
  their plants, measurements, care rows, friends and an open friend request, plus the catalog species the plants point at.
- Photos are seeded only when object storage is configured on the server.
- A reset takes the seed's time (a few seconds, to be measured on the test host). The visitor waits on the button's busy state.
- The demo session lasts 12 hours. A start after that shows "Die Demo ist abgelaufen" on the sign-in screen; an app that is open
  at that moment shows "Deine Sitzung wurde beendet. Bitte melde dich neu an." instead. In both cases the button starts a new
  session. The expired demo sign-in is removed from the device, and the app does not ask the sign-in service.
- Signing out of the demo removes the demo sign-in from this device and shows the sign-in screen again. The sign-in service is not
  asked, so the sign-in of another account on the same device stays as it is.
- A restart of the API ends every demo session at once (the signing key exists only in memory). The next tap starts a new one.

## Security notes

- **Anyone with the address can enter the demo account while the switch is on.** The demo account holds no personal data, but a
  visitor can change it, and the next reset puts it back.
- The demo token opens the API as the demo account only. It is refused by every other token check: the sign-in service's
  verifier, the AI interface and any other audience.
- Account deletion and "sign out on all devices" are refused for the demo account (`demo.not_available`), so the next visitor can
  always enter.
- The demo session links to no other account. Its friend codes, friend requests, invitations (`POST /registration/invitation`),
  offers, matches and swaps are refused with `demo.not_available`, so no real account gets a friend, offer or swap through the demo.
  Reads of the demo account's own lists, its feed and the public exchange still work. Sharing of the synthetic accounts' own plants
  stays open: they have no link to a real account.
- The demo account is a shared sandbox: every visitor uses the same account. Visitors see each other's changes until the next reset.
- A reset removes the rows of the demo accounts, so any friendship between a demo account and a real account ends with it. The owner
  accepts this (security review #2972, item 4). The link refusal above keeps the demo session from making such a friendship; the
  seed's friendships among the three demo accounts come back with the next reset.
- The switch is refused by the API unless `PFLANZENDEX_ENV` is `test` or `local`, and the production stack has no switch. Check after
  a deploy that the demo is off where it must be off: `GET /demo` answers 404 when the switch is off.

## Checks

- With the switch off: `curl -s -o /dev/null -w '%{http_code}' https://<test host>/api/demo` prints `404`.
- With the switch on: the same call prints `200` and `{"enabled":true}`.
- The reset and the refusals are tested by `app/packages/api/src/demo/*.test.ts` (names carry US-ACC-07).

The design, the routes and the error code are in `docs/guides/reference/app.md`, "Demo account on the test host (US-ACC-07)".
