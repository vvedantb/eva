import { lazyWithPreload } from "@/lib/lazyWithPreload";

export const LazyCalendar = lazyWithPreload(() =>
  import("./calendarChunk").then((m) => m.Calendar),
);

export function preloadCalendar(): void {
  void LazyCalendar.preload();
}
