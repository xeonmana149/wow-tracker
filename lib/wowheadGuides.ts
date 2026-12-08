// Wowhead's WoW Forever best-in-slot gear guide for each spec (2026-12-08,
// "Link Wowhead's guides"), shown next to the Pre-BiS card's pre-built set.
// Keys are the spec keys of lib/bisLists.json. Checked by hand against
// wowhead.com/forever/guide/classes/<class>/<spec>/bis-gear (Feral's plain
// bis-gear page is the retail one; Forever splits it into DPS and Tank).

const BASE = "https://www.wowhead.com/forever/guide/classes";
const guide = (path: string, label = "Wowhead BiS guide") => ({ label, url: `${BASE}/${path}` });

export type GuideLink = { label: string; url: string };

const SPECIAL: Record<string, GuideLink[]> = {
  "feral-druid": [guide("druid/feral/bis-gear-dps", "Wowhead BiS guide (DPS)"), guide("druid/feral/bis-gear-tank", "Wowhead BiS guide (Tank)")],
};

export function wowheadGuides(specKey: string): GuideLink[] {
  if (SPECIAL[specKey]) return SPECIAL[specKey];
  const i = specKey.lastIndexOf("-");
  return i > 0 ? [guide(`${specKey.slice(i + 1)}/${specKey.slice(0, i)}/bis-gear`)] : [];
}
