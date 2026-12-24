// Test double of one plant's repot reads and writes (US-BES-19): the plan, the observations and the repot, with the card
// reads of the collection page around them. The fake keeps the observations between the reads, as the API does.
import { render } from "@testing-library/react";
import { useEffect } from "react";
import { MemoryRouter, useLocation, useNavigate } from "react-router";
import { vi } from "vitest";
import type { RepotSign, SpecimenCard } from "@pflanzendex/core";
import { LayerHost } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { CollectionPage } from "../../../../collection-page/collection-page";
import { EMPTY_DISTRIBUTION } from "../../../../insights/distribution-test-helpers";
import { answerCardRead } from "../../../../specimens/tests/cards-fake";
import type { RepotPlanView } from "../../repot-api";

/** The plant of the tests: a plant, not a cutting, with no pot before a test names one. */
export const CARD: SpecimenCard = {
  id: "e1",
  name: "Bogenhanf",
  speciesId: "a1",
  marker: null,
  speciesName: "Dracaena trifasciata",
  status: "plant",
  location: "Regal Süd",
  lightZone: "Zone 3",
  lightZoneSource: "location",
  lightNeedUnknown: false,
  caughtAt: "2026-09-01",
  photo: null,
  lastMeasurement: null,
  treatment: null,
  provenance: null,
  moreTreatments: 0,
};

/** A plan without hints: repotted in March, growth phase, no pot (US-BES-19). */
export const PLAN: RepotPlanView = {
  specimenId: "e1",
  status: "plant",
  hidden: false,
  equipmentOff: false,
  hints: [],
  lastRepot: "2026-03-05",
  phase: "growth",
  seasonAdvice: null,
  currentPot: null,
  freePots: [],
};

export type Post = { path: string; body: Record<string, unknown> };
type Refusal = { status: number; body: unknown };

const json = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

/** The day an observation is ticked in the tests (the keeper's local day of this suite). */
const TICKED_ON = "2026-11-07";

/** The plan with one observation ticked or cleared (US-BES-19): a sign hint is derived from the ticks. */
function withSign(plan: RepotPlanView, sign: RepotSign, ticked: boolean): RepotPlanView {
  const rest = plan.hints.filter((h) => h.reason !== sign);
  return {
    ...plan,
    hints: ticked
      ? [...rest, { reason: sign, tickedOn: TICKED_ON, source: "keeper_observation" }]
      : rest,
  };
}

/** The plan with the pot that a write of "Topf erfassen" created (US-QS-32, F-0199). */
function withPot(plan: RepotPlanView, body: Record<string, unknown>): RepotPlanView {
  const pot = { id: "p-new", name: String(body["name"]), diameterCm: body["diameterCm"] ?? null };
  return { ...plan, freePots: [...plan.freePots, pot as RepotPlanView["freePots"][number]] };
}

/** The reads of the page: the plan, the lists around it and the cards of the collection. */
async function answerRead(
  u: URL,
  state: { plan: RepotPlanView; card: SpecimenCard; planFails: boolean; planDelayMs: number },
): Promise<Response> {
  const path = u.pathname;
  if (path === "/specimens/e1/repot-plan" && state.planDelayMs > 0)
    await new Promise((resolve) => setTimeout(resolve, state.planDelayMs));
  if (path === "/specimens/e1/repot-plan")
    return state.planFails
      ? json(500, { error: { code: "system.unexpected", text: "Unerwartet." } })
      : json(200, state.plan);
  if (path === "/locations") return json(200, { locations: [] });
  if (path === "/care-profiles") return json(200, { entries: [] });
  if (path === "/specimens/archived") return json(200, { archived: [] });
  if (path === "/specimens/distribution") return json(200, EMPTY_DISTRIBUTION);
  return (await answerCardRead(u, [state.card])) ?? json(404, {});
}

/**
 * The API of the plant: the plan (`GET /specimens/e1/repot-plan`), the observations (`POST .../repot-signs`) and the repot
 * (`POST .../repot`), plus the card reads of the collection page. The refusal options answer the writes with an error.
 * Returns the writes that were sent.
 */
export function fakeRepotServer(
  opt: {
    plan?: Partial<RepotPlanView>;
    card?: Partial<SpecimenCard>;
    planFails?: boolean;
    signRefusal?: Refusal;
    /** Only the first observation write is refused; the next one (a retry) is written (US-QS-32). */
    signRefusalOnce?: boolean;
    repotRefusal?: Refusal;
    /** The write of a new pot (`POST /equipment`) is refused (US-QS-32, F-0199). */
    potRefusal?: Refusal;
    /** What the plan says after the first refused repot: the plan changed while the form was open (US-QS-32). */
    planAfterRefusal?: Partial<RepotPlanView>;
    /** The plan is read slowly once a pot was written (ms): the sheet closes before the list shows the pot (US-QS-32). */
    planDelayAfterPotMs?: number;
    /** The plan is read slowly from the start (ms): the pots of the form are still loading (US-BES-19). */
    planDelayMs?: number;
  } = {},
): Post[] {
  let plan: RepotPlanView = { ...PLAN, ...opt.plan };
  const card: SpecimenCard = { ...CARD, ...opt.card };
  const posts: Post[] = [];
  let signRefused = false;
  let planDelayMs = opt.planDelayMs ?? 0;
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url, init) => {
      const u = new URL(String(url));
      const path = u.pathname;
      if (init?.method === "POST") {
        const body = JSON.parse(String(init.body)) as Record<string, unknown>;
        posts.push({ path, body });
        if (path === "/specimens/e1/repot-signs") {
          if (opt.signRefusal && (!opt.signRefusalOnce || !signRefused)) {
            signRefused = true;
            return json(opt.signRefusal.status, opt.signRefusal.body);
          }
          plan = withSign(plan, body["sign"] as RepotSign, body["ticked"] === true);
          return json(200, { specimenId: "e1", signs: [] });
        }
        if (path === "/equipment") {
          if (opt.potRefusal) return json(opt.potRefusal.status, opt.potRefusal.body);
          plan = withPot(plan, body);
          planDelayMs = opt.planDelayAfterPotMs ?? 0;
          return json(201, { equipment: { id: "p-new", type: "Pot", name: body["name"] } });
        }
        if (path === "/specimens/e1/repot") {
          if (opt.repotRefusal) {
            if (opt.planAfterRefusal) plan = { ...plan, ...opt.planAfterRefusal };
            return json(opt.repotRefusal.status, opt.repotRefusal.body);
          }
          return json(200, { id: "e1", status: "plant", repottedAt: TICKED_ON, pot: null });
        }
        return json(404, {});
      }
      return answerRead(u, { plan, card, planFails: opt.planFails === true, planDelayMs });
    }),
  );
  return posts;
}

/**
 * The collection page with the plant of the fake server, opened at `at` (a tab or a part in the address, US-BES-19). `host`
 * puts the frame of the app around it, which tells an address that names no sheet (US-QS-32).
 */
export function renderCollection(
  at = "/collection?view=plants",
  options: { where?: boolean; host?: boolean } = {},
) {
  const page = (
    <CollectionPage api="http://api" token={async () => "tok"} onSpeciesChoose={vi.fn()} />
  );
  return render(
    <MemoryRouter initialEntries={[at]}>
      {options.host ? <LayerHost>{page}</LayerHost> : page}
      {options.where ? <Where /> : null}
    </MemoryRouter>,
  );
}

/** The system Back of the router in a test that follows the address (`where`): set once `Where` has mounted. */
export const router: { back: () => void } = {
  back: () => {
    throw new Error("renderCollection was not called with where: true");
  },
};

/** The address of the router, as text, and its Back for the test (`router.back`). */
function Where() {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    router.back = () => void navigate(-1);
  }, [navigate]);
  return <span data-testid="address">{`${pathname}${search}`}</span>;
}

/** The reads of the plan the page sent so far. */
export const planReads = () =>
  vi
    .mocked(fetch)
    .mock.calls.filter(([url]) => new URL(String(url)).pathname === "/specimens/e1/repot-plan");
