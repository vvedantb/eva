import { z } from "zod";
import { jsonParser, persistedStore } from "@/storage/persistedStore";

export function sectionIndex(sections: ReadonlyArray<{ id: string }>, param: string | undefined): number {
  return Math.max(0, sections.findIndex((option) => option.id === param));
}

export const lastTabSection = persistedStore<string | null>("tabSection", null, jsonParser(z.string().nullable()));
