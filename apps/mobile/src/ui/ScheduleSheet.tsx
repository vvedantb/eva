import { Button } from "@vvedantb/native-ui/primitives";
import { DateTimeField } from "@vvedantb/native-ui/date-time";
import { useState } from "react";
import { View } from "react-native";
import { FooterSheet } from "@/chat/ComposerFooter";
import { useNow } from "@eva/shared/clock";

function nextFullHour(now: number): number {
  const at = new Date(now);
  at.setMinutes(0, 0, 0);
  at.setHours(at.getHours() + 1);
  return at.getTime();
}

export function ScheduleSheet({
  open,
  onOpenChange,
  title,
  scheduledAt,
  onSchedule,
  onRemove,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  scheduledAt: number | undefined;
  onSchedule: (timestamp: number) => void;
  onRemove?: () => void;
}) {
  const [picked, setPicked] = useState<{ for: number | undefined; at: Date } | null>(null);
  const now = useNow(60_000);
  const seed = picked && picked.for === scheduledAt ? picked.at : new Date(scheduledAt ?? nextFullHour(now));
  const isScheduled = scheduledAt !== undefined;
  const future = seed.getTime() > now;
  const close = (next: boolean) => {
    onOpenChange(next);
    if (!next) setPicked(null);
  };
  return (
    <FooterSheet open={open} onOpenChange={close} title={title}>
      <View className="gap-4 px-2 pb-4">
        <DateTimeField value={seed} onChange={(at) => setPicked({ for: scheduledAt, at })} />
        <View className="flex-row gap-2">
          {isScheduled && onRemove ? (
            <View className="flex-1">
              <Button variant="destructive" onPress={onRemove}>
                Remove
              </Button>
            </View>
          ) : null}
          <View className="flex-1">
            <Button disabled={!future} onPress={() => onSchedule(seed.getTime())}>
              {isScheduled ? "Update" : "Schedule"}
            </Button>
          </View>
        </View>
      </View>
    </FooterSheet>
  );
}
