import { useState } from "react";
import { api } from "@eva/backend";
import {
  COMPUTER_COPY,
  computerStatus,
  computerSystemLabel,
} from "@eva/shared/computers";
import { useNow } from "@eva/shared/clock";
import {
  Button,
  ListEnter,
  SettingsEmptyState,
  SettingsSection,
  Spinner,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
  cn,
  skipConfirmTitle,
  useRequestConfirm,
} from "@vvedantb/ui";
import { IconDeviceLaptop, IconPencil, IconPlus, IconTrash } from "@tabler/icons-react";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { useAction, useMutation } from "convex/react";
import { SettingsPage } from "@/lib/components/settings/SettingsPage";
import { catchMutationError } from "@/lib/utils/mutationToast";
import { ComputerDialog, type ComputerDialogState } from "./ComputerDialog";
import { COMPUTER_CLOCK_MS } from "./_utils";

export function ComputersClient() {
  const computers = useQuery(api.computers.list, {});
  const now = useNow(COMPUTER_CLOCK_MS);
  const remove = useMutation(api.computers.remove);
  const link = useAction(api.computersNode.link);
  const [dialog, setDialog] = useState<ComputerDialogState>({ kind: "closed" });
  const add = () => {
    setDialog({ kind: "adding" });
    void catchMutationError(link({}), "Couldn't add the computer", "computer-add").then(
      ({ computerId, commands }) =>
        setDialog((current) =>
          current.kind === "adding" ? { kind: "install", id: computerId, commands } : current,
        ),
      () => setDialog({ kind: "closed" }),
    );
  };
  const { request: requestConfirm } = useRequestConfirm();

  return (
    <SettingsPage title="Computers">
      <SettingsSection
        title="Your computers"
        action={
          <Button size="sm" onClick={add}>
            <IconPlus size={16} className="mr-1.5" />
            {COMPUTER_COPY.add}
          </Button>
        }
        bodyVariant="list"
      >
        {computers === undefined ? (
          <div className="flex items-center justify-center py-12">
            <Spinner size="lg" />
          </div>
        ) : computers.length === 0 ? (
          <SettingsEmptyState icon={IconDeviceLaptop} title={COMPUTER_COPY.empty} />
        ) : (
          <div className="divide-y divide-border/50">
            {computers.map((computer, index) => {
              const status = computerStatus(computer, now);
              const system = computerSystemLabel(computer);
              return (
                <ListEnter
                  key={computer._id}
                  index={index}
                  className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-surface-secondary/40"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{computer.name}</p>
                    <p
                      className={cn(
                        "text-xs text-muted-foreground",
                        status.kind === "failed" && "text-destructive",
                      )}
                    >
                      {status.label}
                    </p>
                    {system ? (
                      <p className="truncate text-xs text-muted-foreground">{system}</p>
                    ) : null}
                  </div>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        aria-label={`Rename ${computer.name}`}
                        className="max-sm:size-10"
                        onClick={() =>
                          setDialog({ kind: "rename", id: computer._id, name: computer.name })
                        }
                      >
                        <IconPencil size={14} />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>Rename</TooltipContent>
                  </Tooltip>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        aria-label={`Remove ${computer.name}`}
                        className="max-sm:size-10 text-destructive hover:text-destructive"
                        onClick={(event) =>
                          requestConfirm(
                            () =>
                              setDialog({ kind: "remove", id: computer._id, name: computer.name }),
                            () =>
                              void catchMutationError(
                                remove({ computerId: computer._id }),
                                "Couldn't remove the computer",
                                "computer-remove",
                              ),
                            event,
                          )
                        }
                      >
                        <IconTrash size={14} />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>{skipConfirmTitle("Remove")}</TooltipContent>
                  </Tooltip>
                </ListEnter>
              );
            })}
          </div>
        )}
      </SettingsSection>
      <ComputerDialog
        state={dialog}
        onStateChange={setDialog}
        computers={computers ?? []}
        now={now}
      />
    </SettingsPage>
  );
}
