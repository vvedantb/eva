import { api, type Id } from "@eva/backend";
import { ALL_APPS, resolveAppFilter } from "@eva/shared/appFilter";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { IconApps, IconBrandGithub, IconChevronDown, type IconProps } from "@tabler/icons-react-native";
import { EmptyState, SheetRow } from "@vvedantb/native-ui/primitives";
import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useState, type ComponentType, type ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import { z } from "zod";
import { FooterSheet } from "@/chat/ComposerFooter";
import { jsonParser, persistedStore } from "@/storage/persistedStore";
import { RepoLogo } from "@/ui/RepoLogo";
import { repoName } from "@/ui/RepoPicker";
import { useScheme, XS_TRACKING } from "@/ui/theme";

export type App = FunctionReturnType<typeof api.githubRepos.list>[number];

const savedAppFilter = persistedStore<string>("appFilter", ALL_APPS, jsonParser(z.string()));

/**
 * The app filter of the cross-app lists (Projects, Quick Tasks, Today), as the
 * web `useAppFilter`: one choice saved on this device, an app or "All apps"
 * (the default). `apps` is the one picked, or every app; `showApp` says
 * whether rows name their app (every app, and more than one).
 */
export function useAppFilter() {
  const repos = useQuery(api.githubRepos.list, {});
  const filter = resolveAppFilter(repos, savedAppFilter.useValue("saved"));
  return {
    repos,
    ...filter,
    showApp: filter.selected === undefined && (repos?.length ?? 0) > 1,
    appOf: (repoId: string | undefined) => repos?.find((repo) => repo._id === repoId),
    setValue: (next: string) => savedAppFilter.set("saved", next),
  };
}

function AppMark({ app, size }: { app: App; size: number }) {
  const muted = EVA_THEME[useScheme()].mutedForeground;
  return <RepoLogo logoUrl={app.logoUrl} size={size} fallback={<IconBrandGithub size={size} color={muted} />} />;
}

/** The web `AppTag` over a card on "All apps": the app's 14 logo and its name, small and muted. */
export function AppTag({ app }: { app: App }) {
  const muted = EVA_THEME[useScheme()].mutedForeground;
  return (
    <View className="min-w-0 flex-row items-center gap-1.5">
      <AppMark app={app} size={14} />
      <Text numberOfLines={1} className="font-instrument-sans-medium shrink text-xs" style={{ color: muted, fontWeight: "500", letterSpacing: XS_TRACKING }}>
        {repoName(app)}
      </Text>
    </View>
  );
}

/**
 * The web `AppFilter` at phone width: the picked app (logo and name), or
 * "All apps", and a chevron, 44 high; a tap opens a sheet with "All apps"
 * then each app, the current one checked.
 */
export function AppPicker({ repos, value, onChange }: { repos: App[]; value: string; onChange: (value: string) => void }) {
  const theme = EVA_THEME[useScheme()];
  const [open, setOpen] = useState(false);
  const selected = repos.find((repo) => repo._id === value);
  const label = selected ? repoName(selected) : "All apps";
  const pick = (next: string) => {
    onChange(next);
    setOpen(false);
  };
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`App: ${label}`}
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(true)}
        className="min-h-11 flex-row items-center gap-1.5 self-start active:opacity-70"
      >
        {selected ? <AppMark app={selected} size={16} /> : <IconApps size={16} color={theme.mutedForeground} />}
        <Text
          numberOfLines={1}
          className="font-instrument-sans-medium shrink text-sm"
          style={{ color: theme.foreground, fontWeight: "500", letterSpacing: XS_TRACKING }}
        >
          {label}
        </Text>
        <IconChevronDown size={14} color={theme.mutedForeground} />
      </Pressable>
      <FooterSheet open={open} onOpenChange={setOpen} title="App">
        <AppChoices repos={repos} selected={selected} onPick={pick} />
      </FooterSheet>
    </>
  );
}

/** The app filter's choices: "All apps" then each app, the current one checked. */
export function AppChoices({
  repos,
  selected,
  onPick,
}: {
  repos: App[];
  selected: App | undefined;
  onPick: (value: string) => void;
}) {
  return (
    <>
      <SheetRow icon={IconApps} title="All apps" active={selected === undefined} onPress={() => onPick(ALL_APPS)} />
      {repos.map((repo) => (
        <SheetRow
          key={repo._id}
          icon={IconBrandGithub}
          leading={repo.logoUrl ? <RepoLogo logoUrl={repo.logoUrl} size={22} /> : undefined}
          title={repoName(repo)}
          active={repo._id === selected?._id}
          onPress={() => onPick(repo._id)}
        />
      ))}
    </>
  );
}

/**
 * A cross-app section: `placeholder` while the apps load, "No repos" with
 * `icon` when there are none, else the app picker over `children` for the
 * shown apps, keyed on the choice so its state starts fresh.
 */
export function AppSection({
  icon,
  placeholder,
  children,
}: {
  icon: ComponentType<IconProps>;
  placeholder: ReactNode;
  children: (filter: ReturnType<typeof useAppFilter> & { apps: App[] }) => ReactNode;
}) {
  const filter = useAppFilter();
  const { repos, apps } = filter;
  if (repos === undefined || apps === undefined) return placeholder;
  if (repos.length === 0) {
    return <EmptyState icon={icon} title="No repos" description="Connect a repo on the web. It shows up here." />;
  }
  return (
    <View className="flex-1">
      <View className="px-4">
        <AppPicker repos={repos} value={filter.value} onChange={filter.setValue} />
      </View>
      <View key={filter.value} className="flex-1">
        {children({ ...filter, apps })}
      </View>
    </View>
  );
}

/** The ids of the shown apps, for the per-app queries. */
export function appIds(apps: readonly App[]): Id<"githubRepos">[] {
  return apps.map((app) => app._id);
}
