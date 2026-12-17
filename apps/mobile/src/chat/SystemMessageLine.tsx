import { VIEW_MESSAGE_LABEL, type ViewedMessageSender } from "@eva/shared";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { Markdown } from "@vvedantb/native-ui/markdown";
import { Sheet, SheetBody, SheetContent, SheetHeader, SheetTitle } from "@vvedantb/native-ui/primitives";
import { useState, type ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import { ViewedMessage } from "@/chat/TeammateTurn";
import { useScheme } from "@/ui/theme";

/**
 * The centered muted line that stands in for a message no person typed, as
 * the web `SystemMessageLine`: who sent it, then `viewLabel` ("View message"
 * by default), which opens `body` read-only in a bottom sheet titled `title`.
 * The body mounts only while the sheet is open.
 */
export function SystemMessageLine({
  children,
  title,
  heading = title,
  body,
  viewLabel = VIEW_MESSAGE_LABEL,
}: {
  children: ReactNode;
  title: string;
  /** The sheet's header when it is more than `title`, such as a task link. */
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

/**
 * A system line's text, on one line. It truncates when space runs out; a
 * `fixed` label ("Message from") keeps its width so the name truncates.
 */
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

/**
 * A system-sent message's line: its label, and its text in the sheet, in the
 * sender's chat bubble (`systemMessageSender`).
 */
export function SentMessageLine({ label, content, sender }: { label: string; content: string; sender: ViewedMessageSender }) {
  return (
    <SystemMessageLine
      title={label}
      body={
        <ViewedMessage sender={sender}>
          <Markdown>{content}</Markdown>
        </ViewedMessage>
      }
    >
      <SystemMessageLabel>{label}</SystemMessageLabel>
    </SystemMessageLine>
  );
}
