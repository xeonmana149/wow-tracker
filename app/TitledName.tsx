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
