import { useStickToBottomContext } from "use-stick-to-bottom";

export function ChatBottomPin({ glide }: { glide: boolean }) {
  const { scrollRef, contentRef, state } = useStickToBottomContext();

  const observe = (node: HTMLDivElement | null) => {
    const viewport = scrollRef.current;
    const content = contentRef.current;
    if (!node || !viewport || !content) return;

    let landed = false;
    const observer = new ResizeObserver(() => {
      if (viewport.clientHeight === 0) return;
      const target = state.calculatedTargetScrollTop;
      const gap = target - viewport.scrollTop;
      if (!landed) {
        landed = true;
        if (gap > 0) viewport.scrollTop = target;
        return;
      }
      if (!state.isAtBottom || gap <= 0) return;
      if (node.dataset.glide === "true" && gap < viewport.clientHeight) return;
      viewport.scrollTop = target;
    });
    observer.observe(viewport);
    observer.observe(content);
    return () => observer.disconnect();
  };

  return <div ref={observe} data-glide={glide} aria-hidden="true" hidden />;
}
