export type ComposerTraits<TReasoningLevel = string> = {
  reasoningLevel?: TReasoningLevel;
  thinkingEnabled?: boolean;
  use1mContext?: boolean;
  fastMode?: boolean;
};

export type ComposerTraitFields<TReasoningLevel = string> = {
  lastReasoningLevel?: TReasoningLevel;
  lastThinkingEnabled?: boolean;
  lastUse1mContext?: boolean;
  lastFastMode?: boolean;
};

export type StoredComposerTraits<TReasoningLevel = string> = {
  effortLevel?: TReasoningLevel;
  thinkingEnabled?: boolean;
  use1mContext?: boolean;
  fastMode?: boolean;
};

export function composerTraitFields<TReasoningLevel = string>(
  traits: ComposerTraits<TReasoningLevel>,
): ComposerTraitFields<TReasoningLevel> {
  return {
    ...(traits.reasoningLevel !== undefined
      ? { lastReasoningLevel: traits.reasoningLevel }
      : {}),
    ...(traits.thinkingEnabled !== undefined
      ? { lastThinkingEnabled: traits.thinkingEnabled }
      : {}),
    ...(traits.use1mContext !== undefined
      ? { lastUse1mContext: traits.use1mContext }
      : {}),
    ...(traits.fastMode !== undefined ? { lastFastMode: traits.fastMode } : {}),
  };
}

export function hasComposerTraitUpdate<TReasoningLevel = string>(
  traits: ComposerTraits<TReasoningLevel>,
): boolean {
  return (
    traits.reasoningLevel !== undefined ||
    traits.thinkingEnabled !== undefined ||
    traits.use1mContext !== undefined ||
    traits.fastMode !== undefined
  );
}

export function storedComposerTraits<TReasoningLevel = string>(
  fields: ComposerTraitFields<TReasoningLevel> | null | undefined,
): StoredComposerTraits<TReasoningLevel> {
  return {
    effortLevel: fields?.lastReasoningLevel,
    thinkingEnabled: fields?.lastThinkingEnabled,
    use1mContext: fields?.lastUse1mContext,
    fastMode: fields?.lastFastMode,
  };
}
