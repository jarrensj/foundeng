import type { Metadata } from "next";
import { Suspense } from "react";
import { UnsubscribeForm } from "@/app/ui/unsubscribe-form";

export const metadata: Metadata = {
  title: "Stop match alerts · founding engineer",
  robots: { index: false, follow: false },
  // The token in this page's URL must never leak to another site.
  referrer: "no-referrer",
};

/** Opened from the link in an alert text. Nothing changes until the button is pressed. */
export default function UnsubscribePage({ searchParams }: PageProps<"/alerts/unsubscribe">) {
  return (
    <main className="mx-auto w-full max-w-md px-4 py-16 sm:px-6">
      <h1 className="text-2xl font-semibold tracking-tight">Stop match alerts</h1>
      <Suspense fallback={<p className="mt-4 text-sm text-zinc-500">Loading…</p>}>
        <Form searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Form({ searchParams }: { searchParams: PageProps<"/alerts/unsubscribe">["searchParams"] }) {
  const { token } = await searchParams;
  return <UnsubscribeForm token={typeof token === "string" ? token : ""} />;
}
