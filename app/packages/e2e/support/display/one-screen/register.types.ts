// The types of the screen register of the one-screen gate (issue 2431): what an entry of screens.json holds. Types only; the
// register is in register.ts and the checks of its kinds, states and families in register.check.ts.

/**
 * One click: by CSS selector or by role and name (exact, or `re` as a case-insensitive pattern). `nth` picks the match
 * (from 0). `select` chooses the option with that value of a select instead of clicking it; `key` presses that key on the
 * page instead, e.g. Escape closes a layer that has no close button on a phone (issue 1378). `loaded` does nothing on the
 * page: it waits until the page has loaded an address that holds that text (an answer it asked for, or a file of the build),
 * before a tap that opens a place which shows its note only with both there (US-ONB-07, issue 3275).
 */
export interface Step {
  css?: string;
  role?: string;
  name?: string;
  re?: string;
  nth?: number;
  select?: string;
  key?: string;
  loaded?: string;
}

/**
 * The order of two loads that the gate fixes (US-ONB-07, issue 3275): the request whose address holds `request` goes on only
 * once the page has loaded the file of the build whose address holds `until`, with the files that it imports. A note of a
 * page shows only with its answer and its code there at the first draw; the installed app has its code in its cache, so the
 * code is there before the server's answer.
 */
export interface Hold {
  request: string;
  until: string;
}

/**
 * The destination that the bottom bar selects on a screen (US-QS-32, SG-NAV-01, F-0219): one of the destinations of the shell. A
 * destination that the bar holds in its drawer ("Prüfliste", "Betreiber", or "Konto" with a long bar) is selected as "Mehr".
 */
export type Tab = "today" | "collection" | "discover" | "friends" | "account";

/** What a view is (issue 2431): its rules are the required states of REQUIRED_STATES in register.check.ts. */
export type Kind = "overview" | "list" | "table" | "sheet" | "card-row" | "deck";

/** The state a register entry measures (issue 2431). `many` is the state of every view that has no state of its own. */
export type State = "empty" | "one" | "many" | "due-hints" | "error" | "card" | "fitting" | "half";

/**
 * The precondition of a state (issue 2431): checked after the steps, before the measure. `text` or `css` must be on the page
 * (`count`: at least that many matches); `absent: true` means it must not be (an empty state). A miss is a seed gap: the test
 * fails with "seed gap: <screen>: …", names no rule and is never baselined (#2350, #2427).
 */
export interface Expect {
  text?: string;
  css?: string;
  count?: number;
  absent?: boolean;
}

/**
 * The answer of the gate to one write that a step triggers (issue 2622). The gate aborts every write, so a state that only the
 * refusal of a write shows (the notice "Schon angefragt" after "Ablehnen" on an offer that the keeper asked for already) is out of
 * reach of its click. The request of `method` to `path` (the segments of the API path; `*` stands for one segment) gets this
 * status and body from the gate and never reaches the API, so nothing is written.
 */
export interface Reply {
  method: "PUT" | "POST" | "DELETE";
  path: string;
  status: number;
  body: unknown;
}

// One screen: a view, layer, dialog or sign-in page. `route`: the route pattern when a click leads elsewhere; `layerFile`:
// the source file of its LayerSheet; `capExempt`: why the 1920 px cap does not apply; `sidewaysExempt`: why a region of it
// deliberately scrolls sideways (the page itself never may); `unstable`: why its content changes between runs (it is never
// reported as fitting now, only as new or worse). `test4` is the gate account with more than 100 plants (issue 1378), `test5`
// and `test6` are the hint accounts with one plant, style few and a calm hint due (issue 2384): `test5` shows
// `first_plant_saved` on the plant layer, `test6` `first_measurement` in "Verlauf"; both show `function_unlocked` on Heute.
// `test7` is the empty account (issue 2500): no plant, wish or friend, so the empty states of the Sammlung (plants and species)
// are on it.
// Issue 2431: `kind` is what the view is and `state` the state this entry measures; `family` groups the states of one view;
// `fail` is a path whose GET is refused (the error state); `reply` answers one write of a step (see Reply); `expect` is the
// precondition; `sizes` names the sizes of a new state (three; no field means every size of SIZES).
// US-QS-32 (issue 2748, SG-NAV-04, SG-NAV-05): `tab` is the destination that the bottom bar selects on the screen (`null`: none, as on
// the welcome page), and `parent` the address (path and query) that the back chevron, Back of the browser, Escape on a sheet and
// a reload land on (`null`: the screen is a page of a destination itself, with no way back). A sheet's parent is its page.
// #2710 (US-QS-27): `storage` presets keys of the localStorage of the app before the page loads, so a state that depends on what
// the device has stored is reachable (the seen list of the news, empty: Heute shows the banner "Neu in PflanzenDéx"). The value
// replaces what the signed-in session holds, on every load. `hold`: see Hold.
export interface Screen {
  id: string;
  account: "test" | "test2" | "test3" | "test4" | "test5" | "test6" | "test7" | "anon";
  path: string;
  steps?: Step[];
  route?: string;
  layerFile?: string;
  title?: string;
  capExempt?: string;
  sidewaysExempt?: string;
  unstable?: string;
  kind: Kind;
  state: State;
  family?: string;
  fail?: string;
  reply?: Reply;
  expect?: Expect;
  sizes?: string[];
  storage?: Record<string, string>;
  hold?: Hold;
  tab?: Tab | null;
  parent?: string | null;
}
