"use client";
import { Suspense } from "react";
import { useProfile } from "@/lib/data";
import { DataPage } from "./data-page";
import { DomainCheck } from "./deliverability-panel";
import { AiDetails, DataMenu } from "./shell";
import { PageHead, Skeleton } from "./ui";

/** Tools: sending-domain check, AI mode, your data, and where the startup data comes from. */
export function Tools() {
  const profile = useProfile();
  return (
    <div>
      <PageHead title="Tools">Settings and checks that sit outside the writing flow, and the record of where every startup came from.</PageHead>
      <div className="grid gap-4 lg:grid-cols-3">
        {profile ? <DomainCheck userEmail={profile.email} /> : <Skeleton className="h-48" />}
        <section aria-labelledby="ai-h" className="rounded-xl border border-rule bg-sheet p-5 text-sm leading-relaxed text-ink-2">
          <h2 id="ai-h" className="mb-2 text-base font-semibold text-ink">
            AI mode
          </h2>
          <AiDetails />
        </section>
        <section aria-labelledby="yours-h" className="rounded-xl border border-rule bg-sheet p-5 text-sm leading-relaxed text-ink-2">
          <h2 id="yours-h" className="mb-2 text-base font-semibold text-ink">
            Your data
          </h2>
          <p className="mb-3">Your CV facts, drafts, pasted profiles and tracker live only in this browser. Export a copy, move it to another browser, or delete it.</p>
          <div className="-mx-2">
            <DataMenu />
          </div>
        </section>
      </div>
      <div className="mt-14 border-t border-rule pt-10">
        <Suspense fallback={<Skeleton className="h-96" />}>
          <DataPage />
        </Suspense>
      </div>
    </div>
  );
}
