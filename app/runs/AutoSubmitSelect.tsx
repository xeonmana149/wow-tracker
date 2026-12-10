"use client";

// A filter dropdown that submits its form as soon as it changes (the
// Raids board's filter bar, app/runs/RaidZoneBoard.tsx)
export default function AutoSubmitSelect({
  name,
  value,
  options,
  label,
}: {
  name: string;
  value: string;
  options: [string, string][]; // [value, label]
  label: string;
}) {
  return (
    <label className="flex items-center gap-1">
      <span className="sr-only">{label}</span>
      <select
        name={name}
        defaultValue={value}
        aria-label={label}
        onChange={(e) => e.currentTarget.form?.requestSubmit()}
        className="rounded border border-neutral-600 bg-neutral-900 px-2 py-1 text-xs text-gray-200 hover:border-neutral-400"
      >
        {options.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </label>
  );
}
