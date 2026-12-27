import { api, type Id } from "@eva/backend";
import { useNow } from "@eva/shared/clock";
import { machineLabel } from "@eva/shared/computers";
import { IconCloud, IconDeviceLaptop } from "@tabler/icons-react";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { COMPUTER_CLOCK_MS } from "./_utils";

/** The machine that a session or project runs on, for its hover card. */
export function MachineLine({ id }: { id: Id<"sessions"> | Id<"projects"> }) {
  const machine = useQuery(api.sessions.machine, { id });
  const now = useNow(COMPUTER_CLOCK_MS);
  if (!machine) return null;
  const Icon = machine.kind === "cloud" ? IconCloud : IconDeviceLaptop;
  return (
    <div className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
      <Icon size={12} className="shrink-0" />
      <span className="truncate">{machineLabel(machine, now)}</span>
    </div>
  );
}
