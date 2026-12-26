import { LayerHost } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import type { ReactNode } from "react";
import { Navigate, useLocation, useSearchParams, type To } from "react-router";
import { useFeature } from "@/shared/data";
import { useIsLg } from "@/shared/platform/visibility/use-lg-breakpoint";
import { PageHeader } from "@/shared/patterns/navigation/page-header/page-header";
import {
  largeTitleRow,
  largeTitleStyle,
  largeTitleText,
} from "@/shared/patterns/navigation/nav-item";
import { PROFILE_LAYER, type Account } from "@/account";
import { PATHS, type AccountSection } from "@/shared/patterns/navigation/navigation/navigation";
import {
  accountPageOf,
  legacyTopicAddress,
} from "@/shared/patterns/navigation/navigation/account-address";
import { cn } from "@/shared/lib/utils";
import { texts } from "@/shared/lib/text-rules/texts";
import { AccountIndex } from "./account-index/account-index";
import table from "./account-area.de.json";
import {
  ACCOUNT_SECTIONS,
  movedSectionOf,
  indexClass,
  isOff,
  sectionOf,
} from "./account-model/account-model";
import { SectionView, TopicView } from "./section-view/section-view";
import { useReturnFocus } from "./account-model/use-return-focus";
import { PageSections } from "@/shared/patterns/layout/page-sections/page-sections";

const t = texts(table);

type Token = () => Promise<string | undefined>;

type Props = {
  api: string;
  token: Token;
  account: Account;
  error?: string;
  /** "Auf allen Geräten abmelden" runs (US-ACC-01): its control shows busy and ignores a second press. */
  everywhereBusy?: boolean;
  /** Its failure, with the retry that repeats it (US-QS-32). */
  everywhereError?: string;
  onSignOut: () => void;
  onEverywhereSignOut: () => void;
  /** The overview "Was die App kann" (US-ONB-06) from the shell, which no area imports; without it the section is missing. */
  overview?: ReactNode;
};

/**
 * The old address of a layer that is a page now (US-QS-17): the form of the profile was a layer of Einstellungen (issue
 * 2014), a topic that only reads or switches was a layer of its section (issue 1855). The rest of the search stays.
 */
function movedLayerOf(open: AccountSection, params: URLSearchParams): To | null {
  const sheet = params.get("sheet");
  if (open === "settings" && sheet === PROFILE_LAYER)
    return `${PATHS.account}/${ACCOUNT_SECTIONS.profile}?sheet=${PROFILE_LAYER}`;
  const pathname = legacyTopicAddress(open, sheet);
  if (pathname === null) return null;
  const rest = new URLSearchParams(params);
  rest.delete("sheet");
  return { pathname, search: rest.toString() };
}

/**
 * Where an address leads on, or `null` when it is shown as it is: the old address of a layer to its page (not from a page),
 * a former anchor to its section (US-QS-14), an unknown address or a section that is off (`away`) to the index.
 */
function redirectOf(at: {
  pathname: string;
  hash: string;
  open: AccountSection | undefined;
  onPage: boolean;
  params: URLSearchParams;
  away: boolean;
}): To | null {
  const layer = at.onPage || at.open === undefined ? null : movedLayerOf(at.open, at.params);
  if (layer) return layer;
  const moved = movedSectionOf(at.pathname, at.hash);
  if (moved) return `${PATHS.account}/${ACCOUNT_SECTIONS[moved]}`;
  return at.away ? PATHS.account : null;
}

/** The page title: "Konto" is the h1 of the index; beside a section it is a paragraph, shown from 1280 px or 1024 px. */
function KontoTitle(props: { open: AccountSection | undefined; byDefault: boolean }) {
  // The start page of the tab: its title is the large title, in the bar once the content scrolls (US-QS-32, SG-HEAD-01).
  if (props.open === undefined) return <PageHeader large title={t("title")} />;
  // The row is a size container, so the title shrinks like the large title of the header does, never below Title 2 at 200 % text (SG-TYPE-04).
  return (
    <div className={cn("hidden", largeTitleRow, props.byDefault ? "lg:block" : "xl:block")}>
      <p className={cn("m-0", largeTitleText)} style={largeTitleStyle(t("title"))}>
        {t("title")}
      </p>
    </div>
  );
}

/**
 * The destination "Konto" (US-QS-17): an index of its sections like the settings app of a phone. `/account` shows the
 * index, `/account/<section>` the section as a view of its own with one main heading, `/account/<section>/<topic>` the page
 * of one topic that only reads or switches (the old `?sheet=` address leads there); on a wide screen (1280 px) the index
 * stands beside the open view. Back to the index puts the focus on the row the keeper came from. Former
 * anchors (`/account#erfolge`) lead to the matching section; unknown segments and sections that are off lead to the
 * index. The old address of "Einstellungen" leads to its section (US-QS-14). Invitations to friends belong to
 * "Freunde" (US-SOZ), not to the account, so there is no section for them.
 */
export function AccountArea(props: Props) {
  const { pathname, hash } = useLocation();
  const section = sectionOf(pathname);
  const page = accountPageOf(pathname);
  const ai = useFeature("ai");
  // The keeper's switch of the achievements (US-ONB-09): off, the section and its row are gone.
  const achievements = useFeature("achievement_views");
  const [params] = useSearchParams();
  const isLg = useIsLg();
  // The section the keeper chose. From 1024 px an address without one shows Einstellungen in the pane beside the index,
  // so no pane stays empty (US-QS-17, #1027); below 1024 px the index is the page.
  const chosen = section === "unknown" ? undefined : section;
  const byDefault = chosen === undefined && isLg;
  const open = chosen ?? (byDefault ? "settings" : undefined);
  useReturnFocus(chosen);

  const away = section === "unknown" || isOff(open, ai, achievements, props.overview !== undefined);
  const to = redirectOf({ pathname, hash, open, onPage: page !== null, params, away });
  if (to !== null) return <Navigate to={to} replace />;

  // Konto is one scroll view like every page (US-QS-17, SG-LIST-02): the page scrolls, and only the sheets inside it scroll.
  return (
    <div className="flex min-h-0 min-w-0 flex-col">
      <PageSections fill>
        <KontoTitle open={open} byDefault={byDefault} />
        <PageSections side fill>
          <div className={indexClass(open, byDefault)}>
            <AccountIndex
              api={props.api}
              token={props.token}
              account={props.account}
              current={open}
              hasOverview={props.overview !== undefined}
              onSignOut={props.onSignOut}
              onEverywhereSignOut={props.onEverywhereSignOut}
              {...(props.error ? { error: props.error } : {})}
              {...(props.everywhereBusy ? { everywhereBusy: true } : {})}
              {...(props.everywhereError ? { everywhereError: props.everywhereError } : {})}
            />
          </div>
          {open !== undefined ? (
            <LayerHost className="min-h-0 min-w-0 flex-1">
              {page ? (
                <TopicView key={pathname} {...props} page={page} />
              ) : (
                <SectionView {...props} section={open} byDefault={byDefault} />
              )}
            </LayerHost>
          ) : null}
        </PageSections>
      </PageSections>
    </div>
  );
}
