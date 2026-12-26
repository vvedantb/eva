import { api, type Id } from "@eva/backend";
import { computerStatus } from "@eva/shared/computers";
import { useNow } from "@eva/shared/clock";
import { IconDeviceLaptop, IconFolder } from "@tabler/icons-react";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { FIELD_ROW_CLASS, FIELD_TEXT_CLASS } from "@/lib/components/fields/FieldsSection";
import { COMPUTER_CLOCK_MS } from "./_utils";

export function ComputerRow({
  computerId,
  ownFolder,
}: {
  computerId: Id<"computers">;
  ownFolder?: string;
}) {
  const computers = useQuery(api.computers.list, {});
  const now = useNow(COMPUTER_CLOCK_MS);
  if (!computers) return null;
  const computer = computers.find((row) => row._id === computerId);
  const computerLine = (
    <div className={`${FIELD_ROW_CLASS} gap-1.5 ${FIELD_TEXT_CLASS}`}>
      <IconDeviceLaptop size={14} className="shrink-0 text-muted-foreground" />
      <span className="truncate">{computer?.name ?? "Removed computer"}</span>
      {computer ? (
        <span className="truncate text-muted-foreground">
          {computerStatus(computer, now).label}
        </span>
      ) : null}
    </div>
  );
  if (ownFolder === undefined) return computerLine;
  return (
    <>
      {computerLine}
      <div className={`${FIELD_ROW_CLASS} gap-1.5 ${FIELD_TEXT_CLASS}`}>
        <IconFolder size={14} className="shrink-0 text-muted-foreground" />
        <span className="truncate" title={ownFolder}>
          {ownFolder}
        </span>
      </div>
    </>
  );
}
