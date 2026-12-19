const SRGB_PATTERN =
  /color\(srgb ([-\d.e]+) ([-\d.e]+) ([-\d.e]+)(?: \/ ([\d.e]+))?\)/;

function channel(value: string): number {
  return Math.round(Math.min(1, Math.max(0, Number(value))) * 255);
}

/**
 * A theme token (`--chart-2`, any CSS colour: rgb, hex, oklch, var()) as an
 * `rgba()` string at `alpha`, the form Chart.js can parse for its hover tints.
 */
export function cssColor(name: string, alpha = 1): string {
  if (typeof document === "undefined") return "transparent";
  const probe = document.createElement("span");
  probe.style.color = `color-mix(in srgb, var(--${name}) ${alpha * 100}%, transparent)`;
  document.body.append(probe);
  const resolved = getComputedStyle(probe).color;
  probe.remove();
  const match = SRGB_PATTERN.exec(resolved);
  if (!match) return resolved;
  const [, r = "0", g = "0", b = "0", a = "1"] = match;
  return `rgba(${channel(r)}, ${channel(g)}, ${channel(b)}, ${Number(a)})`;
}
