import { api } from "@eva/backend";
import { useAction, useQuery } from "convex/react";
import { useState } from "react";
import {
  canSaveUnder,
  hidePastedSecrets,
  secretHint,
  type PastedSecret,
  type SecretTarget,
} from "./pastedSecrets";
import { useWhileMounted } from "./whileMounted";

/** A paste that waits for the user's choice, because it holds keys. */
export type HeldPaste = { text: string; secrets: PastedSecret[] };

type Phase = { kind: "naming"; error?: string } | { kind: "saving" };

/** The form that names the keys of one held paste. `onDone` gets the text to put in the message. */
export function usePastedSecretsForm(
  paste: HeldPaste,
  target: SecretTarget,
  onDone: (text: string) => void,
) {
  const saved = useQuery(api.repoEnvVars.list, { repoId: target.repoId });
  const save = useAction(api.envVarRequestsActions.savePasted);
  const [names, setNames] = useState(() => paste.secrets.map(({ name }) => name));
  const [phase, setPhase] = useState<Phase>({ kind: "naming" });
  const secrets = paste.secrets.map(({ value }, index) => ({ name: names[index] ?? "", value }));
  const finish = useWhileMounted(() => onDone(hidePastedSecrets(paste.text, secrets)));
  const canSave = phase.kind === "naming" && saved !== undefined && canSaveUnder(names);

  return {
    title: secrets.length === 1 ? "Save this key to repo secrets?" : "Save these keys to repo secrets?",
    description:
      secrets.length === 1 ? "Your message will show only its name." : "Your message will show only their names.",
    rows: secrets.map(({ name, value }, index) => ({
      name,
      hint: saved?.some(({ key }) => key === name)
        ? `${secretHint(value)} · Replaces the saved value`
        : secretHint(value),
      rename: (next: string) =>
        setNames((current) =>
          current.map((old, at) => (at === index ? next.replace(/[^A-Za-z0-9_]/g, "_") : old)),
        ),
    })),
    saving: phase.kind === "saving",
    error: phase.kind === "naming" ? phase.error : undefined,
    canSave,
    save: () => {
      if (!canSave) return;
      setPhase({ kind: "saving" });
      save({
        repoId: target.repoId,
        inChat: target.inChat,
        secrets: secrets.map(({ name, value }) => ({ key: name, value })),
      }).then(finish, () => setPhase({ kind: "naming", error: "Couldn't save. Try again." }));
    },
    pasteAsText: () => onDone(paste.text),
  };
}
