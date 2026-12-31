import type { ReactNode } from "react";

export type KanbanGroup<T> = { key: string; header?: ReactNode; items: T[] };

type ColumnRow<T> =
  | { kind: "header"; key: string; node: ReactNode }
  | { kind: "item"; key: string; item: T };

/** A column's rows for its virtual list: each group's header, when it has one, then its cards. */
export function columnRows<T extends { _id: string }>(
  groups: readonly KanbanGroup<T>[],
): ColumnRow<T>[] {
  return groups.flatMap((group): ColumnRow<T>[] => {
    const cards = group.items.map(
      (item): ColumnRow<T> => ({ kind: "item", key: item._id, item }),
    );
    return group.header === undefined
      ? cards
      : [{ kind: "header", key: group.key, node: group.header }, ...cards];
  });
}
