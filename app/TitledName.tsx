import { titleParts } from "../lib/titles";

// A name with the title it wears in game (lib/titles.ts): the title smaller
// and in a soft violet so it reads as a title, not part of the name.
export default function TitledName({
  name,
  title,
  className = "",
  titleClassName = "",
}: {
  name: string;
  title?: string | null;
  className?: string;
  titleClassName?: string;
}) {
  const parts = titleParts(title);
  const t = `font-normal text-violet-300/90 ${titleClassName || "text-[0.6em]"}`;
  if (!parts) return <span className={className}>{name}</span>;
  return (
    <span className={className}>
      {parts.before ? <span className={`${t} mr-[0.3em]`}>{parts.before}</span> : null}
      {name}
      {parts.after ? <span className={`${t} ${parts.after.startsWith(",") ? "" : "ml-[0.3em]"}`}>{parts.after}</span> : null}
    </span>
  );
}

// The title on its own small, spaced-out line, to sit above the name (as on
// the character page header, 2026-12-04)
export function TitleLine({ title, className = "" }: { title?: string | null; className?: string }) {
  const parts = titleParts(title);
  if (!parts) return null;
  const text = [parts.before, parts.after.replace(/^,\s*/, "")].filter(Boolean).join(" · ");
  return <span className={`block font-semibold uppercase tracking-[0.25em] text-violet-300/90 ${className || "text-[10px]"}`}>{text}</span>;
}
