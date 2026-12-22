import type { ReasoningLevel, StoredModelTraits } from "@eva/backend";

interface RunTraitFields {
  reasoningLevel?: ReasoningLevel;
  thinkingEnabled?: boolean;
  use1mContext?: boolean;
  fastMode?: boolean;
}

export function storedRunTraits(
  record: RunTraitFields | undefined | null,
): StoredModelTraits {
  return {
    effortLevel: record?.reasoningLevel,
    thinkingEnabled: record?.thinkingEnabled,
    use1mContext: record?.use1mContext,
    fastMode: record?.fastMode,
  };
}

export function toRunTraitArgs(traits: StoredModelTraits): RunTraitFields {
  return {
    ...(traits.effortLevel !== undefined
      ? { reasoningLevel: traits.effortLevel }
      : {}),
    ...(traits.thinkingEnabled !== undefined
      ? { thinkingEnabled: traits.thinkingEnabled }
      : {}),
    ...(traits.use1mContext !== undefined
      ? { use1mContext: traits.use1mContext }
      : {}),
    ...(traits.fastMode !== undefined ? { fastMode: traits.fastMode } : {}),
  };
}
