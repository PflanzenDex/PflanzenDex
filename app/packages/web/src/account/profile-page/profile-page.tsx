import { useCallback } from "react";
import { GroupedList, GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import { LayerSheet } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { Banner } from "@/shared/patterns/states/banner/banner";
import { LoadFrame } from "@/shared/patterns/states/request-state/load-frame/load-frame";
import { texts } from "@/shared/lib/text-rules/texts";
import { Skeleton, SkeletonGroup } from "@/shared/ui/skeleton";
import { loadProfile, type Account, type AccountProfile } from "../api/account-api";
import { ProfileGroup } from "../settings-page/groups/form-groups/form-groups";
import { timeZoneValue } from "../settings-page/groups/group-values";
import { nameValue } from "../settings-page/groups/row-values";
import { useProfileSaver } from "../settings-page/groups/profile-saver";
import table from "./profile-page.de.json";
import { PageSections } from "@/shared/patterns/layout/page-sections/page-sections";
import { Stack } from "@/shared/patterns/layout/stack/stack";

const t = texts(table);

type Token = () => Promise<string | undefined>;

const NOTICE = "rounded-lg border border-warning-border bg-warning p-3 text-warning-foreground";

/** What needs attention before anything else: the unconfirmed e-mail address and the error of the last sign-in step. */
function Notices(props: { account: Account; error?: string | undefined }) {
  return (
    <>
      {!props.account.emailConfirmed && (
        <p role="alert" className={NOTICE}>
          {t("unconfirmed")}
        </p>
      )}
      {props.error && <Banner variant="error">{props.error}</Banner>}
    </>
  );
}

/** The three facts as a grouped list of plain rows; an unknown value names what it is (SG-STATE-06, Q08, Q23). */
function Facts(props: { saved: AccountProfile; email: string }) {
  return (
    <GroupedList>
      <GroupedRow title={t("row.name")} trailing={nameValue(props.saved.displayName)} />
      <GroupedRow title={t("row.email")} trailing={props.email} />
      <GroupedRow
        title={t("row.zone")}
        trailing={timeZoneValue(props.saved.timeZone).replaceAll("/", "/\u200b")}
      />
    </GroupedList>
  );
}

/** The facts, and beside them the layer that "Bearbeiten" in the bar opens: the form of the name and the time zone. */
function Profile(props: { api: string; token: Token; profile: AccountProfile; email: string }) {
  const saver = useProfileSaver(props.api, props.token, props.profile);
  return (
    <>
      <Facts saved={saver.saved} email={props.email} />
      <LayerSheet id="profile" title={t("title")} editsStored>
        <ProfileGroup saver={saver} />
      </LayerSheet>
    </>
  );
}

function ProfileSkeleton() {
  return (
    <SkeletonGroup label={t("loading")} className="min-w-0">
      <Stack dense>
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-12 w-full" />
        ))}
      </Stack>
    </SkeletonGroup>
  );
}

/**
 * The page "Profil" of "Konto" (US-ACC-02, US-QS-32, issue 2014): its facts (Anzeigename, E-Mail, Zeitzone) as a grouped list and
 * "Bearbeiten" in the bar, which opens the form in a layer (`?sheet=profile`); there is no greeting card and no second "Profil"
 * in the settings. Its notices come first: the unconfirmed e-mail address and the error of the last sign-in step. The layer
 * lands in the frame of the account area (`LayerHost`, US-QS-15).
 */
export function ProfilePage(props: {
  api: string;
  token: Token;
  account: Account;
  error?: string | undefined;
}) {
  const load = useCallback((tok: string) => loadProfile(props.api, tok), [props.api]);
  return (
    <PageSections>
      <Notices account={props.account} error={props.error} />
      <LoadFrame
        queryKey={["account", "profile"]}
        fresh
        token={props.token}
        load={load}
        loadingText={t("loading")}
        loadingFallback={<ProfileSkeleton />}
      >
        {(profile) => (
          <Profile
            api={props.api}
            token={props.token}
            profile={profile}
            email={props.account.email}
          />
        )}
      </LoadFrame>
    </PageSections>
  );
}
