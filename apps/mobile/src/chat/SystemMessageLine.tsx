import { VIEW_MESSAGE_LABEL, type ViewedMessageSender } from "@eva/shared";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { Sheet, SheetBody, SheetContent, SheetHeader, SheetTitle } from "@vvedantb/native-ui/primitives";
import { useState, type ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import { ViewedMessage } from "@/chat/TeammateTurn";
import { useScheme } from "@/ui/theme";

export function SystemMessageLine({
  children,
  title,
  heading = title,
  body,
  viewLabel = VIEW_MESSAGE_LABEL,
}: {
  children: ReactNode;
  title: string;
  heading?: ReactNode;
  body: ReactNode;
  viewLabel?: string;
}) {
  const theme = EVA_THEME[useScheme()];
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={viewLabel}
        hitSlop={8}
        className="max-w-full flex-row items-center gap-1.5 self-center px-2 py-1"
      >
        {children}
        <Text className="font-instrument-sans text-xs" style={{ color: theme.mutedForeground }}>
          ·
        </Text>
        <Text numberOfLines={1} className="font-instrument-sans-medium shrink-0 text-xs" style={{ color: theme.foreground }}>
          {viewLabel}
        </Text>
      </Pressable>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent className="gap-3 px-3">
          <SheetHeader>
            <SheetTitle>{heading}</SheetTitle>
          </SheetHeader>
          <SheetBody>{open ? <View className="pb-2">{body}</View> : null}</SheetBody>
        </SheetContent>
      </Sheet>
    </>
  );
}

export function SystemMessageLabel({
  children,
  strong = false,
  fixed = false,
}: {
  children: ReactNode;
  strong?: boolean;
  fixed?: boolean;
}) {
  const theme = EVA_THEME[useScheme()];
  return (
    <Text
      numberOfLines={1}
      className={`${strong ? "font-instrument-sans-medium" : "font-instrument-sans"} ${fixed ? "shrink-0" : "shrink"} text-xs`}
      style={{ color: theme.mutedForeground }}
    >
      {children}
    </Text>
  );
}

export function SentMessageLine({ label, content, sender }: { label: string; content: string; sender: ViewedMessageSender }) {
  return (
    <SystemMessageLine
      title={label}
      body={
        <ViewedMessage sender={sender} content={content} />
      }
    >
      <SystemMessageLabel>{label}</SystemMessageLabel>
    </SystemMessageLine>
  );
}
