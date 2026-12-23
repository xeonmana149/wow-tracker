"use client";

import Link from "next/link";
import { clearNotice, useNotices } from "./notices";

// What's waiting on you. Nothing at all when nothing is.
export default function NoticeList({ className = "", onOpen }: { className?: string; onOpen?: () => void }) {
  const list = useNotices();
  if (!list.length) return null;
  return (
    <section aria-label="Notifications" className={`rounded-lg border border-amber-700/60 bg-neutral-900/85 p-3 ${className}`}>
      <h2 className="text-sm font-semibold text-amber-200">
        {list.length === 1 ? "1 notification" : `${list.length} notifications`}
      </h2>
      <ul className="mt-1 divide-y divide-neutral-800">
        {list.map((n) => (
          <li key={n.id} className="flex items-start gap-3 py-2 text-sm">
            <span className="min-w-0 flex-1">
              {n.text}{" "}
              <Link href={n.href} onClick={onOpen} className="whitespace-nowrap font-semibold text-amber-300 hover:underline">
                {n.link}
              </Link>
            </span>
            <button type="button" onClick={() => clearNotice(n.id)} aria-label={`Clear: ${n.text}`} title="Clear" className="-my-1 shrink-0 rounded px-2 py-1 text-gray-400 hover:bg-neutral-800 hover:text-white">
              ✕
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
