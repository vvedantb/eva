import { api, type Doc, type Id } from "@eva/backend";
import { FALLBACK_GIT_BASE_BRANCH } from "@eva/shared";
import { describeCron } from "@eva/shared/automations";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { formatBuildDuration, isSeededEntry, snapshotBuildStatus } from "@eva/shared/snapshotStatus";
import { IconAlertTriangle, IconCamera, IconCheck, IconChevronDown, IconChevronRight, IconPlayerPlay, IconPlayerStop, IconTrash } from "@tabler/icons-react-native";
import { RouterStackPageHeader } from "@vvedantb/native-ui/expo-router";
import { ScreenContainer, SettingsEmptyState, SettingsSection } from "@vvedantb/native-ui/layout";
import { Button, CenteredSpinner, Spinner } from "@vvedantb/native-ui/primitives";
import { withAlpha } from "@vvedantb/native-ui/theme";
import { toast } from "@vvedantb/native-ui/toast";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { CronField } from "@/automations/AutomationSettings";
import { CommandsSection } from "@/settings/CommandsSection";
import { SettingsSwitch } from "@/settings/SettingsSwitch";
import { RepoPicker, useRepoParam } from "@/ui/RepoPicker";
import { SegmentedTabs } from "@/ui/SegmentedTabs";
import { useScheme } from "@/ui/theme";

type Tab = "configuration" | "status" | "builds";
type Snapshot = NonNullable<FunctionReturnType<typeof api.repoSnapshots.getRepoSnapshot>>;
type Build = FunctionReturnType<typeof api.repoSnapshots.listBuilds>[number];
type SeededApps = FunctionReturnType<typeof api.repoSnapshots.getSeededAppStatus>;

const TABS: ReadonlyArray<{ value: Tab; label: string }> = [
  { value: "configuration", label: "Configuration" },
  { value: "status", label: "Status" },
  { value: "builds", label: "Builds" },
];

/**
 * An app's Settings → Snapshots, as the web page: Configuration (the cron
 * schedule, manual allowed; the branch and its scheduled-rebuilds switch; the
 * commands; Delete Config), Status (schedule, branch, last build, Rebuild Now
 * and Cancel Build, the base Image and the optional seeded snapshot) and
 * Builds (each build's date, duration, trigger, type, status and seeded
 * count; a tap shows its error, seeded apps and logs).
 */
export default function SnapshotsSettingsScreen() {
  const { repos, repo, setRepo } = useRepoParam();
  const [tab, setTab] = useState<Tab>("configuration");
  const app = useQuery(api.githubRepos.get, repo ? { id: repo._id } : "skip");
  return (
    <View className="flex-1">
      <RouterStackPageHeader title="Snapshots" fallbackHref="/settings" />
      {repos === undefined ? (
        <CenteredSpinner label="Loading apps" />
      ) : !repo ? (
        <SettingsEmptyState icon={IconCamera} title="No repos" />
      ) : (
        <ScreenContainer>
          <View className="gap-6">
            <RepoPicker repos={repos} value={repo} onChange={setRepo} />
            <SegmentedTabs value={tab} options={TABS} onChange={setTab} />
            {app ? <Snapshots key={app._id} app={app} tab={tab} /> : <CenteredSpinner label="Loading snapshots" />}
          </View>
        </ScreenContainer>
      )}
    </View>
  );
}

function Snapshots({ app, tab }: { app: Doc<"githubRepos">; tab: Tab }) {
  const snapshot = useQuery(api.repoSnapshots.getRepoSnapshot, { repoId: app._id });
  const builds = useQuery(api.repoSnapshots.listBuilds, snapshot ? { repoSnapshotId: snapshot._id } : "skip");
  const seededApps = useQuery(api.repoSnapshots.getSeededAppStatus, snapshot ? { repoSnapshotId: snapshot._id } : "skip");
  if (snapshot === undefined) return <CenteredSpinner label="Loading snapshots" />;
  if (tab === "configuration") return <ConfigurationTab app={app} snapshot={snapshot} />;
  if (!snapshot) return <NoSnapshotConfigured />;
  if (tab === "status") return <StatusTab app={app} snapshot={snapshot} builds={builds} seededApps={seededApps} />;
  return <BuildsTab builds={builds} />;
}

function NoSnapshotConfigured() {
  const theme = EVA_THEME[useScheme()];
  return (
    <View className="rounded-2xl" style={{ backgroundColor: theme.card }}>
      <SettingsEmptyState
        icon={IconCamera}
        title="No snapshot configured"
        description="Set a schedule and build commands on the Configuration tab to get started."
      />
    </View>
  );
}

function ConfigurationTab({ app, snapshot }: { app: Doc<"githubRepos">; snapshot: Snapshot | null }) {
  const theme = EVA_THEME[useScheme()];
  const saveRepoSnapshot = useMutation(api.repoSnapshots.saveRepoSnapshot);
  const setSnapshotEnabled = useMutation(api.repoSnapshots.setSnapshotEnabled);
  const deleteRepoSnapshot = useMutation(api.repoSnapshots.deleteRepoSnapshot);
  const remove = () => {
    if (!snapshot) return;
    deleteRepoSnapshot({ repoSnapshotId: snapshot._id }).then(
      () => toast.success("Snapshot config deleted", { id: "snapshot-config-delete" }),
      () => toast.error("Couldn't delete snapshot config", { id: "snapshot-config-delete" }),
    );
  };
  return (
    <View className="gap-6">
      <CronField allowManual cronSchedule={snapshot?.schedule ?? "manual"} onSave={(schedule) => void saveRepoSnapshot({ repoId: app._id, schedule })} />
      <SettingsSection
        title="Branch"
        action={
          snapshot ? (
            <SettingsSwitch
              label="Scheduled rebuilds enabled"
              checked={snapshot.enabled === true}
              onCheckedChange={(enabled) => void setSnapshotEnabled({ repoSnapshotId: snapshot._id, enabled })}
            />
          ) : undefined
        }
      >
        <Text className="font-instrument-sans text-sm" style={{ color: theme.foreground }}>
          {"Builds from "}
          <Text className="font-mono">{app.defaultBaseBranch ?? FALLBACK_GIT_BASE_BRANCH}</Text>
          {", the repo's default branch."}
        </Text>
      </SettingsSection>
      {snapshot ? <RebuildRequiredWarning /> : null}
      <CommandsSection app={app} />
      <Text className="font-instrument-sans text-xs" style={{ color: theme.mutedForeground, lineHeight: 18 }}>
        {"Requires Vercel Sandbox credentials: "}
        <Text className="font-mono">VERCEL_TOKEN</Text>
        {" and "}
        <Text className="font-mono">VERCEL_TEAM_ID</Text>
        {" (team or repo), and "}
        <Text className="font-mono">VERCEL_PROJECT_ID</Text>
        {" on this app — not borrowed from a sibling repo."}
      </Text>
      {snapshot ? (
        <Button variant="destructive" leftIcon={<IconTrash size={14} color={theme.destructiveForeground} />} onPress={remove}>
          Delete Config
        </Button>
      ) : null}
    </View>
  );
}

function RebuildRequiredWarning() {
  const theme = EVA_THEME[useScheme()];
  return (
    <View className="flex-row items-start gap-3 rounded-2xl p-3" style={{ backgroundColor: withAlpha(theme.warning, 0.1) }}>
      <IconAlertTriangle size={18} color={theme.warning} />
      <View className="min-w-0 flex-1">
        <Text className="font-instrument-sans-medium text-xs" style={{ color: theme.warning, fontWeight: "500" }}>
          Rebuild required after changes
        </Text>
        <Text className="font-instrument-sans mt-0.5 text-xs" style={{ color: theme.mutedForeground }}>
          Changes are baked into snapshots during build. After editing, rebuild the snapshot for changes to take effect.
        </Text>
      </View>
    </View>
  );
}

function StatusTab({
  app,
  snapshot,
  builds,
  seededApps,
}: {
  app: Doc<"githubRepos">;
  snapshot: Snapshot;
  builds: Build[] | undefined;
  seededApps: SeededApps | undefined;
}) {
  const theme = EVA_THEME[useScheme()];
  const startBuild = useMutation(api.repoSnapshots.startBuild);
  const cancelBuild = useMutation(api.repoSnapshots.cancelBuild);
  const [building, setBuilding] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const status = snapshotBuildStatus(snapshot, builds, seededApps);
  const { lastBuild, isRunning, isSeeding } = status;
  const busy = building || isRunning || isSeeding;
  const rebuild = () => {
    setBuilding(true);
    startBuild({ repoSnapshotId: snapshot._id, appRepoId: app._id })
      .catch(() => undefined)
      .then(() => setBuilding(false));
  };
  const cancel = (buildId: Id<"snapshotBuilds">) => {
    setCancelling(true);
    cancelBuild({ buildId })
      .catch(() => toast.error("Couldn't cancel build", { id: "snapshot-build-cancel" }))
      .then(() => setCancelling(false));
  };
  const schedule = snapshot.schedule === "manual" ? "Manual" : describeCron(snapshot.schedule);
  const facts = [
    { label: "Schedule", value: typeof schedule === "string" ? schedule : schedule.valid ? schedule.text : snapshot.schedule },
    { label: "Clone Branch", value: app.defaultBaseBranch ?? FALLBACK_GIT_BASE_BRANCH, mono: true },
    ...(lastBuild ? [{ label: "Last Build", value: buildDate(lastBuild.startedAt, true) }] : []),
  ];
  return (
    <View className="gap-6">
      <SettingsSection title="Current Status">
        <View className="gap-3">
          {facts.map((fact) => (
            <View key={fact.label}>
              <Text className="font-instrument-sans text-xs" style={{ color: theme.mutedForeground }}>
                {fact.label}
              </Text>
              <Text className={fact.mono ? "font-mono text-xs" : "font-instrument-sans text-xs"} style={{ color: theme.foreground }}>
                {fact.value}
              </Text>
            </View>
          ))}
          {lastBuild ? (
            <View>
              <Text className="font-instrument-sans text-xs" style={{ color: theme.mutedForeground }}>
                Status
              </Text>
              <BuildStatusBadge status={lastBuild.status} />
            </View>
          ) : null}
          <View className="flex-row flex-wrap gap-2">
            <Button
              size="sm"
              fullWidth={false}
              disabled={busy}
              leftIcon={busy ? <Spinner size="sm" /> : <IconPlayerPlay size={14} color={theme.primaryForeground} />}
              onPress={rebuild}
            >
              {building || isRunning ? "Building..." : isSeeding ? "Seeding..." : "Rebuild Now"}
            </Button>
            {isRunning && lastBuild ? (
              <Button
                size="sm"
                variant="destructive"
                fullWidth={false}
                disabled={cancelling}
                leftIcon={cancelling ? <Spinner size="sm" /> : <IconPlayerStop size={14} color={theme.destructiveForeground} />}
                onPress={() => cancel(lastBuild._id)}
              >
                Cancel Build
              </Button>
            ) : null}
          </View>
          <Text className="font-instrument-sans text-xs" style={{ color: theme.mutedForeground }}>
            {`Always rebuilds the base Image below.${status.hasSeedableApps ? " Also re-captures the optional seeded snapshot when apps have Stop Commands." : " No seed file or Stop Commands required."}`}
          </Text>
          {lastBuild?.status === "error" && lastBuild.error ? (
            <Text className="font-instrument-sans text-xs" style={{ color: theme.destructive }}>
              {lastBuild.error}
            </Text>
          ) : null}
        </View>
      </SettingsSection>
      <SettingsSection title="Images">
        <View className="gap-6">
          <View className="gap-1">
            <Text className="font-instrument-sans-medium text-xs" style={{ color: theme.foreground, fontWeight: "500" }}>
              Base Image
            </Text>
            <Text className="font-instrument-sans text-xs" style={{ color: theme.mutedForeground }}>
              Rebuild Now always refreshes this — no seed file needed.
            </Text>
            <View className="mt-2">
              {status.baseImageReady ? (
                <ActiveName name={status.activeBaseSnapshotId ?? ""} />
              ) : isRunning ? (
                <Working label="Building base Image…" />
              ) : (
                <Text className="font-instrument-sans text-xs" style={{ color: theme.mutedForeground }}>
                  {`${snapshot.baseSnapshotId ? `Last active: ${snapshot.baseSnapshotId} — ` : ""}${lastBuild?.status === "error" ? "Last build failed; tap Rebuild Now to retry." : "Not built yet; tap Rebuild Now."}`}
                </Text>
              )}
            </View>
          </View>
          <View className="gap-1">
            <Text className="font-instrument-sans-medium text-xs" style={{ color: theme.foreground, fontWeight: "500" }}>
              {"Seeded snapshot "}
              <Text style={{ color: theme.mutedForeground, fontWeight: "400" }}>(optional)</Text>
            </Text>
            <Text className="font-instrument-sans text-xs" style={{ color: theme.mutedForeground }}>
              Running-sandbox capture with DB and services already started. Only needed when cold boot is too slow. Add stop commands for the app in .eva/config.json; upload seed files only if startup commands reference them.
            </Text>
            <View className="mt-2">
              {seededApps === undefined ? (
                <Text className="font-instrument-sans text-xs" style={{ color: theme.mutedForeground }}>
                  Loading…
                </Text>
              ) : isSeeding ? (
                <Working label="Capturing seeded snapshot…" />
              ) : status.sharedSeededSnapshotName ? (
                <ActiveName name={status.sharedSeededSnapshotName} />
              ) : (
                <Text className="font-instrument-sans text-xs" style={{ color: theme.mutedForeground }}>
                  {status.hasSeedableApps
                    ? "Not captured yet — run Rebuild Now after configuring app startup/background/stop commands."
                    : "Not configured — no apps have Stop Commands. Sandboxes use the base Image only, which is fine for most repos."}
                </Text>
              )}
            </View>
          </View>
        </View>
      </SettingsSection>
    </View>
  );
}

function ActiveName({ name }: { name: string }) {
  const theme = EVA_THEME[useScheme()];
  return (
    <View className="flex-row items-start gap-1">
      <IconCheck size={12} color={theme.success} />
      <Text className="font-instrument-sans min-w-0 flex-1 text-xs" style={{ color: theme.mutedForeground }}>
        {"Active: "}
        <Text className="font-mono" style={{ color: theme.foreground }}>
          {name}
        </Text>
      </Text>
    </View>
  );
}

function Working({ label }: { label: string }) {
  const theme = EVA_THEME[useScheme()];
  return (
    <View className="flex-row items-center gap-1">
      <Spinner size="sm" />
      <Text className="font-instrument-sans text-xs" style={{ color: theme.primary }}>
        {label}
      </Text>
    </View>
  );
}

function BuildStatusBadge({ status }: { status: Build["status"] }) {
  const theme = EVA_THEME[useScheme()];
  const label = status === "running" ? "Running" : status === "success" ? "Success" : "Error";
  const color = status === "running" ? theme.primary : status === "success" ? theme.success : theme.destructive;
  return (
    <Text className="font-instrument-sans-medium text-xs" style={{ color, fontWeight: "500" }}>
      {label}
    </Text>
  );
}

function buildDate(at: number, withYear: boolean): string {
  return new Date(at).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    ...(withYear ? { year: "numeric" } : {}),
    hour: "2-digit",
    minute: "2-digit",
  });
}

function BuildsTab({ builds }: { builds: Build[] | undefined }) {
  const [expanded, setExpanded] = useState<string | null>(null);
  if (builds === undefined) return <CenteredSpinner label="Loading builds" />;
  return (
    <SettingsSection title="Build History" bodyVariant="list">
      {builds.length === 0 ? (
        <SettingsEmptyState icon={IconCamera} title="No builds yet" description="Tap Rebuild Now on the Status tab to run the first build." />
      ) : (
        builds.map((build) => (
          <BuildRow key={build._id} build={build} expanded={expanded === build._id} onToggle={() => setExpanded(expanded === build._id ? null : build._id)} />
        ))
      )}
    </SettingsSection>
  );
}

function BuildRow({ build, expanded, onToggle }: { build: Build; expanded: boolean; onToggle: () => void }) {
  const theme = EVA_THEME[useScheme()];
  const cancelBuild = useMutation(api.repoSnapshots.cancelBuild);
  const [cancelling, setCancelling] = useState(false);
  const seededApps = build.seededApps ?? [];
  const seeded = seededApps.filter(isSeededEntry).length;
  const kind = build.kind === "seeded" ? "Seeded" : build.kind === "base" ? "Base image" : null;
  const meta = [formatBuildDuration(build), build.triggeredBy === "cron" ? "Cron" : "Manual", kind, seededApps.length > 0 ? `${seeded}/${seededApps.length} seeded` : null].filter(
    (part): part is string => part !== null,
  );
  const Chevron = expanded ? IconChevronDown : IconChevronRight;
  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Build details"
        accessibilityState={{ expanded }}
        onPress={onToggle}
        className="min-h-14 flex-row items-center gap-3 px-4 py-2 active:opacity-70"
      >
        <Chevron size={14} color={theme.mutedForeground} />
        <View className="min-w-0 flex-1">
          <Text className="font-instrument-sans-medium text-sm" style={{ color: theme.foreground, fontWeight: "500" }}>
            {buildDate(build.startedAt, false)}
          </Text>
          <Text numberOfLines={1} className="font-instrument-sans text-xs" style={{ color: theme.mutedForeground }}>
            {meta.join(" · ")}
          </Text>
        </View>
        <BuildStatusBadge status={build.status} />
        {build.status === "running" ? (
          <Button
            size="sm"
            variant="destructive"
            fullWidth={false}
            disabled={cancelling}
            onPress={() => {
              setCancelling(true);
              cancelBuild({ buildId: build._id })
                .catch(() => toast.error("Couldn't cancel build", { id: "snapshot-build-cancel" }))
                .then(() => setCancelling(false));
            }}
          >
            Cancel
          </Button>
        ) : null}
      </Pressable>
      {expanded ? (
        <View className="gap-2 px-4 pb-3">
          {build.error ? (
            <Text className="font-instrument-sans rounded-lg px-3 py-2 text-xs" style={{ color: theme.destructive, backgroundColor: theme.muted }}>
              {build.error}
            </Text>
          ) : null}
          {seededApps.map((entry) => (
            <Text key={entry.repoId} className="font-instrument-sans text-xs" style={{ color: entry.status === "running" ? theme.primary : isSeededEntry(entry) ? theme.success : theme.mutedForeground }}>
              {entry.status === "running"
                ? `${entry.app ?? entry.repoId} — seeding…`
                : isSeededEntry(entry)
                  ? `${entry.app ?? entry.repoId} · ${entry.seededSnapshotName ?? ""}`
                  : `${entry.app ?? entry.repoId} — fell back to base Image`}
            </Text>
          ))}
          {build.logs ? (
            <Text selectable className="font-mono rounded-lg p-2 text-xs" style={{ color: theme.mutedForeground, backgroundColor: theme.muted, lineHeight: 16 }}>
              {build.logs}
            </Text>
          ) : (
            <Text className="font-instrument-sans text-xs" style={{ color: theme.mutedForeground }}>
              No logs available.
            </Text>
          )}
        </View>
      ) : null}
    </View>
  );
}
