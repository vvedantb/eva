import { Text, type TextStyle } from "react-native";
import { useNow } from "@eva/shared/clock";
import { timeAgo } from "@/ui/format";

export function TimeAgo({ at, className, style }: { at: number; className?: string; style?: TextStyle }) {
  useNow(10_000);
  return (
    <Text className={className} style={style}>
      {timeAgo(at)}
    </Text>
  );
}
