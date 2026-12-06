import { Suspense } from "react";
import { Review } from "@/components/review";
import { Skeleton } from "@/components/ui";

export const metadata = { title: "Review and send · Warmline" };

export default function Page() {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <Review />
    </Suspense>
  );
}
