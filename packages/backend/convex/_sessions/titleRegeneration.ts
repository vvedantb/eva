import { isTitleRegenerating } from "@eva/shared";
import type { Doc } from "../_generated/dataModel";

/**
 * A session title regeneration is idle or running (a fresh `titleRegeneration`
 * held by one run's token). A run starts only from idle, or over a stale run
 * (`TITLE_REGENERATION_STALE_MS`); only the run holding the token finishes it.
 */
type TitleRegenerationFields = Pick<
  Doc<"sessions">,
  "titleRegeneration" | "titleRegenerationToken"
>;

export function canStartTitleRegeneration(
  session: TitleRegenerationFields,
  now: number,
): boolean {
  return !isTitleRegenerating(session.titleRegeneration, now);
}

export function ownsTitleRegeneration(
  session: TitleRegenerationFields,
  token: string,
): boolean {
  return session.titleRegenerationToken === token;
}

export function startTitleRegenerationPatch(
  token: string,
  now: number,
): TitleRegenerationFields {
  return { titleRegeneration: { startedAt: now }, titleRegenerationToken: token };
}

export const IDLE_TITLE_REGENERATION: TitleRegenerationFields = {
  titleRegeneration: undefined,
  titleRegenerationToken: undefined,
};
