import { api } from "@eva/backend";
import {
  ANY_COMPUTER_LABEL,
  anyComputerRoom,
  CLOUD_LABEL,
  computerRoom,
  COMPUTER_CLOCK_MS,
  type ComputerChoice,
} from "@eva/shared/computers";
import { useNow } from "@eva/shared/clock";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { IconCloud, IconDeviceLaptop, IconDevices } from "@tabler/icons-react-native";
import { SheetRow } from "@vvedantb/native-ui/primitives";
import { useQuery } from "convex/react";
import { useState } from "react";
import { FooterSheet } from "@/chat/ComposerFooter";
import { OptionPill } from "@/quickTasks/OptionChips";
import { useScheme } from "@/ui/theme";

/** Picks where a new chat runs. It shows only to a person who added a computer. */
export function ComputerChip({
  value,
  onChange,
}: {
  value: ComputerChoice;
  onChange: (choice: ComputerChoice) => void;
}) {
  const theme = EVA_THEME[useScheme()];
  const computers = useQuery(api.computers.list, {});
  const now = useNow(COMPUTER_CLOCK_MS);
  const [open, setOpen] = useState(false);
  if (!computers || computers.length === 0) return null;
  const picked = computers.find((computer) => computer._id === value);
  const PickedIcon = picked ? IconDeviceLaptop : value === "any" ? IconDevices : IconCloud;
  const pickedLabel = picked?.name ?? (value === "any" ? ANY_COMPUTER_LABEL : CLOUD_LABEL);
  const any = anyComputerRoom(computers, now);
  const pick = (next: ComputerChoice) => {
    onChange(next);
    setOpen(false);
  };
  return (
    <>
      <OptionPill
        icon={<PickedIcon size={14} color={theme.foreground} />}
        label={pickedLabel}
        set
        accessibilityLabel={`Runs on: ${pickedLabel}`}
        expanded={open}
        onPress={() => setOpen(true)}
      />
      <FooterSheet open={open} onOpenChange={setOpen} title="Run on">
        <SheetRow icon={IconCloud} title={CLOUD_LABEL} active={value === null} onPress={() => pick(null)} />
        {computers.length > 1 || value === "any" ? (
          <SheetRow
            icon={IconDevices}
            title={ANY_COMPUTER_LABEL}
            detail={any.label || undefined}
            active={value === "any"}
            disabled={!any.open}
            onPress={() => pick("any")}
          />
        ) : null}
        {computers.map((computer) => {
          const room = computerRoom(computer, now);
          return (
            <SheetRow
              key={computer._id}
              icon={IconDeviceLaptop}
              title={computer.name}
              detail={room.label}
              active={value === computer._id}
              disabled={room.kind !== "open"}
              onPress={() => pick(computer._id)}
            />
          );
        })}
      </FooterSheet>
    </>
  );
}
