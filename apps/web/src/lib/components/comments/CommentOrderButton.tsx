import { useLocalStorage } from "usehooks-ts";
import { Button } from "@vvedantb/ui";
import { IconArrowsSort } from "@tabler/icons-react";
import {
  COMMENT_ORDER_COPY,
  commentOrderSchema,
  toggledCommentOrder,
  type CommentOrder,
  type CommentOrderKey,
} from "@eva/shared/commentOrder";

/** A comment list's order, saved per list in this browser. */
export function useCommentOrder(key: CommentOrderKey) {
  return useLocalStorage<CommentOrder>(`eva:${key}`, "newest", {
    deserializer: (raw) => {
      const parsed = commentOrderSchema.safeParse(JSON.parse(raw));
      return parsed.success ? parsed.data : "newest";
    },
  });
}

export function CommentOrderButton({
  order,
  onChange,
}: {
  order: CommentOrder;
  onChange: (order: CommentOrder) => void;
}) {
  return (
    <Button
      size="xs"
      variant="ghost"
      className="shrink-0"
      onClick={() => onChange(toggledCommentOrder(order))}
      aria-label={COMMENT_ORDER_COPY.toggle(order)}
    >
      <IconArrowsSort aria-hidden />
      {COMMENT_ORDER_COPY.label(order)}
    </Button>
  );
}
