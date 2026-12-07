import { Suspense } from "react";
import { People } from "@/components/people";
import { Skeleton } from "@/components/ui";

export const metadata = { title: "Matches · Warmline" };

export default function Page() {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <People />
    </Suspense>
  );
}
