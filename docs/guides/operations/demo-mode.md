# Demo account on the test host (US-ACC-07)

**Status: blocked. Keep the switch off until the reset has a privileged connection.** The API connects as the application role
`pflanzendex_app`. A reset run as that role fails with `permission denied for table account_role` (checked against a local
test database with `SET ROLE pflanzendex_app`), so the demo accounts cannot be seeded on a test host. The test overlay's
`DEMO_MODE: "on"` line must not be deployed until the reset runs (see the decision in the pull request).

The test host can offer a demo account. On the sign-in screen a visitor taps "Demo ausprobieren" and lands in a seeded account
with plants, measurements, care rows, friends and the species catalog, without typing credentials. The owner uses it to show
the installed app on a phone. It is not a hardened public demo.

## The switch and its default

- `DEMO_MODE` is `on`, `off` or unset. Unset and `off` mean off. Any other value stops the API at its start, with the reason in
  the log.
- `DEMO_MODE=on` together with `PFLANZENDEX_ENV=prod` or `production` also stops the start.
- Only the test overlay `app/config/deploy/docker-compose.test.yml` sets `DEMO_MODE: "on"` for the API. The deploy workflow adds
  this overlay for the environment `test` only. The production stack is `docker-compose.yml` alone, which has no such line, so
  production stays off.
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
- The demo account is otherwise an ordinary account. Friend, sharing and swap routes work for it as for any account, so a visitor
  can reach what an ordinary account can reach. Keep the test host's friend codes and swap offers free of real personal data.
- The switch is refused in a production environment by the API, and the production stack has no switch. Check after a deploy
  that the demo is off where it must be off: `GET /demo` answers 404 when the switch is off.

## Checks

- With the switch off: `curl -s -o /dev/null -w '%{http_code}' https://<test host>/api/demo` prints `404`.
- With the switch on: the same call prints `200` and `{"enabled":true}`.
- The reset and the refusals are tested by `app/packages/api/src/demo/*.test.ts` (names carry US-ACC-07).

The design, the routes and the error code are in `docs/guides/reference/app.md`, "Demo account on the test host (US-ACC-07)".
