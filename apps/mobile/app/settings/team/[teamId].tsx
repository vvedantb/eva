import { useSimpleViewPart } from "@eva/shared/experimentalFlags";
import { api, type Id } from "@eva/backend";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { IconCrown, IconPhoto, IconTrash, IconUser, IconUserMinus, IconUsers } from "@tabler/icons-react-native";
import { RouterStackPageHeader } from "@vvedantb/native-ui/expo-router";
import { ScreenContainer, SettingsEmptyState, SettingsSection } from "@vvedantb/native-ui/layout";
import { Button, CenteredSpinner, ConfirmDialog, MenuSheet, SheetRow } from "@vvedantb/native-ui/primitives";
import { toast } from "@vvedantb/native-ui/toast";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { Image, Pressable, Text, View } from "react-native";
import { ConnectionRows } from "@/settings/ConnectionRows";
import { pickAndUploadImage } from "@/settings/imageUpload";
import { TextEntrySheet } from "@/settings/TextEntrySheet";
import { RepoLogo } from "@/ui/RepoLogo";
import { repoName } from "@/ui/RepoPicker";
import { SegmentedTabs } from "@/ui/SegmentedTabs";
import { SwitchRow } from "@/ui/SwitchRow";
import { useScheme } from "@/ui/theme";

type Team = NonNullable<FunctionReturnType<typeof api.teams.get>>;
type Member = FunctionReturnType<typeof api.teamMembers.list>[number];
type TeamConnectorUse = NonNullable<FunctionReturnType<typeof api.connectedAccounts.listTeamConnections>>["apps"][number];
type Tab = "members" | "codebases" | "connections";

const NO_SUCH_USER = "No Eva account uses that email yet. Ask them to sign in to Eva first.";

/**
 * A team, as the web team page at phone width: its logo and sidebar
 * background, then Members (owners add by email, change roles and remove)
 * and Codebases (owners add or remove repositories; hidden in simple view),
 * and Connections (the team's sign-ins; owners connect and disconnect; hidden
 * in simple view), and Delete team for owners, each destructive step with
 * the web's confirm.
 * The web's Activity and Artifacts tabs are not here; its Env Variables are
 * the phone Env Variables page's Team scope.
 */
export default function TeamScreen() {
  const { teamId } = useLocalSearchParams<{ teamId: string }>();
  const team = useQuery(api.teams.get, { id: teamId });
  return (
    <View className="flex-1">
      <RouterStackPageHeader title={team ? team.displayName : "Team"} fallbackHref="/settings/teams" />
      {team === undefined ? (
        <CenteredSpinner label="Loading team" />
      ) : team === null ? (
        <SettingsEmptyState icon={IconUsers} title="Team not found" />
      ) : (
        <TeamDetail team={team} />
      )}
    </View>
  );
}

function TeamDetail({ team }: { team: Team }) {
  const simpleNavigation = useSimpleViewPart("navigation");
  const [tab, setTab] = useState<Tab>("members");
  const isOwner = team.userRole === "owner";
  const tabs: ReadonlyArray<{ value: Tab; label: string }> = simpleNavigation
    ? [{ value: "members", label: "Members" }]
    : [
        { value: "members", label: "Members" },
        { value: "codebases", label: "Codebases" },
        { value: "connections", label: "Connections" },
      ];
  return (
    <ScreenContainer>
      <View className="gap-6">
        <TeamMedia team={team} />
        {tabs.length > 1 ? <SegmentedTabs value={tab} options={tabs} onChange={setTab} /> : null}
        {simpleNavigation || tab === "members" ? (
          <TeamMembers team={team} isOwner={isOwner} />
        ) : tab === "codebases" ? (
          <TeamCodebases team={team} isOwner={isOwner} />
        ) : (
          <TeamConnections team={team} />
        )}
        {isOwner ? <DeleteTeam team={team} /> : null}
      </View>
    </ScreenContainer>
  );
}

function TeamConnections({ team }: { team: Team }) {
  const connections = useQuery(api.connectedAccounts.listTeamConnections, { teamId: team._id });
  const setTeamConnector = useMutation(api.connectedAccounts.setTeamConnector);
  const canManage = connections?.canManage ?? false;
  const change = (use: TeamConnectorUse, next: { enabled?: boolean; allowWrites?: boolean }) => {
    setTeamConnector({ teamId: team._id, provider: use.provider, ...next }).catch(() =>
      toast.error(`Couldn't update ${use.label}`, { id: `team-connector-${use.provider}` }),
    );
  };
  return (
    <>
      <SettingsSection title="Connections" bodyVariant="list">
        <ConnectionRows
          statuses={connections?.statuses}
          returnPath={`/teams/${team._id}/connections`}
          teamId={team._id}
          canManage={canManage}
        />
      </SettingsSection>
      {connections ? (
        <SettingsSection title="Used in apps" bodyVariant="list">
          {connections.apps.map((use) => (
            <View key={use.provider}>
              <SwitchRow
                title={use.enabled && use.readOnly ? `${use.label} (read-only)` : use.label}
                checked={use.enabled}
                disabled={!canManage}
                onCheckedChange={(enabled) => change(use, { enabled })}
              />
              {use.enabled && use.writes === "optIn" ? (
                <SwitchRow
                  title="Allow writes"
                  checked={!use.readOnly}
                  disabled={!canManage}
                  onCheckedChange={(allowWrites) => change(use, { allowWrites })}
                />
              ) : null}
            </View>
          ))}
        </SettingsSection>
      ) : null}
    </>
  );
}

function TeamMedia({ team }: { team: Team }) {
  const theme = EVA_THEME[useScheme()];
  const generateLogoUploadUrl = useMutation(api.teams.generateLogoUploadUrl);
  const setLogo = useMutation(api.teams.setLogo);
  const generateBackgroundUploadUrl = useMutation(api.teams.generateBackgroundUploadUrl);
  const setBackground = useMutation(api.teams.setBackground);
  const [uploading, setUploading] = useState<"logo" | "background" | null>(null);
  const upload = (kind: "logo" | "background") => {
    setUploading(kind);
    const url = () => (kind === "logo" ? generateLogoUploadUrl({ teamId: team._id }) : generateBackgroundUploadUrl({ teamId: team._id }));
    pickAndUploadImage(url)
      .then(async (storageId) => {
        if (!storageId) return;
        await (kind === "logo" ? setLogo({ teamId: team._id, storageId }) : setBackground({ teamId: team._id, storageId }));
        toast.success(kind === "logo" ? "Logo updated" : "Background updated", { id: `team-${kind}` });
      })
      .catch(() => toast.error(kind === "logo" ? "Couldn't upload logo" : "Couldn't upload background", { id: `team-${kind}` }))
      .then(() => setUploading(null));
  };
  const clear = (kind: "logo" | "background") => {
    const cleared = kind === "logo" ? setLogo({ teamId: team._id, storageId: null }) : setBackground({ teamId: team._id, storageId: null });
    cleared.then(
      () => toast.success(kind === "logo" ? "Logo removed" : "Background removed", { id: `team-${kind}` }),
      () => toast.error(kind === "logo" ? "Couldn't remove logo" : "Couldn't remove background", { id: `team-${kind}` }),
    );
  };
  const placeholder = (
    <View className="size-10 items-center justify-center rounded-md" style={{ backgroundColor: theme.muted }}>
      <IconPhoto size={14} color={theme.mutedForeground} />
    </View>
  );
  return (
    <SettingsSection title="Team">
      <View className="gap-5">
        <View className="flex-row items-center gap-3">
          <RepoLogo logoUrl={team.logoUrl ?? undefined} size={40} fallback={placeholder} />
          <View className="min-w-0 flex-1 flex-row flex-wrap gap-2">
            <Button size="sm" variant="outline" fullWidth={false} disabled={uploading !== null} onPress={() => upload("logo")}>
              {team.logoUrl ? "Change logo" : "Set logo"}
            </Button>
            {team.logoUrl ? (
              <Button size="sm" variant="ghost" fullWidth={false} disabled={uploading !== null} onPress={() => clear("logo")}>
                Remove logo
              </Button>
            ) : null}
          </View>
        </View>
        <View className="flex-row items-center gap-3">
          {team.backgroundUrl ? <Image source={{ uri: team.backgroundUrl }} className="size-10 rounded-md" accessibilityIgnoresInvertColors /> : placeholder}
          <View className="min-w-0 flex-1">
            <Text className="font-instrument-sans-medium text-sm" style={{ color: theme.foreground, fontWeight: "500" }}>
              Sidebar background
            </Text>
            <Text className="font-instrument-sans text-xs" style={{ color: theme.mutedForeground }}>
              Shown behind the team name in the sidebar.
            </Text>
          </View>
        </View>
        <View className="flex-row flex-wrap gap-2">
          <Button size="sm" variant="outline" fullWidth={false} disabled={uploading !== null} onPress={() => upload("background")}>
            {uploading === "background" ? "Uploading..." : team.backgroundUrl ? "Change" : "Upload"}
          </Button>
          {team.backgroundUrl ? (
            <Button size="sm" variant="ghost" fullWidth={false} disabled={uploading !== null} onPress={() => clear("background")}>
              Remove background
            </Button>
          ) : null}
        </View>
      </View>
    </SettingsSection>
  );
}

function memberLabel(member: Member): string {
  return member.user?.fullName || member.user?.email || "this member";
}

function TeamMembers({ team, isOwner }: { team: Team; isOwner: boolean }) {
  const theme = EVA_THEME[useScheme()];
  const members = useQuery(api.teamMembers.list, { teamId: team._id });
  const me = useQuery(api.auth.me, {});
  const addMember = useMutation(api.teamMembers.add);
  const removeMember = useMutation(api.teamMembers.remove);
  const updateRole = useMutation(api.teamMembers.updateRole);
  const [adding, setAdding] = useState(false);
  const [menuFor, setMenuFor] = useState<Member | null>(null);
  const [removing, setRemoving] = useState<Member | null>(null);
  const add = (userEmail: string) =>
    addMember({ teamId: team._id, userEmail }).then(
      () => null,
      (error: Error) => (error.message.includes("User not found") ? NO_SUCH_USER : "Couldn't add that member."),
    );
  const setRole = (member: Member, role: "owner" | "member") => {
    setMenuFor(null);
    if (role === member.role) return;
    updateRole({ teamId: team._id, userId: member.userId, role }).catch(() => toast.error("Couldn't update member role", { id: "team-member-role" }));
  };
  if (members === undefined) return <CenteredSpinner label="Loading members" />;
  return (
    <View className="gap-4">
      {isOwner ? (
        <Button fullWidth={false} onPress={() => setAdding(true)}>
          Add Member
        </Button>
      ) : null}
      <SettingsSection title="Members" bodyVariant="list">
        {members.length === 0 ? (
          <SettingsEmptyState icon={IconUsers} title="No members yet" description="Invite teammates by email to collaborate." />
        ) : (
          members.map((member) => {
            const manageable = isOwner && member.userId !== me;
            return (
              <Pressable
                key={member._id}
                accessibilityRole={manageable ? "button" : undefined}
                disabled={!manageable}
                onPress={() => setMenuFor(member)}
                className="min-h-14 flex-row items-center gap-3 px-4 py-2 active:opacity-70"
              >
                <View className="min-w-0 flex-1">
                  <Text numberOfLines={1} className="font-instrument-sans-medium text-sm" style={{ color: theme.foreground, fontWeight: "500" }}>
                    {member.user?.fullName || member.user?.email || "Unknown"}
                  </Text>
                  {member.user?.fullName && member.user.email ? (
                    <Text numberOfLines={1} className="font-instrument-sans text-xs" style={{ color: theme.mutedForeground }}>
                      {member.user.email}
                    </Text>
                  ) : null}
                </View>
                <Text className="font-instrument-sans text-xs" style={{ color: theme.mutedForeground }}>
                  {member.role}
                </Text>
              </Pressable>
            );
          })
        )}
      </SettingsSection>
      <TextEntrySheet
        open={adding}
        onOpenChange={setAdding}
        title="Add Team Member"
        placeholder="Email address"
        submitLabel="Add"
        busyLabel="Adding..."
        emptyError="Email is required"
        keyboardType="email-address"
        onSubmit={add}
      />
      <MenuSheet open={menuFor !== null} onOpenChange={(open) => !open && setMenuFor(null)} title={menuFor ? memberLabel(menuFor) : ""}>
        {menuFor ? (
          <>
            <SheetRow icon={IconCrown} title="owner" active={menuFor.role === "owner"} onPress={() => setRole(menuFor, "owner")} />
            <SheetRow icon={IconUser} title="member" active={menuFor.role === "member"} onPress={() => setRole(menuFor, "member")} />
            <SheetRow
              icon={IconUserMinus}
              title="Remove member"
              danger
              onPress={() => {
                setRemoving(menuFor);
                setMenuFor(null);
              }}
            />
          </>
        ) : null}
      </MenuSheet>
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => !open && setRemoving(null)}
        title={removing ? `Remove ${memberLabel(removing)} from ${team.displayName}?` : ""}
        description="They lose access to the team's repos, shared accounts and env vars immediately."
        confirmLabel="Remove"
        variant="destructive"
        onConfirm={() => {
          if (!removing) return;
          removeMember({ teamId: team._id, userId: removing.userId }).then(
            () => toast.success("Member removed", { id: "team-member-remove" }),
            () => toast.error("Couldn't remove member", { id: "team-member-remove" }),
          );
          setRemoving(null);
        }}
      />
    </View>
  );
}

function TeamCodebases({ team, isOwner }: { team: Team; isOwner: boolean }) {
  const theme = EVA_THEME[useScheme()];
  const repos = useQuery(api.githubRepos.listByTeam, { teamId: team._id });
  const allRepos = useQuery(api.githubRepos.list, { includeHidden: true });
  const assign = useMutation(api.githubRepos.assignToTeam);
  const removeFromTeam = useMutation(api.githubRepos.removeFromTeam);
  const [picking, setPicking] = useState(false);
  if (repos === undefined) return <CenteredSpinner label="Loading codebases" />;
  const assigned = new Set(repos.map((repo) => String(repo._id)));
  const candidates = (allRepos ?? []).filter((repo) => !assigned.has(String(repo._id)));
  const add = (repoId: Id<"githubRepos">) => {
    setPicking(false);
    assign({ teamId: team._id, repoId }).catch((error: Error) => toast.error(error.message || "Failed to add repository", { id: "team-repo-add" }));
  };
  const remove = (repoId: Id<"githubRepos">) => {
    removeFromTeam({ teamId: team._id, repoId }).catch(() => toast.error("Couldn't remove repository", { id: "team-repo-remove" }));
  };
  return (
    <View className="gap-4">
      {isOwner ? (
        <Button fullWidth={false} disabled={candidates.length === 0} onPress={() => setPicking(true)}>
          Add Repository
        </Button>
      ) : null}
      <SettingsSection title="Codebases" bodyVariant="list">
        {repos.length === 0 ? (
          <SettingsEmptyState icon={IconUsers} title="No codebases yet" description="Assign a repository to this team." />
        ) : (
          repos.map((repo) => (
            <View key={repo._id} className="min-h-14 flex-row items-center gap-3 px-4 py-2">
              <RepoLogo logoUrl={repo.logoUrl ?? undefined} size={20} />
              <Text numberOfLines={1} className="font-instrument-sans-medium min-w-0 flex-1 text-sm" style={{ color: theme.foreground, fontWeight: "500" }}>
                {repoName(repo)}
              </Text>
              {isOwner ? (
                <Button size="sm" variant="ghost" fullWidth={false} accessibilityLabel="Remove from team" onPress={() => remove(repo._id)}>
                  Remove from team
                </Button>
              ) : null}
            </View>
          ))
        )}
      </SettingsSection>
      <MenuSheet open={picking} onOpenChange={setPicking} title="Add Repository">
        {candidates.map((repo) => (
          <SheetRow key={repo._id} title={repoName(repo)} onPress={() => add(repo._id)} />
        ))}
      </MenuSheet>
    </View>
  );
}

function DeleteTeam({ team }: { team: Team }) {
  const theme = EVA_THEME[useScheme()];
  const router = useRouter();
  const deleteTeam = useMutation(api.teams.remove);
  const [confirming, setConfirming] = useState(false);
  return (
    <>
      <Button variant="destructive" leftIcon={<IconTrash size={14} color={theme.destructiveForeground} />} onPress={() => setConfirming(true)}>
        Delete team
      </Button>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title="Delete Team"
        description={`Are you sure you want to delete ${team.name}? This will permanently delete the team, remove all members, and unassign all codebases. Environment variables will also be deleted. This action cannot be undone.`}
        confirmLabel="Delete Team"
        variant="destructive"
        onConfirm={() => {
          setConfirming(false);
          deleteTeam({ id: team._id }).then(
            () => {
              toast.success("Team deleted", { id: "team-delete" });
              router.back();
            },
            () => toast.error("Couldn't delete team", { id: "team-delete" }),
          );
        }}
      />
    </>
  );
}
