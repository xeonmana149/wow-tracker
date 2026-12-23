"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "../lib/supabase";
import ActivityFeed from "./ActivityFeed";
import NoticeList from "./dashboard/NoticeList";
import { loadNotices, useNotices } from "./dashboard/notices";

// A slim, always-visible tab docked to the right edge of the screen, on
// every page (it lives in the root layout). Clicking it slides a full
// activity feed panel in over the page; clicking the backdrop or the
// close button slides it back out. On phones the tab is a bell in the top
// bar instead, so it doesn't cover the page.
//
// The tab also carries a small badge that lights up when something new
// happens while the panel is closed - otherwise there's no way to tell
// the feed is even there. Opening the panel clears it. Notifications (what's
// waiting on you) sit above the feed and count towards the badge until
// they're dealt with or cleared.
export default function ActivitySidebar() {
  const [open, setOpen] = useState(false);
  const [unseenCount, setUnseenCount] = useState(0);

  // A ref rather than reading `open` directly in the callback, so a live
  // event that arrives while the panel happens to be open doesn't get
  // counted as "missed" once it's closed again.
  const openRef = useRef(open);

  function setOpenState(next: boolean) {
    openRef.current = next;
    setOpen(next);
    if (next) {
      setUnseenCount(0);
      loadNotices(user.current);
    }
  }

  const handleNewEvent = useCallback(() => {
    if (!openRef.current) {
      setUnseenCount((n) => n + 1);
    }
  }, []);

  const waiting = useNotices().length;
  const user = useRef<string | null>(null);
  useEffect(() => {
    // Fires straight away with whoever is signed in. The wait is because
    // Supabase can't be called from inside its own callback.
    const { data } = supabase.auth.onAuthStateChange((_e, session) => {
      user.current = session?.user.id ?? null;
      setTimeout(() => loadNotices(user.current), 0);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const count = unseenCount + waiting;
  const badgeText = count > 9 ? "9+" : String(count);

  return (
    <>
      {open && (
        <div
          className="fixed inset-0 z-40 bg-black/50"
          onClick={() => setOpenState(false)}
          aria-hidden="true"
        />
      )}

      <div
        className={`fixed right-0 top-0 z-50 h-screen w-80 max-w-[85vw] transform bg-neutral-950 shadow-2xl transition-transform duration-300 ease-out ${
          open ? "translate-x-0" : "translate-x-full"
        }`}
      >
        <div className="flex h-full flex-col p-3">
          <button
            onClick={() => setOpenState(false)}
            className="mb-2 self-end rounded px-2 py-1 text-sm text-gray-400 hover:bg-neutral-800 hover:text-white"
          >
            Close ✕
          </button>
          <NoticeList className="mb-3 max-h-[45%] shrink-0 overflow-y-auto" onOpen={() => setOpenState(false)} />
          <div className="min-h-0 flex-1">
            <ActivityFeed onNewEvent={handleNewEvent} />
          </div>
        </div>
      </div>

      {!open && (
        <button
          onClick={() => setOpenState(true)}
          className="activity-tab rounded-l-lg border border-neutral-700 bg-neutral-900/90 px-2 py-4 text-xs font-semibold uppercase tracking-wide text-gray-300 shadow-lg hover:bg-neutral-800 hover:text-white"
        >
          {count > 0 && (
            <span
              className="absolute -left-2 -top-2 grid h-5 w-5 place-items-center rounded-full bg-red-600 text-[10px] font-bold text-white shadow"
              aria-label={[waiting ? `${waiting} notification${waiting === 1 ? "" : "s"}` : "", unseenCount ? `${unseenCount} new activity update${unseenCount === 1 ? "" : "s"}` : ""].filter(Boolean).join(", ")}
            >
              {badgeText}
            </span>
          )}
          <span className="activity-tab-label">Activity</span>
          <svg className="activity-tab-icon" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M6 9a6 6 0 0 1 12 0c0 6 2 7 2 8H4c0-1 2-2 2-8z" />
            <path d="M10 20.5h4" />
          </svg>
        </button>
      )}
    </>
  );
}
