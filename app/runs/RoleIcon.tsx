import { ROLE_LABEL, type Role } from "../../lib/runRole";

// A round tank / healer / damage badge (2026-12-04), the same colours the
// game's group finder uses: blue shield, green cross, red sword.
const FILL: Record<Role, string> = { tank: "#1f5fbf", healer: "#1f9a3a", dps: "#b3261e" };

export default function RoleIcon({ role, size = 16, className = "" }: { role: Role; size?: number; className?: string }) {
  return (
    <svg
      viewBox="0 0 20 20"
      width={size}
      height={size}
      role="img"
      aria-label={ROLE_LABEL[role]}
      className={`shrink-0 ${className}`}
    >
      <title>{ROLE_LABEL[role]}</title>
      <circle cx="10" cy="10" r="9.25" fill={FILL[role]} stroke="#e3c06a" strokeWidth="1.5" />
      {role === "tank" ? (
        <path d="M10 4.2 15 6v3.6c0 3-2.1 5.2-5 6.3-2.9-1.1-5-3.3-5-6.3V6z" fill="#fff" />
      ) : role === "healer" ? (
        <path d="M8.3 4.5h3.4v3.8h3.8v3.4h-3.8v3.8H8.3v-3.8H4.5V8.3h3.8z" fill="#fff" />
      ) : (
        <g fill="#fff">
          <path d="M14.8 4.2 15.8 5.2 9.2 11.8 8.2 10.8z" />
          <path d="M6.3 10.9 9.1 13.7 8.2 14.6 7.4 13.8 5.5 15.7 4.3 14.5 6.2 12.6 5.4 11.8z" />
        </g>
      )}
    </svg>
  );
}
