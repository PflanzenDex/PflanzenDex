import { useNavigate } from "react-router";
import { useFeature } from "@/shared/data";
import { Menu, type MenuItem } from "@/shared/patterns/display/panels/menu/menu";
import {
  ARCHIVE_PATH,
  BATCH_PATH,
  LABELS_PATH,
} from "@/shared/patterns/navigation/navigation/navigation";
import { pushedState } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { texts } from "@/shared/lib/text-rules/texts";
import {
  PLANT_GROUPS,
  SPECIES_SORTS,
  useManage,
  usePlantGroup,
  useSpeciesSort,
} from "../../../sammlung-view";
import table from "./view-menu.de.json";

const t = texts(table);

/** The grouping or the order as radios: the current choice is checked (SG-CTRL-02, SG-HEAD-05). */
function choices<V extends string>(
  options: readonly { value: V; label: string }[],
  current: V,
  choose: (v: V) => void,
): MenuItem[] {
  return options.map((o) => ({
    label: o.label,
    checked: o.value === current,
    onSelect: () => choose(o.value),
  }));
}

/**
 * The plants: the grouping, then a separator and the secondary lists. The archive is a page of its own (US-BES-07, issue
 * 1855): Back returns to the grouping it was opened from. The print of the pot labels follows the keeper switch
 * (US-BES-17, P-12), and so does the log for several plants (US-BES-20).
 */
function PlantsMenu() {
  const { group, choose } = usePlantGroup();
  const manage = useManage();
  const navigate = useNavigate();
  const labels = useFeature("pot_labels");
  const batch = useFeature("batch_actions");
  const items: MenuItem[] = [
    ...choices(PLANT_GROUPS, group, choose),
    {
      label: t("archive"),
      separated: true,
      onSelect: () => void navigate(ARCHIVE_PATH, { state: pushedState() }),
    },
    { label: t("manage"), onSelect: () => manage.setOpen(true) },
    ...(labels ? [{ label: t("labels"), onSelect: () => void navigate(LABELS_PATH) }] : []),
    ...(batch ? [{ label: t("batch"), onSelect: () => void navigate(BATCH_PATH) }] : []),
  ];
  return <Menu label={t("title")} triggerText={t("title")} items={items} />;
}

function SpeciesMenu() {
  const { sort, choose } = useSpeciesSort();
  return (
    <Menu
      label={t("title")}
      triggerText={t("title")}
      items={choices(SPECIES_SORTS, sort, choose)}
    />
  );
}

/**
 * The menu "Ansicht" in the bar of the Sammlung (SG-HEAD-05, SG-CTRL-02, US-QS-19, US-QS-32): the arrangement of the
 * plants or of the species with the current choice checked, then, for the plants, a separator and the secondary lists.
 * It replaces the chip sheet "Ansicht".
 */
export function ViewMenu(props: { view: "plants" | "species" }) {
  return props.view === "plants" ? <PlantsMenu /> : <SpeciesMenu />;
}
