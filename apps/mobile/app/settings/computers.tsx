import { api, type Id } from "@eva/backend";
import {
  COMPUTER_COPY,
  COMPUTER_SECONDS_CLOCK_MS,
  SETUP_SYSTEMS,
  computerStatus,
  uninstallCommand,
  type ComputerChoice,
  type SetupSystem,
} from "@eva/shared/computers";
import { useNow } from "@eva/shared/clock";
import { IconDeviceLaptop, IconEraser, IconPencil, IconStar, IconStarOff, IconTrash } from "@vvedantb/native-ui/icons";
import { Button } from "@vvedantb/native-ui/button";
import { RouterStackPageHeader } from "@vvedantb/native-ui/expo-router";
import { ScreenContainer, SettingsEmptyState, SettingsSection, SettingsToggleRow } from "@vvedantb/native-ui/layout";
import {
  CenteredSpinner,
  MenuSheet,
  Sheet,
  SheetBody,
  SheetContent,
  SheetFooter,
  SheetHeader,
  SheetRow,
  SheetTitle,
  Text,
} from "@vvedantb/native-ui/primitives";
import { toast } from "@vvedantb/native-ui/toast";
import { useAction, useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import * as Clipboard from "expo-clipboard";
import { useState } from "react";
import { View } from "react-native";
import { ComputerCard } from "@/computers/ComputerCard";
import { FreeSpaceSheet } from "@/computers/FreeSpaceSheet";
import { SettingsSwitch } from "@/settings/SettingsSwitch";
import { TextEntrySheet } from "@/settings/TextEntrySheet";
import { SegmentedTabs } from "@/ui/SegmentedTabs";
import { textColor, useScheme } from "@/ui/theme";

type Target = FunctionReturnType<typeof api.computers.list>[number];
type Open =
  | { kind: "none" }
  | { kind: "adding" }
  | { kind: "install"; id: Id<"computers">; commands: Record<SetupSystem, string>; system: SetupSystem }
  | { kind: "menu" | "rename" | "freeSpace" | "remove"; target: Target };

function copyCommand(command: string) {
  void Clipboard.setStringAsync(command).then(
    () => toast.success("Command copied"),
    () => toast.error("Couldn't copy"),
  );
}

export default function ComputersSettingsScreen() {
  const scheme = useScheme();
  const computers = useQuery(api.computers.list, {});
  const defaultChoice = useQuery(api.computers.defaultChoice, {});
  const chats = useQuery(api.computers.awakeChats, {});
  const now = useNow(COMPUTER_SECONDS_CLOCK_MS);
  const link = useAction(api.computersNode.link);
  const rename = useMutation(api.computers.rename);
  const remove = useMutation(api.computers.remove);
  const setDefault = useMutation(api.computers.setDefault);
  const changeDefault = (computerId: ComputerChoice) => {
    setDefault({ computerId }).catch(() =>
      toast.error("Couldn't change the default", { id: "computer-default" }),
    );
  };
  const startsOnAny = defaultChoice === "any";
  const [open, setOpen] = useState<Open>({ kind: "none" });
  const closeIf = (kind: Open["kind"]) => (next: boolean) => {
    if (!next) setOpen((current) => (current.kind === kind ? { kind: "none" } : current));
  };
  const target = "target" in open ? open.target : null;
  const targetIsDefault = target !== null && defaultChoice === target._id;
  const added = open.kind === "install" ? computers?.find(({ _id }) => _id === open.id) : undefined;
  const addedStatus = added && computerStatus(added, now);
  const add = () => {
    setOpen({ kind: "adding" });
    link({}).then(
      ({ computerId, commands }) => setOpen({ kind: "install", id: computerId, commands, system: "windows" }),
      () => {
        setOpen({ kind: "none" });
        toast.error("Couldn't add the computer", { id: "computer-add" });
      },
    );
  };

  return (
    <View className="flex-1">
      <RouterStackPageHeader title="Computers" fallbackHref="/settings" />
      <ScreenContainer>
        <SettingsSection
          title="Your computers"
          action={
            <Button size="sm" fullWidth={false} loading={open.kind === "adding"} onPress={add}>
              {COMPUTER_COPY.add}
            </Button>
          }
          bodyVariant="list"
        >
          {computers === undefined ? (
            <CenteredSpinner label="Loading computers" />
          ) : computers.length === 0 ? (
            <SettingsEmptyState icon={IconDeviceLaptop} title={COMPUTER_COPY.empty} />
          ) : (
            <View>
              {computers.map((computer) => (
                <ComputerCard
                  key={computer._id}
                  computer={computer}
                  isDefault={defaultChoice === computer._id}
                  chats={chats?.filter(({ computerId }) => computerId === computer._id) ?? []}
                  now={now}
                  onOpenMenu={() => setOpen({ kind: "menu", target: computer })}
                />
              ))}
              {computers.length > 1 || startsOnAny ? (
                <SettingsToggleRow
                  title={COMPUTER_COPY.startOnAny}
                  checked={startsOnAny}
                  onCheckedChange={(checked) => changeDefault(checked ? "any" : null)}
                  action={
                    <SettingsSwitch
                      checked={startsOnAny}
                      onCheckedChange={(checked) => changeDefault(checked ? "any" : null)}
                      label={COMPUTER_COPY.startOnAny}
                    />
                  }
                />
              ) : null}
            </View>
          )}
        </SettingsSection>
      </ScreenContainer>
      <TextEntrySheet
        open={open.kind === "rename"}
        onOpenChange={closeIf("rename")}
        title="Rename computer"
        placeholder="Name"
        initialValue={target?.name}
        submitLabel="Save"
        busyLabel="Saving…"
        emptyError="Give it a name"
        onSubmit={(name) =>
          target
            ? rename({ computerId: target._id, name }).then(
                () => null,
                () => "Couldn't rename the computer",
              )
            : Promise.resolve(null)
        }
      />
      <Sheet open={open.kind === "install"} onOpenChange={closeIf("install")}>
        <SheetContent>
          <SheetHeader>
            <SheetTitle>{COMPUTER_COPY.add}</SheetTitle>
          </SheetHeader>
          <SheetBody>
            {open.kind === "install" ? (
              <View className="gap-3">
                <SegmentedTabs
                  value={open.system}
                  options={SETUP_SYSTEMS}
                  onChange={(system) => setOpen({ ...open, system })}
                />
                <Text variant="muted" style={textColor(scheme, "muted")}>
                  {SETUP_SYSTEMS.find(({ value }) => value === open.system)?.steps}
                </Text>
                <Text selectable className="font-mono text-xs" style={textColor(scheme)}>
                  {open.commands[open.system]}
                </Text>
                {added && addedStatus ? (
                  <Text accessibilityLiveRegion="polite" className="text-sm" style={textColor(scheme)}>
                    {addedStatus.kind === "unlinked" ? addedStatus.label : `${added.name}: ${addedStatus.label}`}
                  </Text>
                ) : null}
              </View>
            ) : null}
          </SheetBody>
          <SheetFooter>
            <Button
              variant="outline"
              onPress={() => {
                if (open.kind !== "install") return;
                copyCommand(open.commands[open.system]);
              }}
            >
              Copy
            </Button>
            <Button onPress={() => setOpen({ kind: "none" })}>Done</Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
      <MenuSheet open={open.kind === "menu"} onOpenChange={closeIf("menu")} title={target?.name ?? ""}>
        <SheetRow icon={IconPencil} title="Rename" onPress={() => target && setOpen({ kind: "rename", target })} />
        <SheetRow
          icon={targetIsDefault ? IconStarOff : IconStar}
          title={targetIsDefault ? COMPUTER_COPY.clearDefault : COMPUTER_COPY.makeDefault}
          onPress={() => {
            if (!target) return;
            changeDefault(targetIsDefault ? null : target._id);
            setOpen({ kind: "none" });
          }}
        />
        <SheetRow
          icon={IconEraser}
          title={COMPUTER_COPY.freeSpace}
          onPress={() => target && setOpen({ kind: "freeSpace", target })}
        />
        <SheetRow icon={IconTrash} title="Remove" danger onPress={() => target && setOpen({ kind: "remove", target })} />
      </MenuSheet>
      <FreeSpaceSheet
        computer={
          open.kind === "freeSpace"
            ? (computers?.find(({ _id }) => _id === open.target._id) ?? open.target)
            : null
        }
        now={now}
        onOpenChange={closeIf("freeSpace")}
      />
      <Sheet open={open.kind === "remove"} onOpenChange={closeIf("remove")}>
        <SheetContent>
          <SheetHeader>
            <SheetTitle>Remove computer</SheetTitle>
          </SheetHeader>
          <SheetBody>
            {open.kind === "remove" ? (
              <View className="gap-3">
                <Text variant="muted" style={textColor(scheme, "muted")}>
                  {COMPUTER_COPY.remove(open.target.name)}
                </Text>
                {open.target.system ? (
                  <>
                    <Text variant="muted" style={textColor(scheme, "muted")}>
                      {COMPUTER_COPY.uninstall(open.target.name)}
                    </Text>
                    <Text selectable className="font-mono text-xs" style={textColor(scheme)}>
                      {uninstallCommand(open.target.system.platform)}
                    </Text>
                    <Button
                      size="sm"
                      variant="outline"
                      fullWidth={false}
                      onPress={() => open.target.system && copyCommand(uninstallCommand(open.target.system.platform))}
                    >
                      Copy command
                    </Button>
                  </>
                ) : null}
              </View>
            ) : null}
          </SheetBody>
          <SheetFooter>
            <Button variant="outline" onPress={() => setOpen({ kind: "none" })}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onPress={() => {
                if (open.kind !== "remove") return;
                remove({ computerId: open.target._id }).catch(() =>
                  toast.error("Couldn't remove the computer", { id: "computer-remove" }),
                );
                setOpen({ kind: "none" });
              }}
            >
              Remove
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </View>
  );
}
