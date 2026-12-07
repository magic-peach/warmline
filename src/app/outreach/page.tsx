import { Suspense } from "react";
import { Outreach } from "@/components/outreach";
import { Skeleton } from "@/components/ui";

export const metadata = { title: "Outreach · Warmline" };

export default function Page() {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <Outreach />
    </Suspense>
  );
}
