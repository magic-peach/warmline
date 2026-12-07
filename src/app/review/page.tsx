import { Suspense } from "react";
import { ReviewQueue } from "@/components/review";
import { Skeleton } from "@/components/ui";

export const metadata = { title: "Review queue · Warmline" };

export default function Page() {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <ReviewQueue />
    </Suspense>
  );
}
