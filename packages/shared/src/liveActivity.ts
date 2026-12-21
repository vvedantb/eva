/**
 * Joins the serialized step lists that the backend stores apart: the finished
 * chunks, oldest first, then the steps after them.
 */
export function joinActivity(chunks: readonly string[], tail: string): string {
  if (chunks.length === 0) return tail;
  const inner = [...chunks, tail]
    .map((list) => list.slice(1, -1))
    .filter((list) => list !== "");
  return `[${inner.join(",")}]`;
}
