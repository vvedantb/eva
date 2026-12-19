import { Kbd } from "@/lib/components/ui/KeyCap";
import { ShortcutKbd } from "@/lib/components/ui/Kbd";
import { shortcutDef, type ShortcutId } from "@/lib/hotkeys/registry";
import type { Hotkey } from "@tanstack/react-hotkeys";

export function ShortcutCheatsheetRow({ id }: { id: ShortcutId }) {
  const def = shortcutDef(id);
  const slots = def.slots;

  return (
    <div className="flex items-start justify-between gap-4 px-3 py-2">
      <div className="min-w-0">
        <p className="text-sm font-medium text-foreground">{def.name}</p>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {def.description}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-1 pt-0.5">
        {slots === undefined ? (
          <ShortcutKbd id={id} />
        ) : (
          <>
            <ShortcutKbd id={id} slot={1} />
            <span className="text-xs text-muted-foreground">…</span>
            <ShortcutKbd id={id} slot={slots} />
          </>
        )}
      </div>
    </div>
  );
}

export function EditingKeyRow({
  keys,
  description,
}: {
  keys: ReadonlyArray<Hotkey>;
  description: string;
}) {
  return (
    <div className="flex items-start justify-between gap-4 px-3 py-2">
      <p className="min-w-0 text-sm text-foreground">{description}</p>
      <div className="flex shrink-0 items-center gap-1 pt-0.5">
        {keys.map((key) => (
          <Kbd key={key} hotkey={key} />
        ))}
      </div>
    </div>
  );
}
