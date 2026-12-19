import { ALL_APPS } from "@eva/shared/appFilter";
import { z } from "zod";

export const APP_FILTER_STORAGE_KEY = "eva:app-filter:v1";

const savedValue = z.string().catch(ALL_APPS);

export function savedAppFilterValue(): string {
  const raw = localStorage.getItem(APP_FILTER_STORAGE_KEY);
  if (raw === null) return ALL_APPS;
  try {
    return savedValue.parse(JSON.parse(raw));
  } catch {
    return ALL_APPS;
  }
}
