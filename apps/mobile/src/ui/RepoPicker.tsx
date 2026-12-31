import { api, type Id } from "@eva/backend";
import { repoDisplayLabel } from "@eva/shared";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { IconBrandGithub, IconChevronDown } from "@vvedantb/native-ui/icons";
import { SheetRow } from "@vvedantb/native-ui/primitives";
import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, Text } from "react-native";
import { z } from "zod";
import { FooterSheet } from "@/chat/ComposerFooter";
import { jsonParser, persistedStore } from "@/storage/persistedStore";
import { RepoLogo } from "@/ui/RepoLogo";
import { useScheme, XS_TRACKING } from "@/ui/theme";

type Repo = FunctionReturnType<typeof api.githubRepos.list>[number];

const lastRepo = persistedStore<string | null>("repo", null, jsonParser(z.string().nullable()));

export function useLastRepoId(): string | null {
  return lastRepo.useValue("last");
}

export function rememberRepo(repoId: string) {
  lastRepo.set("last", repoId);
}

export function useRepoParam() {
  const router = useRouter();
  const { repo: repoParam } = useLocalSearchParams<{ repo?: string }>();
  const repos = useQuery(api.githubRepos.list, {});
  const last = useLastRepoId();
  const repo =
    repos?.find((candidate) => candidate._id === repoParam) ?? repos?.find((candidate) => candidate._id === last) ?? repos?.[0];
  return {
    repos,
    repo,
    setRepo: (repoId: Id<"githubRepos">) => {
      rememberRepo(repoId);
      router.setParams({ repo: repoId });
    },
  };
}

export function repoName(repo: Repo): string {
  return repoDisplayLabel(repo);
}

export function RepoPicker({
  repos,
  value,
  onChange,
}: {
  repos: Repo[];
  value: Repo;
  onChange: (repoId: Id<"githubRepos">) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <RepoPickerTrigger repo={value} expanded={open} onPress={() => setOpen(true)} />
      <RepoSheet open={open} onOpenChange={setOpen} repos={repos} value={value} onChange={onChange} />
    </>
  );
}

export function RepoPickerTrigger({ repo, expanded, onPress }: { repo: Repo; expanded: boolean; onPress: () => void }) {
  const theme = EVA_THEME[useScheme()];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Repo: ${repoName(repo)}`}
      accessibilityState={{ expanded }}
      onPress={onPress}
      className="min-h-11 flex-row items-center gap-1.5 self-start active:opacity-70"
    >
      <RepoLogo
        logoUrl={repo.logoUrl}
        computerId={repo.computerId}
        size={16}
        fallback={<IconBrandGithub size={16} color={theme.mutedForeground} />}
      />
      <Text
        numberOfLines={1}
        className="font-instrument-sans-medium shrink text-sm"
        style={{ color: theme.foreground, fontWeight: "500", letterSpacing: XS_TRACKING }}
      >
        {repoName(repo)}
      </Text>
      <IconChevronDown size={14} color={theme.mutedForeground} />
    </Pressable>
  );
}

function RepoSheet({
  open,
  onOpenChange,
  repos,
  value,
  onChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  repos: Repo[];
  value: Repo | undefined;
  onChange: (repoId: Id<"githubRepos">) => void;
}) {
  return (
    <FooterSheet open={open} onOpenChange={onOpenChange} title="Repo">
      {repos.map((repo) => (
        <SheetRow
          key={repo._id}
          icon={IconBrandGithub}
          leading={repo.logoUrl ? <RepoLogo logoUrl={repo.logoUrl} size={22} /> : undefined}
          title={repoName(repo)}
          active={repo._id === value?._id}
          onPress={() => {
            onChange(repo._id);
            onOpenChange(false);
          }}
        />
      ))}
    </FooterSheet>
  );
}
