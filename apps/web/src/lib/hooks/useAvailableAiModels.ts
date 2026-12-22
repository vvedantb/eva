import { useSimpleViewPart } from "@eva/shared/experimentalFlags";
import { useQuery } from "convex-helpers/react/cache/hooks";
import type { ModelAccount } from "@vvedantb/ui";
import {
  api,
  getSimpleViewModelOptions,
  getVisibleAIModelOptions,
  normalizeAIModel,
  type Id,
} from "@eva/backend";
import { toPickerAccounts } from "@eva/shared";
import { useHeldQuery } from "@/lib/hooks/useHeldQuery";

export function useAvailableAiModels(
  repoId: Id<"githubRepos"> | null | undefined,
  currentModel?: string | null,
) {
  const availability = useQuery(
    api.githubRepos.getProviderAvailability,
    repoId ? { repoId } : "skip",
  );
  const simpleModelPicker = useSimpleViewPart("modelPicker");

  const normalizedModel = normalizeAIModel(currentModel);
  const visible = getVisibleAIModelOptions(availability, normalizedModel);
  const options = simpleModelPicker
    ? getSimpleViewModelOptions(visible, normalizedModel)
    : visible;

  return {
    availability,
    options,
    model: normalizedModel,
  };
}

function toModelAccounts(
  accounts: Parameters<typeof toPickerAccounts>[0] | undefined,
): {
  options: ReadonlyArray<ModelAccount>;
  resolveId: (id: string | null) => Id<"userProviderAccounts"> | undefined;
  ready: boolean;
} {
  const options: ReadonlyArray<ModelAccount> = toPickerAccounts(accounts ?? []);
  const resolveId = (
    id: string | null,
  ): Id<"userProviderAccounts"> | undefined =>
    id ? accounts?.find((account) => account._id === id)?._id : undefined;
  return { options, resolveId, ready: accounts !== undefined };
}

export function useProviderAccounts(): {
  options: ReadonlyArray<ModelAccount>;
  resolveId: (id: string | null) => Id<"userProviderAccounts"> | undefined;
  ready: boolean;
} {
  const accounts = useQuery(api.userProviderAccounts.listSelectable, {});
  return toModelAccounts(accounts);
}

export function useTaskOwnerProviderAccounts(
  taskId: Id<"sessions"> | null | undefined,
): {
  options: ReadonlyArray<ModelAccount>;
  resolveId: (id: string | null) => Id<"userProviderAccounts"> | undefined;
  ready: boolean;
} {
  const accounts = useQuery(
    api.userProviderAccounts.listForTaskOwner,
    taskId ? { sessionId: taskId } : "skip",
  );
  return toModelAccounts(accounts);
}

export function useAutomationOwnerProviderAccounts(
  automationId: Id<"automations">,
): {
  options: ReadonlyArray<ModelAccount>;
  resolveId: (id: string | null) => Id<"userProviderAccounts"> | undefined;
  ready: boolean;
} {
  const accounts = useQuery(api.userProviderAccounts.listForAutomationOwner, {
    automationId,
  });
  return toModelAccounts(accounts);
}

export function useProjectOwnerProviderAccounts(
  projectId: Id<"projects">,
): {
  options: ReadonlyArray<ModelAccount>;
  resolveId: (id: string | null) => Id<"userProviderAccounts"> | undefined;
  ready: boolean;
} {
  const accounts = useQuery(api.userProviderAccounts.listForProjectOwner, {
    projectId,
  });
  return toModelAccounts(accounts);
}

export function useSessionOwnerProviderAccounts(
  sessionId: Id<"sessions"> | null | undefined,
  active = true,
): {
  options: ReadonlyArray<ModelAccount>;
  resolveId: (id: string | null) => Id<"userProviderAccounts"> | undefined;
  ready: boolean;
} {
  const accounts = useHeldQuery(
    api.userProviderAccounts.listForSessionOwner,
    sessionId && active ? { sessionId } : "skip",
  );
  return toModelAccounts(accounts);
}
