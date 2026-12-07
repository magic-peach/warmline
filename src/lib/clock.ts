"use client";
// A minute-resolution clock, read in the browser only (0 during prerender).
import { useSyncExternalStore } from "react";

let tick = 0;
const clock = {
  get: () => (tick ||= Date.now()),
  subscribe(cb: () => void) {
    const id = setInterval(() => {
      tick = Date.now();
      cb();
    }, 60_000);
    return () => clearInterval(id);
  },
};

export function useNow(): number {
  return useSyncExternalStore(clock.subscribe, clock.get, () => 0);
}
