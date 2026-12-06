import { Suspense } from "react";
import { Background } from "@/components/background";
import { Skeleton } from "@/components/ui";

export default function Home() {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <Background />
    </Suspense>
  );
}
