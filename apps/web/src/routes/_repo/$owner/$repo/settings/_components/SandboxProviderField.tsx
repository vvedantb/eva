import { useId } from "react";
import { useMutation, useQuery } from "convex/react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  SettingsField,
} from "@vvedantb/ui";
import { api, type Id } from "@eva/backend";
import {
  DEFAULT_SANDBOX_PROVIDER,
  SANDBOX_PROVIDER_OPTIONS,
  type SandboxProviderKind,
} from "@eva/shared";
import { catchMutationError } from "@/lib/utils/mutationToast";

export function SandboxProviderField({
  repoId,
  provider = DEFAULT_SANDBOX_PROVIDER,
}: {
  repoId: Id<"githubRepos">;
  provider?: SandboxProviderKind;
}) {
  const fieldId = useId();
  const usable = useQuery(api.githubRepos.listUsableSandboxProviders, { repoId });
  const setProvider = useMutation(api.githubRepos.setSandboxProvider);
  return (
    <SettingsField
      label="Sandbox provider"
      htmlFor={fieldId}
      description="Applies to new sandboxes. A change rebuilds the snapshot."
    >
      <Select
        value={provider}
        onValueChange={(value) => {
          const option = SANDBOX_PROVIDER_OPTIONS.find(
            (candidate) => candidate.value === value,
          );
          if (!option) return;
          void catchMutationError(
            setProvider({ repoId, provider: option.value }),
            "Couldn't change the sandbox provider",
            "sandbox-provider",
          );
        }}
      >
        <SelectTrigger id={fieldId} className="h-9">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {SANDBOX_PROVIDER_OPTIONS.map(({ value, label, envKey }) => {
            const blocked = usable !== undefined && !usable.includes(value);
            return (
              <SelectItem key={value} value={value} disabled={blocked}>
                {blocked ? `${label} (needs ${envKey})` : label}
              </SelectItem>
            );
          })}
        </SelectContent>
      </Select>
    </SettingsField>
  );
}
