import { useLocalStorage } from "usehooks-ts";

export function useDiffIgnoreWhitespace() {
  return useLocalStorage("eva:pr-diff-ignore-ws", false);
}
