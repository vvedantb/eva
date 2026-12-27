import { api, type Id } from "@eva/backend";
import { useNow } from "@eva/shared/clock";
import { machineLabel } from "@eva/shared/computers";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { IconCloud, IconDeviceLaptop, IconFolder } from "@tabler/icons-react-native";
import { useQuery } from "convex/react";
import { COMPUTER_CLOCK_MS } from "@/computers/clock";
import { FieldRow } from "@/ui/FieldRows";
import { useScheme } from "@/ui/theme";

/** The machine that a session or project runs on. */
export function MachineRow({ id, ownFolder }: { id: Id<"sessions"> | Id<"projects">; ownFolder?: string }) {
  const muted = EVA_THEME[useScheme()].mutedForeground;
  const machine = useQuery(api.sessions.machine, { id });
  const now = useNow(COMPUTER_CLOCK_MS);
  if (!machine) return null;
  const Icon = machine.kind === "cloud" ? IconCloud : IconDeviceLaptop;
  return (
    <>
      <FieldRow label="Runs on" icon={<Icon size={16} color={muted} />} value={machineLabel(machine, now)} />
      {ownFolder === undefined ? null : (
        <FieldRow label="Folder" icon={<IconFolder size={16} color={muted} />} value={ownFolder} />
      )}
    </>
  );
}
