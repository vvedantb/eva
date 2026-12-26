import { api, type Id } from "@eva/backend";
import { CLOUD_LABEL, computerStatus } from "@eva/shared/computers";
import { useNow } from "@eva/shared/clock";
import { IconCheck, IconCloud, IconDeviceLaptop } from "@tabler/icons-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@vvedantb/ui";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { QUICK_TASK_OPTION_BADGE_CLASS } from "@/lib/components/quick-tasks/_utils/optionBadge";
import { COMPUTER_CLOCK_MS } from "./_utils";

/** Picks where a new chat runs. It shows only to a person who added a computer. */
export function ComputerPicker({
  value,
  onChange,
}: {
  value: Id<"computers"> | null;
  onChange: (computerId: Id<"computers"> | null) => void;
}) {
  const computers = useQuery(api.computers.list, {});
  const now = useNow(COMPUTER_CLOCK_MS);
  if (!computers || computers.length === 0) return null;
  const picked = computers.find((computer) => computer._id === value);
  const PickedIcon = picked ? IconDeviceLaptop : IconCloud;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        {/* design-check-ignore-next-line — the form's option chip, same trigger as the Tags and Branch chips (`QUICK_TASK_OPTION_BADGE_CLASS`) */}
        <button
          type="button"
          className={QUICK_TASK_OPTION_BADGE_CLASS}
          aria-label={`Runs on: ${picked?.name ?? CLOUD_LABEL}`}
        >
          <PickedIcon size={14} />
          <span className="max-w-40 truncate text-foreground">
            {picked?.name ?? CLOUD_LABEL}
          </span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-w-80">
        <DropdownMenuItem onSelect={() => onChange(null)}>
          <IconCloud size={14} />
          {CLOUD_LABEL}
          {picked ? null : <IconCheck size={14} className="ml-auto" />}
        </DropdownMenuItem>
        {computers.map((computer) => {
          const status = computerStatus(computer, now);
          return (
            <DropdownMenuItem
              key={computer._id}
              disabled={status.kind !== "ready"}
              onSelect={() => onChange(computer._id)}
            >
              <IconDeviceLaptop size={14} />
              <span className="truncate">{computer.name}</span>
              <span className="truncate text-xs text-muted-foreground">
                {status.label}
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
