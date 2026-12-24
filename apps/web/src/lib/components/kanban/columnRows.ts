import type { ReactNode } from "react";

export type KanbanGroup<T> = { key: string; header: ReactNode; items: T[] };

type ColumnRow<T> =
  | { kind: "header"; key: string; node: ReactNode }
  | { kind: "item"; key: string; item: T };

/** A column's rows for its virtual list: the cards, with a header row before each group. */
export function columnRows<T extends { _id: string }>(
  items: readonly T[],
  groups: readonly KanbanGroup<T>[] | undefined,
): ColumnRow<T>[] {
  const itemRow = (item: T): ColumnRow<T> => ({ kind: "item", key: item._id, item });
  if (!groups) return items.map(itemRow);
  return groups.flatMap((group): ColumnRow<T>[] => [
    { kind: "header", key: group.key, node: group.header },
    ...group.items.map(itemRow),
  ]);
}
