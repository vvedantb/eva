import { z } from "zod";
import {
  COMMENT_ORDER_COPY,
  COMMENT_ORDERS,
  toggledCommentOrder,
  type CommentOrder,
  type CommentOrderKey,
} from "@eva/shared/commentOrder";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { IconArrowsSort } from "@tabler/icons-react-native";
import { Button } from "@vvedantb/native-ui/primitives";
import { jsonParser, persistedStore } from "@/storage/persistedStore";
import { useScheme } from "@/ui/theme";

const orders = persistedStore<CommentOrder>("commentOrder", "newest", jsonParser(z.enum(COMMENT_ORDERS)));

/** A comment list's order, saved per list on this device. */
export function useCommentOrder(key: CommentOrderKey): [CommentOrder, (order: CommentOrder) => void] {
  return [orders.useValue(key), (order) => orders.set(key, order)];
}

export function CommentOrderButton({ order, onChange }: { order: CommentOrder; onChange: (order: CommentOrder) => void }) {
  const muted = EVA_THEME[useScheme()].mutedForeground;
  return (
    <Button
      size="sm"
      variant="ghost"
      fullWidth={false}
      className="self-center"
      leftIcon={<IconArrowsSort size={14} color={muted} />}
      accessibilityLabel={COMMENT_ORDER_COPY.toggle(order)}
      onPress={() => onChange(toggledCommentOrder(order))}
    >
      {COMMENT_ORDER_COPY.label(order)}
    </Button>
  );
}
