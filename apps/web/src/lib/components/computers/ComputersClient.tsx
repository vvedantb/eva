import { useState } from "react";
import { api } from "@eva/backend";
import { COMPUTER_COPY, COMPUTER_SECONDS_CLOCK_MS } from "@eva/shared/computers";
import { useNow } from "@eva/shared/clock";
import {
  Button,
  SettingsEmptyState,
  SettingsSection,
  SettingsToggleRow,
  Spinner,
  Switch,
} from "@vvedantb/ui";
import { IconDeviceLaptop, IconPlus } from "@vvedantb/ui/icons";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { useAction, useMutation } from "convex/react";
import { SettingsPage } from "@/lib/components/settings/SettingsPage";
import { catchMutationError } from "@/lib/utils/mutationToast";
import { ComputerCard } from "./ComputerCard";
import { ComputerDialog, type ComputerDialogState } from "./ComputerDialog";

export function ComputersClient() {
  const computers = useQuery(api.computers.list, {});
  const defaultChoice = useQuery(api.computers.defaultChoice, {});
  const chats = useQuery(api.computers.awakeChats, {});
  const now = useNow(COMPUTER_SECONDS_CLOCK_MS);
  const link = useAction(api.computersNode.link);
  const setDefault = useMutation(api.computers.setDefault);
  const startsOnAny = defaultChoice === "any";
  const [dialog, setDialog] = useState<ComputerDialogState>({ kind: "closed" });
  const add = () => {
    setDialog({ kind: "adding" });
    void catchMutationError(link({}), "Couldn't add the computer", "computer-add").then(
      ({ computerId, commands }) => setDialog({ kind: "install", id: computerId, commands }),
      () => setDialog({ kind: "closed" }),
    );
  };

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
              const { _id: id, name, system } = computer;
              return (
                <ComputerCard
                  key={id}
                  computer={computer}
                  isDefault={defaultChoice === id}
                  chats={chats?.filter(({ computerId }) => computerId === id) ?? []}
                  now={now}
                  index={index}
                  onRename={() => setDialog({ kind: "rename", id, name })}
                  onFreeSpace={() => setDialog({ kind: "freeSpace", computer })}
                  onRemove={() =>
                    setDialog({ kind: "remove", id, name, platform: system?.platform })
                  }
                />
              );
            })}
            {computers.length > 1 || startsOnAny ? (
              <SettingsToggleRow
                title={COMPUTER_COPY.startOnAny}
                action={
                  <Switch
                    checked={startsOnAny}
                    onCheckedChange={(checked) =>
                      void catchMutationError(
                        setDefault({ computerId: checked ? "any" : null }),
                        "Couldn't change the default",
                        "computer-default",
                      )
                    }
                    aria-label={COMPUTER_COPY.startOnAny}
                  />
                }
              />
            ) : null}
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
