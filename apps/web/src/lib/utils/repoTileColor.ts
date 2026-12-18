import { catColorForSlot } from "@vvedantb/ui";
import { repoTileSlot } from "@eva/shared";

export interface RepoTileColor {
  bg: string;
  text: string;
}

export function repoTileColor(seed: string): RepoTileColor {
  const { bgTint, text } = catColorForSlot(repoTileSlot(seed));
  return { bg: bgTint, text };
}
