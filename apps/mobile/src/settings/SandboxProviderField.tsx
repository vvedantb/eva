import { api, type Doc } from "@eva/backend";
import { DEFAULT_SANDBOX_PROVIDER, SANDBOX_PROVIDER_OPTIONS } from "@eva/shared";
import { SettingsField } from "@vvedantb/native-ui/layout";
import { SheetRow } from "@vvedantb/native-ui/primitives";
import { toast } from "@vvedantb/native-ui/toast";
import { useMutation, useQuery } from "convex/react";
import { View } from "react-native";

export function SandboxProviderField({ repo }: { repo: Doc<"githubRepos"> }) {
  const usable = useQuery(api.githubRepos.listUsableSandboxProviders, { repoId: repo._id });
  const setProvider = useMutation(api.githubRepos.setSandboxProvider);
  const current = repo.sandboxProvider ?? DEFAULT_SANDBOX_PROVIDER;
  return (
    <SettingsField label="Sandbox provider" description="Applies to new sandboxes. A change rebuilds the snapshot.">
      <View>
        {SANDBOX_PROVIDER_OPTIONS.map(({ value, label, envKey }) => {
          const blocked = usable !== undefined && !usable.includes(value);
          return (
            <SheetRow
              key={value}
              title={label}
              detail={blocked ? `Needs ${envKey}` : undefined}
              active={current === value}
              disabled={blocked}
              onPress={() => {
                setProvider({ repoId: repo._id, provider: value }).catch(() =>
                  toast.error("Couldn't change the sandbox provider", { id: "sandbox-provider" }),
                );
              }}
            />
          );
        })}
      </View>
    </SettingsField>
  );
}
