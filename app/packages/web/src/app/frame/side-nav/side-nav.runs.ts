import type { NavItem } from "../../../shared/patterns/navigation/nav-item";

type Run = { group: string | undefined; items: { item: NavItem; index: number }[] };

/** Consecutive items of the same group form one run; a run with a group gets its heading (issue 1093). */
export function runs(items: NavItem[]): Run[] {
  const out: Run[] = [];
  items.forEach((item, index) => {
    const last = out.at(-1);
    if (last && last.group === item.group) last.items.push({ item, index });
    else out.push({ group: item.group, items: [{ item, index }] });
  });
  return out;
}

export const groupId = (group: string) => `nav-group-${group.toLowerCase()}`;
