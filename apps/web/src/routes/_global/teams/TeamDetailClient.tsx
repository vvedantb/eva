import { useSimpleViewPart } from "@eva/shared/experimentalFlags";
import { useRef } from "react";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { useQuery as useLiveQuery } from "convex/react";
import { api } from "@eva/backend";
import {
  isTeamDetailTab,
  teamDetailTabs,
  type TeamDetailTab,
} from "@/lib/search-params";
import { PageWrapper } from "@/lib/components/PageWrapper";
import { EntityNotFound } from "@/lib/components/EntityNotFound";
import { RepoLogo } from "@/lib/components/RepoLogo";
import { useTeamLogoUpload } from "@/lib/hooks/useTeamLogoUpload";
import { useTeamBackgroundUpload } from "@/lib/hooks/useTeamBackgroundUpload";
import {
  Tabs,
  TabsList,
  TabsTrigger,
  TabsTransition,
  Button,
  CenteredSpinner,
} from "@vvedantb/ui";
import { IconUsers, IconPhoto, IconPhotoOff } from "@vvedantb/ui/icons";
import { TeamActivityTab } from "./_components/TeamActivityTab";
import { TeamMembersTab } from "./_components/TeamMembersTab";
import { TeamReposTab } from "./_components/TeamReposTab";
import { TeamEnvVarsTab } from "./_components/TeamEnvVarsTab";
import { TeamConnectionsTab } from "./_components/TeamConnectionsTab";
import { TeamArtifactsTab } from "./_components/TeamArtifactsTab";
import { useNavigate } from "@tanstack/react-router";

export function TeamDetailClient({
  teamId,
  tab,
}: {
  teamId: string;
  tab: TeamDetailTab;
}) {
  const navigate = useNavigate();
  const simpleNavigation = useSimpleViewPart("navigation");
  const team = useQuery(api.teams.get, { id: teamId });
  const members = useQuery(
    api.teamMembers.list,
    team && (tab === "members" || tab === "activity") ? { teamId: team._id } : "skip",
  );
  const activity = useLiveQuery(
    api.teamMembers.activity,
    team && tab === "activity" ? { teamId: team._id } : "skip",
  );
  const repos = useQuery(
    api.githubRepos.listByTeam,
    team && !simpleNavigation ? { teamId: team._id } : "skip",
  );
  const allRepos = useQuery(
    api.githubRepos.list,
    simpleNavigation ? "skip" : { includeHidden: true },
  );
  const teamEnvVars = useQuery(
    api.teamEnvVars.list,
    team && !simpleNavigation ? { teamId: team._id } : "skip",
  );
  const {
    uploadLogo,
    removeLogo,
    uploading: logoUploading,
  } = useTeamLogoUpload();
  const {
    uploadBackground,
    removeBackground,
    uploading: backgroundUploading,
  } = useTeamBackgroundUpload();
  const logoInputRef = useRef<HTMLInputElement>(null);
  const backgroundInputRef = useRef<HTMLInputElement>(null);

  if (team === undefined) {
    return (
      <PageWrapper title="Team">
        <CenteredSpinner label="Loading team" />
      </PageWrapper>
    );
  }

  if (team === null) {
    return (
      <PageWrapper title="Team">
        <EntityNotFound entityLabel="team" backTo="/teams" />
      </PageWrapper>
    );
  }

  const tabLoading =
    (tab === "activity" && activity === undefined) ||
    ((tab === "activity" || tab === "members") && members === undefined) ||
    (tab === "codebases" && (repos === undefined || allRepos === undefined));
  const isOwner = team.userRole === "owner";
  const displayName = team.displayName ?? team.name;

  const handleLogoSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) void uploadLogo(team._id, file);
  };

  const handleBackgroundSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) void uploadBackground(team._id, file);
  };

  return (
    <PageWrapper
      title={
        <span className="flex min-w-0 items-center gap-2.5">
          <RepoLogo
            logoUrl={team.logoUrl}
            size={28}
            fallback={
              <div className="flex size-7 items-center justify-center rounded-md border border-border bg-surface-secondary">
                <IconUsers size={14} className="text-muted-foreground" />
              </div>
            }
          />
          <span className="truncate">{displayName}</span>
        </span>
      }
      headerRight={
        <div className="flex items-center gap-1">
          <Button
            size="sm"
            variant="outline"
            disabled={logoUploading}
            onClick={() => logoInputRef.current?.click()}
            aria-label={team.logoUrl ? "Change logo" : "Set logo"}
          >
            <IconPhoto size={14} className="sm:mr-1.5" />
            <span className="hidden sm:inline">
              {team.logoUrl ? "Change logo" : "Set logo"}
            </span>
          </Button>
          {team.logoUrl ? (
            <Button
              size="icon-sm"
              variant="ghost"
              title="Remove logo"
              disabled={logoUploading}
              onClick={() => void removeLogo(team._id)}
              className="max-sm:size-10"
            >
              <IconPhotoOff size={14} />
            </Button>
          ) : null}
          <input
            ref={logoInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={handleLogoSelected}
          />
        </div>
      }
      tabs={
        <Tabs
          value={tab}
          onValueChange={(v) => {
            if (isTeamDetailTab(v)) {
              void navigate({
                to: `/teams/${teamId}/${v}`,
              });
            }
          }}
        >
          <TabsList>
            <TabsTrigger value="activity">Activity</TabsTrigger>
            <TabsTrigger value="members">Members</TabsTrigger>
            {simpleNavigation ? null : (
              <>
                <TabsTrigger value="codebases">Codebases</TabsTrigger>
                <TabsTrigger value="secrets">Secrets</TabsTrigger>
              </>
            )}
            <TabsTrigger value="connections">Connections</TabsTrigger>
            <TabsTrigger value="artifacts">Artifacts</TabsTrigger>
          </TabsList>
        </Tabs>
      }
    >
      <div className="mb-4 flex flex-col items-start gap-3 rounded-surface bg-card px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          <div className="relative size-10 shrink-0 overflow-hidden rounded-md border border-border bg-surface-secondary">
            {team.backgroundUrl ? (
              <img
                src={team.backgroundUrl}
                alt=""
                className="size-full object-cover"
              />
            ) : (
              <div className="flex size-full items-center justify-center">
                <IconPhoto size={14} className="text-muted-foreground" />
              </div>
            )}
          </div>
          <div className="min-w-0">
            <p className="text-sm font-medium text-foreground">
              Sidebar background
            </p>
            <p className="text-xs text-muted-foreground">
              Shown behind the team name in the sidebar.
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <Button
            size="sm"
            variant="outline"
            disabled={backgroundUploading}
            onClick={() => backgroundInputRef.current?.click()}
          >
            <IconPhoto size={14} className="mr-1.5" />
            {team.backgroundUrl ? "Change" : "Upload"}
          </Button>
          {team.backgroundUrl ? (
            <Button
              size="icon-sm"
              variant="ghost"
              title="Remove background"
              disabled={backgroundUploading}
              onClick={() => void removeBackground(team._id)}
              className="max-sm:size-10"
            >
              <IconPhotoOff size={14} />
            </Button>
          ) : null}
          <input
            ref={backgroundInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={handleBackgroundSelected}
          />
        </div>
      </div>

      <TabsTransition value={tab} order={teamDetailTabs}>
        {tabLoading ? <CenteredSpinner label="Loading team" /> : null}
        {members !== undefined && activity !== undefined && tab === "activity" ? (
          <TeamActivityTab members={members} activity={activity} />
        ) : null}
        {members !== undefined && tab === "members" ? (
          <TeamMembersTab
            teamId={team._id}
            teamName={displayName}
            members={members}
            isOwner={isOwner}
          />
        ) : null}
        {simpleNavigation ||
        repos === undefined ||
        allRepos === undefined ? null : tab === "codebases" ? (
          <TeamReposTab
            teamId={team._id}
            repos={repos}
            allRepos={allRepos}
            isOwner={isOwner}
          />
        ) : null}
        {simpleNavigation ? null : tab === "secrets" ? (
          <TeamEnvVarsTab teamId={team._id} teamEnvVars={teamEnvVars} />
        ) : null}
        {tab === "connections" ? (
          <TeamConnectionsTab teamId={team._id} />
        ) : null}
        {tab === "artifacts" ? <TeamArtifactsTab teamId={team._id} /> : null}
      </TabsTransition>
    </PageWrapper>
  );
}
