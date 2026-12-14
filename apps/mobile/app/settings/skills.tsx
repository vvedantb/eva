import { api, type Id } from "@eva/backend";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { IconFileText, IconRefresh, IconSparkles } from "@tabler/icons-react-native";
import { Button } from "@vvedantb/native-ui/button";
import { RouterStackPageHeader } from "@vvedantb/native-ui/expo-router";
import { ScreenContainer, SettingsEmptyState, SettingsSection } from "@vvedantb/native-ui/layout";
import {
  Badge,
  CenteredSpinner,
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@vvedantb/native-ui/primitives";
import { toast } from "@vvedantb/native-ui/toast";
import { useAction, useMutation, useQuery } from "convex/react";
import type { OptimisticLocalStore } from "convex/browser";
import type { FunctionReturnType } from "convex/server";
import { useState, type ReactNode } from "react";
import { Text, View } from "react-native";
import { RepoPicker, useRepoParam } from "@/ui/RepoPicker";
import { useScheme } from "@/ui/theme";

type RepoSkill = FunctionReturnType<typeof api.repoSkills.listByRepo>[number];
type SystemSkill = FunctionReturnType<typeof api.repoSystemSkills.listForRepo>[number];
type Viewing = { kind: "repo"; skill: RepoSkill } | { kind: "system"; name: string };
type SyncResult = { summary: string | null; warnings: string[]; error: string | null };

const NO_SYNC: SyncResult = { summary: null, warnings: [], error: null };

/**
 * An app's Settings → Skills, as the web page: Sync from GitHub (its
 * summary, warnings or error), Eva skills with Install / Uninstall (not for
 * an always-installed one), and the repo's synced skills, stale ones last
 * and faded. View contents shows a skill's SKILL.md in a sheet.
 */
export default function SkillsSettingsScreen() {
  const { repos, repo, setRepo } = useRepoParam();
  return (
    <View className="flex-1">
      <RouterStackPageHeader title="Skills" fallbackHref="/settings" />
      {repos === undefined ? (
        <CenteredSpinner label="Loading apps" />
      ) : !repo ? (
        <SettingsEmptyState icon={IconSparkles} title="No repos" />
      ) : (
        <ScreenContainer>
          <View className="gap-8">
            <RepoPicker repos={repos} value={repo} onChange={setRepo} />
            <Skills key={repo._id} repoId={repo._id} />
          </View>
        </ScreenContainer>
      )}
    </View>
  );
}

function Skills({ repoId }: { repoId: Id<"githubRepos"> }) {
  const theme = EVA_THEME[useScheme()];
  const skills = useQuery(api.repoSkills.listByRepo, { repoId });
  const systemSkills = useQuery(api.repoSystemSkills.listForRepo, { repoId });
  const setInstalled = (store: OptimisticLocalStore, name: string, installed: boolean) => {
    const current = store.getQuery(api.repoSystemSkills.listForRepo, { repoId });
    if (current) store.setQuery(api.repoSystemSkills.listForRepo, { repoId }, current.map((skill) => (skill.name === name ? { ...skill, installed } : skill)));
  };
  const install = useMutation(api.repoSystemSkills.install).withOptimisticUpdate((store, args) => setInstalled(store, args.name, true));
  const uninstall = useMutation(api.repoSystemSkills.uninstall).withOptimisticUpdate((store, args) => setInstalled(store, args.name, false));
  const syncFromGithub = useAction(api.repoSkills.syncFromGithub);
  const [syncing, setSyncing] = useState(false);
  const [sync, setSync] = useState<SyncResult>(NO_SYNC);
  const [viewing, setViewing] = useState<Viewing | null>(null);

  if (skills === undefined) return <CenteredSpinner label="Loading skills" />;
  const ordered = [...skills.filter((skill) => skill.available), ...skills.filter((skill) => !skill.available)];

  const runSync = () => {
    if (syncing) return;
    setSyncing(true);
    setSync(NO_SYNC);
    syncFromGithub({ repoId })
      .then(
        (result) =>
          setSync({
            summary: `${result.available} available, ${result.stale} stale, ${result.skipped} skipped.`,
            warnings: result.warnings,
            error: null,
          }),
        (error: Error) => setSync({ ...NO_SYNC, error: error.message || "Failed to sync skills from GitHub." }),
      )
      .then(() => setSyncing(false));
  };
  const toggle = (skill: SystemSkill) => {
    const done = skill.installed
      ? uninstall({ repoId, name: skill.name }).then(
          () => toast.success("Skill uninstalled", { id: "skill-uninstall" }),
          () => toast.error("Couldn't uninstall skill", { id: "skill-uninstall" }),
        )
      : install({ repoId, name: skill.name }).then(
          () => toast.success("Skill installed", { id: "skill-install" }),
          () => toast.error("Couldn't install skill", { id: "skill-install" }),
        );
    void done;
  };

  return (
    <>
      <View className="gap-3">
        <Button
          variant="secondary"
          loading={syncing}
          disabled={syncing}
          leftIcon={<IconRefresh size={16} color={theme.foreground} />}
          onPress={runSync}
        >
          {syncing ? "Syncing..." : "Sync from GitHub"}
        </Button>
        {sync.error ? (
          <Note text={sync.error} color={theme.destructive} border={theme.destructive} />
        ) : null}
        {sync.summary ? <Note text={sync.summary} color={theme.mutedForeground} border={theme.border} /> : null}
      </View>
      {sync.warnings.length > 0 ? (
        <SettingsSection title="Sync warnings">
          <View className="gap-1">
            {sync.warnings.map((warning) => (
              <Text key={warning} className="font-instrument-sans text-xs leading-relaxed" style={{ color: theme.mutedForeground }}>
                {warning}
              </Text>
            ))}
          </View>
        </SettingsSection>
      ) : null}
      <SettingsSection title="Eva skills" bodyVariant="list">
        {(systemSkills ?? []).map((skill) => (
          <SkillCard
            key={skill.name}
            title={skill.name}
            badges={skill.installed ? [skill.alwaysInstalled ? "Always installed" : "Installed"] : []}
            description={skill.description}
            onView={() => setViewing({ kind: "system", name: skill.name })}
            action={
              skill.alwaysInstalled ? null : (
                <Button size="sm" variant={skill.installed ? "outline" : "default"} fullWidth={false} onPress={() => toggle(skill)}>
                  {skill.installed ? "Uninstall" : "Install"}
                </Button>
              )
            }
          />
        ))}
      </SettingsSection>
      <SettingsSection title="Repo skills" bodyVariant="list">
        {ordered.length > 0 ? (
          ordered.map((skill) => (
            <SkillCard
              key={skill._id}
              title={skill.title}
              badges={[...(skill.available ? [] : ["Stale"]), ...(skill.sourcePath?.startsWith(".claude/skills/") ? ["Claude"] : [])]}
              sourcePath={skill.sourcePath}
              description={skill.description || "No description found in SKILL.md."}
              faded={!skill.available}
              onView={skill.sourcePath ? () => setViewing({ kind: "repo", skill }) : undefined}
            />
          ))
        ) : (
          <SettingsEmptyState
            icon={IconSparkles}
            title="No skills synced yet"
            description="Add a SKILL.md under .agents/skills or .claude/skills on the base branch, then select Sync from GitHub."
          />
        )}
      </SettingsSection>
      <Sheet open={viewing !== null} onOpenChange={(open) => !open && setViewing(null)}>
        <SheetContent>
          {viewing?.kind === "repo" ? (
            <RepoSkillContent skill={viewing.skill} onDone={() => setViewing(null)} />
          ) : viewing?.kind === "system" ? (
            <SystemSkillContent repoId={repoId} name={viewing.name} onDone={() => setViewing(null)} />
          ) : null}
        </SheetContent>
      </Sheet>
    </>
  );
}

function Note({ text, color, border }: { text: string; color: string; border: string }) {
  return (
    <View className="rounded-lg border px-3 py-2" style={{ borderColor: border }}>
      <Text className="font-instrument-sans text-xs" style={{ color }}>
        {text}
      </Text>
    </View>
  );
}

function SkillCard({
  title,
  badges,
  sourcePath,
  description,
  faded,
  onView,
  action,
}: {
  title: string;
  badges: string[];
  sourcePath?: string;
  description: string;
  faded?: boolean;
  onView?: () => void;
  action?: ReactNode;
}) {
  const theme = EVA_THEME[useScheme()];
  return (
    <View className="gap-2 px-4 py-3" style={{ opacity: faded ? 0.6 : 1 }}>
      <View className="flex-row flex-wrap items-center gap-2">
        <Text className="font-instrument-sans-medium text-sm" style={{ color: theme.foreground, fontWeight: "500" }}>
          {title}
        </Text>
        {badges.map((badge) => (
          <Badge key={badge} variant="secondary" textClassName="text-xs">
            {badge}
          </Badge>
        ))}
      </View>
      {sourcePath ? (
        <Text numberOfLines={1} className="font-mono text-xs" style={{ color: theme.mutedForeground }}>
          {sourcePath}
        </Text>
      ) : null}
      <Text numberOfLines={3} className="font-instrument-sans text-xs leading-relaxed" style={{ color: theme.mutedForeground }}>
        {description}
      </Text>
      {onView || action ? (
        <View className="flex-row flex-wrap items-center gap-2">
          {onView ? (
            <Button size="sm" variant="outline" fullWidth={false} leftIcon={<IconFileText size={14} color={theme.foreground} />} onPress={onView}>
              View contents
            </Button>
          ) : null}
          {action}
        </View>
      ) : null}
    </View>
  );
}

function RepoSkillContent({ skill, onDone }: { skill: RepoSkill; onDone: () => void }) {
  const content = useQuery(api.repoSkills.getContentById, { skillId: skill._id });
  return (
    <SkillContentSheet
      title={skill.title}
      subtitle={skill.sourcePath}
      content={content === undefined ? undefined : (content?.content ?? null)}
      emptyText="No stored contents yet. Run Sync from GitHub to fetch SKILL.md."
      onDone={onDone}
    />
  );
}

function SystemSkillContent({ repoId, name, onDone }: { repoId: Id<"githubRepos">; name: string; onDone: () => void }) {
  const content = useQuery(api.repoSystemSkills.getContentByName, { repoId, name });
  return (
    <SkillContentSheet
      title={name}
      subtitle="Served by the Eva MCP server when the agent invokes this skill, filled in for this repo."
      content={content === undefined ? undefined : (content?.content ?? null)}
      emptyText="Contents unavailable for this repo."
      onDone={onDone}
    />
  );
}

function SkillContentSheet({
  title,
  subtitle,
  content,
  emptyText,
  onDone,
}: {
  title: string;
  subtitle?: string;
  content: string | null | undefined;
  emptyText: string;
  onDone: () => void;
}) {
  const theme = EVA_THEME[useScheme()];
  return (
    <>
      <SheetHeader>
        <SheetTitle>{title}</SheetTitle>
        {subtitle ? <SheetDescription>{subtitle}</SheetDescription> : null}
      </SheetHeader>
      <SheetBody>
        {content === undefined ? (
          <CenteredSpinner label="Loading skill" />
        ) : content === null ? (
          <Text className="font-instrument-sans text-xs" style={{ color: theme.mutedForeground }}>
            {emptyText}
          </Text>
        ) : (
          <View className="rounded-lg border p-3" style={{ borderColor: theme.border, backgroundColor: theme.secondary }}>
            <Text selectable className="font-mono text-xs leading-relaxed" style={{ color: theme.foreground }}>
              {content}
            </Text>
          </View>
        )}
      </SheetBody>
      <SheetFooter>
        <Button variant="outline" onPress={onDone}>
          Close
        </Button>
      </SheetFooter>
    </>
  );
}
