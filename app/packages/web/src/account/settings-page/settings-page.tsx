import { useCallback, type ReactNode } from "react";
import { useLocation } from "react-router";
import { texts } from "@/shared/lib/text-rules/texts";
import { LayerHost, LayerSheet } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { PageHeader } from "@/shared/patterns/navigation/page-header/page-header";
import { CalmModeSection } from "../../achievements";
import { LoadFrame } from "@/shared/patterns/states/request-state/load-frame/load-frame";
import { loadProfile, type AccountProfile } from "../api/account-api";
import { GroupedList, GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import {
  ACCOUNT_TOPICS,
  accountTopicLink,
  accountTopicTitle,
} from "@/shared/patterns/navigation/navigation/account-address";
import { Skeleton, SkeletonGroup } from "@/shared/ui/skeleton";
import { SettingsRow } from "./groups/settings-row/settings-row";
import { SettingsPageSkeleton } from "./settings-page.skeleton";
import { SETTINGS_LAYER } from "../index";
import {
  SettingsTopic,
  useSettingsRows,
  type SettingsLayer,
  type SettingsTopicName,
} from "./use-settings-layers/use-settings-layers";
import table from "./settings-page.de.json";
import { PageSections } from "@/shared/patterns/layout/page-sections/page-sections";

const ui = texts(table);

type Token = () => Promise<string | undefined>;

/** The layers of the groups that are filled in; the sheet register reads the ids from this list (SR-2). */
const LAYER_IDS = [SETTINGS_LAYER.wishlist, SETTINGS_LAYER.light] as const;

const row = (l: SettingsLayer) => (
  <SettingsRow key={l.id} id={l.id} title={l.title} value={l.value} />
);

/** The row of a topic that opens as a page (SG-NAV-04): its name and current value. */
function TopicRow({ topic, value }: { topic: SettingsTopicName; value: ReactNode }) {
  const { pathname } = useLocation();
  const link = accountTopicLink("settings", topic, pathname);
  return (
    <GroupedRow
      id={link.id}
      to={link.to}
      linkState={link.state}
      title={accountTopicTitle(topic)}
      meta={value}
    />
  );
}

/**
 * Three flat groups, 24 px apart (SG-SHAPE-07, US-QS-32): what reaches the keeper, how the app treats them, and the values
 * the keeper enters. A setting that applies at once and is one switch is a row of the list (SG-CTRL-02): the calm mode. The
 * choices "Tastenkürzel" and "Bewegung" share the page "Bedienung" (owner decision 2026-11-28, DS-58). Topics that switch
 * at once are pages; the two groups that are filled in and saved are layers (issue 1855). `after` is a last group of the
 * host, for example the way to the locations.
 */
function Groups(props: { api: string; token: Token; profile: AccountProfile; after?: ReactNode }) {
  const { values, layers } = useSettingsRows(props.api, props.token, props.profile);
  const topicRow = (topic: SettingsTopicName) => (
    <TopicRow key={topic} topic={topic} value={values[topic]} />
  );
  return (
    <>
      <PageSections>
        <GroupedList>
          {topicRow("notifications")}
          {topicRow("privacy")}
        </GroupedList>
        <GroupedList>
          {topicRow("style")}
          <CalmModeSection api={props.api} token={props.token} />
          {topicRow("control")}
        </GroupedList>
        <GroupedList>
          {row(layers.wishlist)}
          {row(layers.light)}
        </GroupedList>
        {props.after}
      </PageSections>
      {LAYER_IDS.map((id) => (
        <LayerSheet key={id} id={id} title={layers[id].title} editsStored>
          {layers[id].body}
        </LayerSheet>
      ))}
    </>
  );
}

/**
 * The settings (US-ACC-02) as three grouped lists of rows with their current values (US-QS-17, US-QS-32): a topic that only
 * switches opens as a page (`/account/settings/<topic>`, `topic`), Wunschliste and Licht open as layers (`?sheet=<group>`)
 * with their own "Sichern". The profile is a page of its own (`ProfilePage`, issue 2014). With `host` (a section of
 * "Konto", US-QS-14) the page has no title of its own: the bar names the section (issue 2231). `after` is a group that
 * follows the settings, for example the way to the locations.
 */
export function SettingsPage(props: {
  api: string;
  token: Token;
  topic?: string | undefined;
  host?: boolean;
  after?: ReactNode;
}) {
  const load = useCallback((t: string) => loadProfile(props.api, t), [props.api]);
  const loading = ui("loading");
  const topic = ACCOUNT_TOPICS.settings.find((name) => name === props.topic);
  return (
    // The layers beside the list, not inside it (US-QS-15).
    // A hosted page sits in the frame of "Konto", which has a given height: from 1024 px the host may be lower than its content
    // (`lg:min-h-0`), so a pushed page in the pane beside the list takes the height that is left and scrolls inside (US-QS-15, DS-59), and it
    // does not grow (no `flex-1`). Below 1024 px there is no pane: the host keeps the height of its list, so at 200 % text the
    // frame scrolls (US-QS-15, issue 2691). A layer is a centred dialog and takes no room here (US-QS-32).
    <LayerHost className={props.host === true ? "lg:min-h-0" : undefined}>
      <PageSections>
        {props.host !== true && <PageHeader title={ui("page.heading")} />}
        <LoadFrame
          queryKey={["account", "profile"]}
          fresh
          token={props.token}
          load={load}
          loadingText={loading}
          loadingFallback={
            topic ? (
              <SkeletonGroup label={loading} className="min-w-0">
                <Skeleton className="h-40 w-full rounded-card" />
              </SkeletonGroup>
            ) : (
              <SettingsPageSkeleton label={loading} />
            )
          }
        >
          {(profile) =>
            topic ? (
              <SettingsTopic api={props.api} token={props.token} profile={profile} topic={topic} />
            ) : (
              <Groups
                api={props.api}
                token={props.token}
                profile={profile}
                {...(props.after === undefined ? {} : { after: props.after })}
              />
            )
          }
        </LoadFrame>
      </PageSections>
    </LayerHost>
  );
}
