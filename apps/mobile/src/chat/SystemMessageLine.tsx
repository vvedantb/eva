import { VIEW_MESSAGE_LABEL } from "@eva/shared";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { Markdown } from "@vvedantb/native-ui/markdown";
import { Sheet, SheetBody, SheetContent, SheetHeader, SheetTitle } from "@vvedantb/native-ui/primitives";
import { useState, type ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import { useScheme } from "@/ui/theme";

/**
 * The centered muted line that stands in for a message no person typed, as
 * the web `SystemMessageLine`: who sent it, then "View message", which opens
 * `body` read-only in a bottom sheet titled `title`. The body mounts only
 * while the sheet is open.
 */
export function SystemMessageLine({ children, title, body }: { children: ReactNode; title: string; body: ReactNode }) {
  const theme = EVA_THEME[useScheme()];
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={VIEW_MESSAGE_LABEL}
        hitSlop={8}
        className="max-w-full flex-row items-center gap-1.5 self-center px-2 py-1"
      >
        {children}
        <Text className="font-instrument-sans text-xs" style={{ color: theme.mutedForeground }}>
          ·
        </Text>
        <Text className="font-instrument-sans-medium text-xs" style={{ color: theme.foreground }}>
          {VIEW_MESSAGE_LABEL}
        </Text>
      </Pressable>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent className="gap-3 px-3">
          <SheetHeader>
            <SheetTitle>{title}</SheetTitle>
          </SheetHeader>
          <SheetBody>{open ? <View className="pb-2">{body}</View> : null}</SheetBody>
        </SheetContent>
      </Sheet>
    </>
  );
}

/** A system line with no "View message", in the same centered muted row. */
export function SystemLine({ children }: { children: ReactNode }) {
  return <View className="max-w-full flex-row flex-wrap items-center gap-1.5 self-center px-2 py-1">{children}</View>;
}

/** An inline text link on a system line ("#12"), styled as "View message". */
export function SystemLineLink({
  children,
  onPress,
  accessibilityLabel,
}: {
  children: ReactNode;
  onPress: () => void;
  accessibilityLabel: string;
}) {
  const theme = EVA_THEME[useScheme()];
  return (
    <Pressable onPress={onPress} accessibilityRole="link" accessibilityLabel={accessibilityLabel} hitSlop={8}>
      <Text className="font-instrument-sans-medium text-xs" style={{ color: theme.foreground, fontVariant: ["tabular-nums"] }}>
        {children}
      </Text>
    </Pressable>
  );
}

/** A system line's sender text. */
export function SystemMessageLabel({ children, strong = false }: { children: ReactNode; strong?: boolean }) {
  const theme = EVA_THEME[useScheme()];
  return (
    <Text
      numberOfLines={1}
      className={`${strong ? "font-instrument-sans-medium" : "font-instrument-sans"} shrink text-xs`}
      style={{ color: theme.mutedForeground }}
    >
      {children}
    </Text>
  );
}

/** A system-sent message's line: its label, and its text in the sheet. */
export function SentMessageLine({ label, content }: { label: string; content: string }) {
  return (
    <SystemMessageLine title={label} body={<Markdown>{content}</Markdown>}>
      <SystemMessageLabel>{label}</SystemMessageLabel>
    </SystemMessageLine>
  );
}
