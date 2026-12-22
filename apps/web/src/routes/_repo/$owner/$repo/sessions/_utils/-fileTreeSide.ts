export type FileTreeSide = "left" | "right";

export function fileTreeSideFromStorage(value: string): FileTreeSide {
  return value === "right" ? "right" : "left";
}
