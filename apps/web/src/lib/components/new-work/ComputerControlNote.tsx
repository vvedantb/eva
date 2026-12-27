import { COMPUTER_COPY } from "@eva/shared/computers";
import type { ComputerApp } from "@eva/shared/computerApps";
import { IconAlertTriangle } from "@vvedantb/ui/icons";

/** What the agent can do in a chat that works on a computer itself, or why it cannot start there now. */
export function ComputerControlNote({ computer }: { computer: ComputerApp }) {
  return (
    <p
      role="status"
      className="mx-5 mb-2 flex items-center gap-2 rounded-surface bg-warning-bg px-3 py-1 text-xs leading-5 text-warning-strong"
    >
      <IconAlertTriangle aria-hidden className="size-3.5 shrink-0" />
      {computer.blocked === null
        ? COMPUTER_COPY.control(computer.name)
        : `${computer.name}: ${computer.blocked}`}
    </p>
  );
}
