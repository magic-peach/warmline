import { Suspense } from "react";
import { FounderProfile } from "@/components/profile";
import { Skeleton } from "@/components/ui";

export default function Page() {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <FounderProfile />
    </Suspense>
  );
}
