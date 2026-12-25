import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { useIsLg } from "@/shared/platform/visibility/use-lg-breakpoint";
import { claimTitle } from "@/shared/platform/routing/route-focus/view-start";
import { AreaSection } from "@/app/destinations/area-parts/area-section/area-section";
import { headingId } from "@/app/destinations/area-parts/area-section/use-section-anchor";
import { PageHeader } from "@/shared/patterns/navigation/page-header/page-header";
import { ShortcutHelpButton } from "@/shared/platform/device/keyboard/shortcut-overview/shortcut-overview";
import { pageTitle } from "@/shared/patterns/navigation/nav-item";
import {
  PATHS,
  accountAddress,
  type AccountSection,
} from "@/shared/patterns/navigation/navigation/navigation";
import type { AccountPage } from "@/shared/patterns/navigation/navigation/account-address";
import { belowIs } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../account-area.de.json";
import { AccountSectionSkeleton } from "../account-area.skeleton";
import { ACCOUNT_SECTIONS, SECTIONS, topicName } from "../account-model/account-model";
import { useSectionStart } from "../account-model/use-section-start";
import { SectionContent, type SectionProps } from "../account-sections/account-sections";
import { ProfileEdit } from "../profile-edit/profile-edit";

const t = texts(table);

const VIEW = "flex min-h-0 min-w-0 flex-1 flex-col";

/**
 * What sits beside the title: the help entry of the keyboard shortcuts in the row the way back already takes
 * (US-QS-11), and "Bearbeiten" that opens the form of the profile in its layer (issue 2014).
 */
function actionOf(section: AccountSection): { action?: React.ReactNode } {
  if (section === "functions") return { action: <ShortcutHelpButton /> };
  if (section === "profile") return { action: <ProfileEdit /> };
  return {};
}

/**
 * One section as a view of its own (US-QS-17): its name is the main heading and gets the focus, "Konto" leads back.
 * `byDefault` is Einstellungen opened by itself beside the index on a wide screen: nobody chose it, so it takes no
 * focus, is not announced and has no way back (the index is beside it).
 */
export function SectionView(
  props: SectionProps & { section: AccountSection; byDefault?: boolean },
) {
  const { byDefault = false, ...rest } = props;
  const info = SECTIONS.find((s) => s.key === rest.section);
  const id = headingId(ACCOUNT_SECTIONS[rest.section]);
  useSectionStart(id, info?.title, byDefault);
  if (!info) return null;
  return (
    <div className={VIEW}>
      <AreaSection
        anchor={ACCOUNT_SECTIONS[rest.section]}
        title={info.title}
        skeleton={<AccountSectionSkeleton section={rest.section} label={info.loading} />}
        heading={
          // The section's name is the one h1, "Zurück zu Konto" its way back (issue 1031). Like every sub-page, below `lg` both
          // stand in the top bar, never the brand (SG-HEAD-01, SG-HEAD-02, SG-HEAD-04; owner decision 2026-12-17, issue 1910).
          <PageHeader
            headingId={id}
            title={info.title}
            {...actionOf(rest.section)}
            {...(byDefault
              ? {}
              : {
                  back: {
                    label: t("back"),
                    to: PATHS.account,
                    state: { keepFocus: true },
                    className: "xl:hidden",
                  },
                })}
          />
        }
      >
        <SectionContent {...rest} />
      </AreaSection>
    </div>
  );
}

/**
 * The chevron of a topic page (SG-NAV-05): one entry back when the section lies below (on a wide screen also "Konto",
 * which shows the settings), else the section replaces the page, so the place its name says is where it leads.
 */
function useSectionBack(section: AccountSection, title: string) {
  const navigate = useNavigate();
  const { state } = useLocation();
  const wide = useIsLg();
  const address = accountAddress(section);
  const isSection = (path: string) =>
    path === address || (wide && section === "settings" && path === PATHS.account);
  return {
    label: t("back.section", { section: title }),
    onBack: () => {
      if (belowIs(state, isSection)) void navigate(-1);
      else void navigate(address, { replace: true });
    },
  };
}

/** The title of the tab for a page the address does not name by itself (US-QS-09): the page of a function. */
function useClaimedTitle(name: string | undefined) {
  useEffect(() => {
    if (name === undefined) return undefined;
    const title = pageTitle(name);
    document.title = title;
    return claimTitle(title);
  }, [name]);
}

/**
 * The page of one topic of a section (`/account/<section>/<topic>`, US-QS-17, SG-NAV-04): its name is the main heading and
 * the chevron leads to the section, at every width, because the index beside the page lists sections and no topics.
 */
export function TopicView(props: SectionProps & { page: AccountPage }) {
  const { page, ...rest } = props;
  const info = SECTIONS.find((s) => s.key === page.section);
  const anchor = `${ACCOUNT_SECTIONS[page.section]}-${page.topic}`;
  const id = headingId(anchor);
  const name = topicName(page);
  useSectionStart(id, name, false);
  useClaimedTitle(page.section === "functions" ? name : undefined);
  const back = useSectionBack(page.section, info?.title ?? "");
  // The year in review carries its year (US-ACH-07); focus and announcement keep the name, so paging moves neither.
  const [own, setOwn] = useState<string>();
  if (!info) return null;
  return (
    <div className={VIEW}>
      <AreaSection
        anchor={anchor}
        title={name}
        skeleton={<AccountSectionSkeleton section={page.section} label={info.loading} topic />}
        heading={<PageHeader headingId={id} title={own ?? name} back={back} />}
      >
        <SectionContent {...rest} section={page.section} topic={page.topic} onTitle={setOwn} />
      </AreaSection>
    </div>
  );
}
