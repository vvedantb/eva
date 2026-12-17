type Reveal = { phase: "loading"; token: symbol } | { phase: "visible"; value: string };
type Event =
  | { type: "hide"; key: string }
  | { type: "start"; key: string; token: symbol }
  | { type: "finish"; key: string; token: symbol; value: string | null };

export function transitionReveal(state: Map<string, Reveal>, event: Event) {
  const current = state.get(event.key);
  const next = new Map(state);
  switch (event.type) {
    case "hide":
      next.delete(event.key);
      break;
    case "start":
      next.set(event.key, { phase: "loading", token: event.token });
      break;
    case "finish":
      if (current?.phase !== "loading" || current.token !== event.token) return state;
      if (event.value === null) next.delete(event.key);
      else next.set(event.key, { phase: "visible", value: event.value });
  }
  return next;
}
