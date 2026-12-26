import { api, type Id } from "@eva/backend";
import { computerStatus } from "@eva/shared/computers";
import { useNow } from "@eva/shared/clock";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { IconDeviceLaptop, IconFolder } from "@tabler/icons-react-native";
import { useQuery } from "convex/react";
import { COMPUTER_CLOCK_MS } from "@/computers/clock";
import { FieldRow } from "@/ui/FieldRows";
import { useScheme } from "@/ui/theme";

export function ComputerRow({ computerId, ownFolder }: { computerId: Id<"computers">; ownFolder?: string }) {
  const muted = EVA_THEME[useScheme()].mutedForeground;
  const computers = useQuery(api.computers.list, {});
  const now = useNow(COMPUTER_CLOCK_MS);
  if (!computers) return null;
  const computer = computers.find((row) => row._id === computerId);
  return (
    <>
      <FieldRow
        label="Computer"
        icon={<IconDeviceLaptop size={16} color={muted} />}
        value={computer ? `${computer.name} · ${computerStatus(computer, now).label}` : "Removed computer"}
      />
      {ownFolder === undefined ? null : (
        <FieldRow label="Folder" icon={<IconFolder size={16} color={muted} />} value={ownFolder} />
      )}
    </>
  );
}
