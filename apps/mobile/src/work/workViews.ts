/** The views of the Work tab; the tab opens on the last one picked. */
export const WORK_VIEWS = [
  { id: "list", label: "List" },
  { id: "board", label: "Sessions board" },
  { id: "projects", label: "Projects board" },
] as const;

export type WorkView = (typeof WORK_VIEWS)[number]["id"];
