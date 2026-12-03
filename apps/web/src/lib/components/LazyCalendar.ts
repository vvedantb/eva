import { lazyWithPreload } from "@/lib/lazyWithPreload";

/**
 * The `@vvedantb/ui` calendar, loaded when a date picker opens. Render it
 * inside `<Suspense>`; call `preloadCalendar` on hover of the picker trigger.
 */
export const LazyCalendar = lazyWithPreload(() =>
  import("./calendarChunk").then((m) => m.Calendar),
);

export function preloadCalendar(): void {
  void LazyCalendar.preload();
}
