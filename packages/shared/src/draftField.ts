import { useState } from "react";

/**
 * Text for a field that saves when it loses focus. It shows the saved value
 * until the person types, so leaving a field they did not edit never puts an
 * old value back over a teammate's change. A failed save keeps the typed text.
 */
export function useDraftField(
  saved: string,
  save: (text: string) => Promise<void | null> | void,
) {
  const [draft, setDraft] = useState<string | null>(null);

  const commit = () => {
    if (draft === null) return;
    const release = () =>
      setDraft((current) => (current === draft ? null : current));
    if (draft === saved) {
      release();
      return;
    }
    Promise.resolve(save(draft)).then(release, () => undefined);
  };

  return { value: draft ?? saved, setDraft, commit };
}
