import { api, type Id } from "@eva/backend";
import { CLOUD_LABEL, computerStatus } from "@eva/shared/computers";
import { useNow } from "@eva/shared/clock";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { IconCloud, IconDeviceLaptop } from "@tabler/icons-react-native";
import { SheetRow } from "@vvedantb/native-ui/primitives";
import { useQuery } from "convex/react";
import { useState } from "react";
import { FooterSheet } from "@/chat/ComposerFooter";
import { COMPUTER_CLOCK_MS } from "@/computers/clock";
import { OptionPill } from "@/quickTasks/OptionChips";
import { useScheme } from "@/ui/theme";

/** Picks where a new chat runs. It shows only to a person who added a computer. */
export function ComputerChip({
  value,
  onChange,
}: {
  value: Id<"computers"> | null;
  onChange: (computerId: Id<"computers"> | null) => void;
}) {
  const theme = EVA_THEME[useScheme()];
  const computers = useQuery(api.computers.list, {});
  const now = useNow(COMPUTER_CLOCK_MS);
  const [open, setOpen] = useState(false);
  if (!computers || computers.length === 0) return null;
  const picked = computers.find((computer) => computer._id === value);
  const PickedIcon = picked ? IconDeviceLaptop : IconCloud;
  const pick = (next: Id<"computers"> | null) => {
    onChange(next);
    setOpen(false);
  };
  return (
    <>
      <OptionPill
        icon={<PickedIcon size={14} color={theme.foreground} />}
        label={picked?.name ?? CLOUD_LABEL}
        set
        accessibilityLabel={`Runs on: ${picked?.name ?? CLOUD_LABEL}`}
        expanded={open}
        onPress={() => setOpen(true)}
      />
      <FooterSheet open={open} onOpenChange={setOpen} title="Run on">
        <SheetRow icon={IconCloud} title={CLOUD_LABEL} active={picked === undefined} onPress={() => pick(null)} />
        {computers.map((computer) => {
          const status = computerStatus(computer, now);
          return (
            <SheetRow
              key={computer._id}
              icon={IconDeviceLaptop}
              title={computer.name}
              detail={status.label}
              active={value === computer._id}
              disabled={status.kind !== "ready"}
              onPress={() => pick(computer._id)}
            />
          );
        })}
      </FooterSheet>
    </>
  );
}
