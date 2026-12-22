import { useState } from "react";

type Slide = {
  current: string;
  leaving: string | null;
  direction: 1 | -1 | null;
};

export function useKeepAliveTabSlide(
  value: string,
  order: ReadonlyArray<string>,
) {
  const [slide, setSlide] = useState<Slide>({
    current: value,
    leaving: null,
    direction: null,
  });
  if (value !== slide.current) {
    setSlide({
      current: value,
      leaving: slide.current,
      direction: order.indexOf(value) >= order.indexOf(slide.current) ? 1 : -1,
    });
  }
  return {
    container:
      slide.direction === null ? {} : { "data-tab-dir": String(slide.direction) },
    pane: (tab: string) => ({
      "data-tab-pane":
        tab === value ? "active" : tab === slide.leaving ? "leaving" : "inactive",
    }),
  };
}
