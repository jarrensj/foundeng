import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { TestAlertForm } from "./test-alert-form";

export const metadata: Metadata = { title: "Test alerts", robots: { index: false, follow: false } };

/** Internal page to send a test iMessage. Doesn't exist unless SITE_PASSWORD is set; the password is checked on send. */
export default function TestAlertsPage() {
  if (!process.env.SITE_PASSWORD) notFound();
  return (
    <main className="mx-auto w-full max-w-md px-4 py-16 sm:px-6">
      <h1 className="text-2xl font-semibold tracking-tight">Test iMessage alerts</h1>
      <p className="mt-2 text-sm text-zinc-500">Sends one message from the pooled msgbubbles number.</p>
      <TestAlertForm />
    </main>
  );
}
