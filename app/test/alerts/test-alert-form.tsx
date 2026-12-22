"use client";

import { useState } from "react";

const field =
  "block w-full rounded-lg border border-zinc-300 bg-transparent px-3 py-2 text-sm focus:border-zinc-900 focus:outline-none dark:border-zinc-700 dark:focus:border-zinc-300";

export function TestAlertForm() {
  const [password, setPassword] = useState("");
  const [phone, setPhone] = useState("");
  const [text, setText] = useState("");
  const [result, setResult] = useState("");

  async function send() {
    setResult("Sending…");
    try {
      const res = await fetch("/api/test/alerts", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ password, phone, text }),
      });
      const data = (await res.json().catch(() => null)) as { status?: string; error?: { code?: string } } | null;
      setResult(res.ok ? "Sent. Check the phone." : `Failed: ${data?.error?.code ?? res.status}`);
    } catch {
      setResult("Failed: network");
    }
  }

  return (
    <form
      className="mt-6 space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        void send();
      }}
    >
      <input className={field} type="password" autoComplete="current-password" placeholder="Site password" value={password} onChange={(e) => setPassword(e.target.value)} required />
      <input className={field} type="tel" autoComplete="tel" placeholder="Phone number" value={phone} onChange={(e) => setPhone(e.target.value)} required />
      <textarea className={field} rows={3} maxLength={500} placeholder="Message (optional)" value={text} onChange={(e) => setText(e.target.value)} />
      <button type="submit" className="h-10 w-full rounded-lg bg-zinc-900 text-sm font-medium text-white dark:bg-zinc-100 dark:text-zinc-900">
        Send test iMessage
      </button>
      <p aria-live="polite" className="text-sm text-zinc-600 dark:text-zinc-400">{result}</p>
    </form>
  );
}
