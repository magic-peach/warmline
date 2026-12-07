import { Suspense } from "react";
import { Compose } from "@/components/review";
import { Skeleton } from "@/components/ui";

export const metadata = { title: "Compose · Warmline" };

export default function Page() {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <Compose />
    </Suspense>
  );
}
