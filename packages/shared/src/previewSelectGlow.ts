const PURPLE = "139 63 184";
const BLUE = "59 125 216";

const FILL = "position:absolute;inset:0;border-radius:inherit;";

const RING_CSS = `${FILL}padding:2px;background:linear-gradient(135deg,rgb(${PURPLE}),rgb(${BLUE}));mask:linear-gradient(#000 0 0) content-box exclude,linear-gradient(#000 0 0);`;

const GLOW_CSS = `${FILL}box-shadow:inset 26px 26px 36px -22px rgb(${PURPLE} / 0.75),inset -26px -26px 36px -22px rgb(${BLUE} / 0.75),inset 0 0 24px rgb(${BLUE} / 0.3);`;

/**
 * Draws comment mode's edge into `host`, which must be positioned: a
 * purple-to-blue ring with an inner glow that pulses. Only opacity moves, so
 * the pulse stays on the compositor. Returns the removal.
 */
export function mountPreviewSelectGlow(host: HTMLElement): () => void {
  const layer = (css: string) => {
    const node = host.ownerDocument.createElement("div");
    node.style.cssText = css;
    host.appendChild(node);
    return node;
  };
  const ring = layer(RING_CSS);
  const glow = layer(GLOW_CSS);
  glow.animate([{ opacity: 0.3 }, { opacity: 1 }], {
    duration: 1200,
    direction: "alternate",
    iterations: Infinity,
    easing: "ease-in-out",
  });
  return () => {
    ring.remove();
    glow.remove();
  };
}
