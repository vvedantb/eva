import { api } from "@eva/backend";
import { COMPUTER_COPY, FINISHED_CHAT_LABELS, freeSpaceCopy } from "@eva/shared/computers";
import { Button } from "@vvedantb/native-ui/button";
import {
  CenteredSpinner,
  Sheet,
  SheetBody,
  SheetContent,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  Text,
} from "@vvedantb/native-ui/primitives";
import { toast } from "@vvedantb/native-ui/toast";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { View } from "react-native";
import { textColor, useScheme } from "@/ui/theme";

type Computer = FunctionReturnType<typeof api.computers.list>[number];

/** Deletes the files of finished chats on a computer. Open while it has a computer. */
export function FreeSpaceSheet({
  computer,
  now,
  onOpenChange,
}: {
  computer: Computer | null;
  now: number;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Sheet open={computer !== null} onOpenChange={onOpenChange}>
      <SheetContent>
        <SheetHeader>
          <SheetTitle>{COMPUTER_COPY.freeSpace}</SheetTitle>
        </SheetHeader>
        {computer ? (
          <FinishedChats computer={computer} now={now} onClose={() => onOpenChange(false)} />
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

function FinishedChats({
  computer,
  now,
  onClose,
}: {
  computer: Computer;
  now: number;
  onClose: () => void;
}) {
  const scheme = useScheme();
  const computerId = computer._id;
  const chats = useQuery(api.computers.finishedChats, { computerId });
  const freeSpace = useMutation(api.computers.freeSpace);
  const { question, started } = freeSpaceCopy(computer, now);
  if (chats === undefined) {
    return (
      <SheetBody>
        <CenteredSpinner label="Loading chats" />
      </SheetBody>
    );
  }
  return (
    <>
      <SheetBody>
        <View className="gap-3">
          <Text variant="muted" style={textColor(scheme, "muted")}>
            {chats.length === 0 ? COMPUTER_COPY.nothingToFree(computer.name) : question}
          </Text>
          {chats.map(({ sessionId, title, repoLabel, state }) => (
            <View key={sessionId} className="flex-row items-center gap-3">
              <View className="min-w-0 flex-1">
                <Text numberOfLines={1} className="text-sm" style={textColor(scheme)}>
                  {title}
                </Text>
                <Text numberOfLines={1} className="text-xs" style={textColor(scheme, "muted")}>
                  {repoLabel}
                </Text>
              </View>
              <Text className="text-xs" style={textColor(scheme, "muted")}>
                {FINISHED_CHAT_LABELS[state]}
              </Text>
            </View>
          ))}
        </View>
      </SheetBody>
      {chats.length > 0 ? (
        <SheetFooter>
          <Button variant="outline" onPress={onClose}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            onPress={() => {
              const sessionIds = chats.map(({ sessionId }) => sessionId);
              freeSpace({ computerId, sessionIds }).then(
                () => toast.success(started),
                () => toast.error("Couldn't delete the files", { id: "computer-free-space" }),
              );
              onClose();
            }}
          >
            Delete files
          </Button>
        </SheetFooter>
      ) : null}
    </>
  );
}
