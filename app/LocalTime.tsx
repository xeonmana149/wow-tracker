"use client";

import { useEffect, useState } from "react";

// A date or time in the viewer's own time zone (2026-12-06, "is this
// accurate to adelaide time cause why is my friend running a dungeon at
// 3:34am"): pages built on the server format in its zone, UTC, which put
// runs 10½ hours early for Adelaide. The server's first render uses
// Adelaide's time, where most viewers are, and the browser swaps in its
// own zone once the page loads.
export default function LocalTime({ iso, opts }: { iso: string; opts: Intl.DateTimeFormatOptions }) {
  const date = new Date(iso);
  const [text, setText] = useState(() => date.toLocaleString("en-US", { ...opts, timeZone: "Australia/Adelaide" }));
  useEffect(() => {
    setText(new Date(iso).toLocaleString("en-US", opts));
    // opts is a fresh object each render; the time only changes with iso
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [iso]);
  return (
    <time dateTime={iso} suppressHydrationWarning>
      {text}
    </time>
  );
}
