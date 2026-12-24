"use client";

// Opens the compact view in a small window of its own, to keep on a second
// monitor. A browser that blocks it gets it as an ordinary page.
export default function OpenCompact() {
  return (
    <span className="hidden md:inline-flex"><a
      href="/compact"
      className="tab-btn"
      title="A small window for your second monitor"
      onClick={(e) => {
        if (e.ctrlKey || e.metaKey || e.shiftKey) return;
        const height = Math.min(900, window.screen.availHeight - 80);
        const w = window.open("/compact", "wft-compact", `popup,width=420,height=${height}`);
        if (!w) return;
        e.preventDefault();
        w.focus();
      }}
    >
      Compact view
    </a></span>
  );
}
