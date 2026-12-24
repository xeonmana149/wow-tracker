"use client";

import { useState } from "react";

export default function ShareCard({ src, alt, name }: { src: string; alt: string; name: string }) {
  const [said, setSaid] = useState("");
  const [bad, setBad] = useState(false);
  async function copy(what: "picture" | "link") {
    try {
      if (what === "link") await navigator.clipboard.writeText(location.href);
      // Handed over as a promise: Safari only allows the copy straight from the click
      else await navigator.clipboard.write([new ClipboardItem({ "image/png": fetch(src).then((r) => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status))))) })]);
      setSaid(what === "link" ? "Link copied" : "Picture copied");
    } catch {
      setSaid(what === "link" ? "Couldn't copy the link" : "Couldn't copy it here. Save it instead.");
    }
  }
  return (
    <>
      {bad ? <p className="mt-4 text-red-300">The picture couldn&apos;t be made. Refresh to try again.</p> : (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={alt} width={1200} height={630} onError={() => setBad(true)} className="mt-4 h-auto w-full rounded-lg border border-neutral-700 bg-neutral-900" />
      )}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => copy("picture")} className="tab-btn tab-btn-active">Copy picture</button>
        <a href={src} download={`${name}.png`} className="tab-btn">Save picture</a>
        <button type="button" onClick={() => copy("link")} className="tab-btn">Copy link</button>
        <span role="status" className="text-sm text-gray-300">{said}</span>
      </div>
    </>
  );
}
