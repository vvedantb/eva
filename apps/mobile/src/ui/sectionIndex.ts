import type { useRouter } from "expo-router";
import { z } from "zod";
import { jsonParser, persistedStore } from "@/storage/persistedStore";

export function sectionIndex(sections: ReadonlyArray<{ id: string }>, param: string | undefined): number {
  return Math.max(0, sections.findIndex((option) => option.id === param));
}

export const lastTabSection = persistedStore<string | null>("tabSection", null, jsonParser(z.string().nullable()));

const TAB_ROOT = { inbox: "/", sessions: "/sessions", more: "/more" } as const;

export type TabSection = { tab: keyof typeof TAB_ROOT; section: string };

export function tabSectionHref({ tab, section }: TabSection) {
  lastTabSection.set(tab, section);
  return TAB_ROOT[tab];
}

export function goBackOrShowSection(router: Pick<ReturnType<typeof useRouter>, "canGoBack" | "back" | "replace">, target: TabSection) {
  if (router.canGoBack()) router.back();
  else router.replace(tabSectionHref(target));
}
