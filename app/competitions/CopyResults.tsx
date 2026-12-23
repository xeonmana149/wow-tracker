"use client";

import { useState } from "react";

// Copies the week as plain text, to paste in Discord
export default function CopyResults({ text }: { text: string }) {
  const [said, setSaid] = useState("Copy results");
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setSaid("Copied");
    } catch {
      setSaid("Couldn't copy");
    }
    setTimeout(() => setSaid("Copy results"), 2000);
  }
  return (
    <button type="button" onClick={copy} className="tab-btn">
      {said}
    </button>
  );
}
