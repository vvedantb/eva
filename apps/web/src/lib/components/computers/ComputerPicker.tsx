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
import { IconCheck, IconCloud, IconDeviceLaptop, IconDevices } from "@tabler/icons-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@vvedantb/ui";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { QUICK_TASK_OPTION_BADGE_CLASS } from "@/lib/components/quick-tasks/_utils/optionBadge";

/** Picks where a new chat runs. It shows only to a person who added a computer. */
export function ComputerPicker({
  value,
  onChange,
}: {
  value: ComputerChoice;
  onChange: (choice: ComputerChoice) => void;
}) {
  const computers = useQuery(api.computers.list, {});
  const now = useNow(COMPUTER_CLOCK_MS);
  if (!computers || computers.length === 0) return null;
  const picked = computers.find((computer) => computer._id === value);
  const PickedIcon = picked ? IconDeviceLaptop : value === "any" ? IconDevices : IconCloud;
  const pickedLabel = picked?.name ?? (value === "any" ? ANY_COMPUTER_LABEL : CLOUD_LABEL);
  const any = anyComputerRoom(computers, now);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        {/* design-check-ignore-next-line — the form's option chip, same trigger as the Tags and Branch chips (`QUICK_TASK_OPTION_BADGE_CLASS`) */}
        <button
          type="button"
          className={QUICK_TASK_OPTION_BADGE_CLASS}
          aria-label={`Runs on: ${pickedLabel}`}
        >
          <PickedIcon size={14} />
          <span className="max-w-40 truncate text-foreground">{pickedLabel}</span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-w-80">
        <DropdownMenuItem onSelect={() => onChange(null)}>
          <IconCloud size={14} />
          {CLOUD_LABEL}
          {value === null ? <IconCheck size={14} className="ml-auto" /> : null}
        </DropdownMenuItem>
        {computers.length > 1 || value === "any" ? (
          <DropdownMenuItem disabled={!any.open} onSelect={() => onChange("any")}>
            <IconDevices size={14} />
            {ANY_COMPUTER_LABEL}
            <span className="truncate text-xs text-muted-foreground">{any.label}</span>
            {value === "any" ? <IconCheck size={14} className="ml-auto" /> : null}
          </DropdownMenuItem>
        ) : null}
        {computers.map((computer) => {
          const room = computerRoom(computer, now);
          return (
            <DropdownMenuItem
              key={computer._id}
              disabled={room.kind !== "open"}
              onSelect={() => onChange(computer._id)}
            >
              <IconDeviceLaptop size={14} />
              <span className="truncate">{computer.name}</span>
              <span className="truncate text-xs text-muted-foreground">
                {room.label}
              </span>
              {value === computer._id ? (
                <IconCheck size={14} className="ml-auto" />
              ) : null}
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
