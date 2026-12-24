import Link from "next/link";

export default function RecapTabs({ at }: { at: "week" | "history" }) {
  return (
    <nav aria-label="Recap" className="mt-4 flex gap-2">
      {([["week", "/recap", "Weekly recap"], ["history", "/recap/history", "Group history"]] as const).map(([k, href, label]) => (
        <Link key={k} href={href} aria-current={k === at ? "page" : undefined} className={`tab-btn ${k === at ? "tab-btn-active" : ""}`}>{label}</Link>
      ))}
    </nav>
  );
}
