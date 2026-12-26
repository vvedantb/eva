import { api, type Id } from "@eva/backend";
import {
  COMPUTER_COPY,
  SETUP_SYSTEMS,
  computerStatus,
  computerSystemLabel,
  type SetupSystem,
} from "@eva/shared/computers";
import { useNow } from "@eva/shared/clock";
import { IconDeviceLaptop, IconPencil, IconTrash } from "@tabler/icons-react-native";
import { Button } from "@vvedantb/native-ui/button";
import { RouterStackPageHeader } from "@vvedantb/native-ui/expo-router";
import { ScreenContainer, SettingsEmptyState, SettingsSection, SettingsToggleRow } from "@vvedantb/native-ui/layout";
import {
  CenteredSpinner,
  ConfirmDialog,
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
import * as Clipboard from "expo-clipboard";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { COMPUTER_CLOCK_MS } from "@/computers/clock";
import { TextEntrySheet } from "@/settings/TextEntrySheet";
import { SegmentedTabs } from "@/ui/SegmentedTabs";
import { textColor, useScheme } from "@/ui/theme";

type Target = { id: Id<"computers">; name: string };
type Open =
  | { kind: "none" }
  | { kind: "adding" }
  | { kind: "install"; id: Id<"computers">; commands: Record<SetupSystem, string>; system: SetupSystem }
  | { kind: "menu" | "rename" | "remove"; target: Target };

export default function ComputersSettingsScreen() {
  const scheme = useScheme();
  const computers = useQuery(api.computers.list, {});
  const now = useNow(COMPUTER_CLOCK_MS);
  const link = useAction(api.computersNode.link);
  const rename = useMutation(api.computers.rename);
  const remove = useMutation(api.computers.remove);
  const [open, setOpen] = useState<Open>({ kind: "none" });
  const closeIf = (kind: Open["kind"]) => (next: boolean) => {
    if (!next) setOpen((current) => (current.kind === kind ? { kind: "none" } : current));
  };
  const target = "target" in open ? open.target : null;
  const added = open.kind === "install" ? computers?.find(({ _id }) => _id === open.id) : undefined;
  const addedStatus = added && computerStatus(added, now);
  const add = () => {
    setOpen({ kind: "adding" });
    link({}).then(
      ({ computerId, commands }) =>
        setOpen((current) =>
          current.kind === "adding" ? { kind: "install", id: computerId, commands, system: "windows" } : current,
        ),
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
              {computers.map((computer) => {
                const status = computerStatus(computer, now).label;
                const system = computerSystemLabel(computer);
                return (
                  <Pressable
                    key={computer._id}
                    accessibilityRole="button"
                    accessibilityLabel={`${computer.name}, ${status}`}
                    accessibilityHint="Rename or remove"
                    onPress={() => setOpen({ kind: "menu", target: { id: computer._id, name: computer.name } })}
                    className="active:opacity-70"
                  >
                    <SettingsToggleRow
                      title={computer.name}
                      description={system ? `${status}\n${system}` : status}
                      action={null}
                    />
                  </Pressable>
                );
              })}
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
            ? rename({ computerId: target.id, name }).then(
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
                void Clipboard.setStringAsync(open.commands[open.system]).then(
                  () => toast.success("Command copied"),
                  () => toast.error("Couldn't copy"),
                );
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
        <SheetRow icon={IconTrash} title="Remove" danger onPress={() => target && setOpen({ kind: "remove", target })} />
      </MenuSheet>
      <ConfirmDialog
        open={open.kind === "remove"}
        onOpenChange={closeIf("remove")}
        title="Remove computer"
        description={COMPUTER_COPY.remove(target?.name ?? "")}
        confirmLabel="Remove"
        variant="destructive"
        onConfirm={() => {
          if (!target) return;
          remove({ computerId: target.id }).catch(() => toast.error("Couldn't remove the computer", { id: "computer-remove" }));
        }}
      />
    </View>
  );
}
