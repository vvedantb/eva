import { useState } from "react";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { useMutation } from "convex/react";
import { patchLoadedQuery } from "@vvedantb/server";
import { api } from "@eva/backend";
import type { Id } from "@eva/backend";
import { SettingsPage } from "@/lib/components/settings/SettingsPage";
import {
  Button,
  CenteredSpinner,
  useRequestConfirm,
  ListEnter,
  EmptyState,
} from "@vvedantb/ui";
import { IconPlus, IconUsers } from "@vvedantb/ui/icons";
import { TeamDeleteDialog } from "./_components/TeamDeleteDialog";
import { CreateTeamPopover } from "./_components/CreateTeamPopover";
import { TeamCard } from "./_components/TeamCard";
import { catchMutationError } from "@/lib/utils/mutationToast";

export function TeamsClient() {
  const teams = useQuery(api.teams.list);
  const deleteTeam = useMutation(api.teams.remove).withOptimisticUpdate(
    (localStore, args) => {
      patchLoadedQuery(localStore, api.teams.list, {}, (teams) =>
        teams.filter((team) => team._id !== args.id),
      );
    },
  );

  const [deleteTarget, setDeleteTarget] = useState<{
    id: Id<"teams">;
    name: string;
  } | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const { request: requestConfirm } = useRequestConfirm();

  const handleDelete = async (
    target: { id: Id<"teams">; name: string } | null = deleteTarget,
  ) => {
    if (!target) return;
    setIsDeleting(true);
    try {
      await catchMutationError(
        deleteTeam({ id: target.id }),
        "Couldn't delete team",
        "team-delete",
      );
      setDeleteTarget(null);
    } catch {
      setDeleteTarget(null);
    }
    setIsDeleting(false);
  };

  return (
    <SettingsPage
      title="Teams"
      stack={false}
      headerRight={
        <CreateTeamPopover align="end">
          <Button size="sm">
            <IconPlus size={16} />
            New Team
          </Button>
        </CreateTeamPopover>
      }
    >
      {teams === undefined ? (
        <CenteredSpinner label="Loading teams" />
      ) : teams.length === 0 ? (
        <EmptyState.Root>
          <EmptyState.Icon icon={IconUsers} size={24} />
          <EmptyState.Title>No teams yet</EmptyState.Title>
          <EmptyState.Description>
            Create a team to collaborate on codebases.
          </EmptyState.Description>
          <EmptyState.Actions>
            <CreateTeamPopover>
              <Button size="sm" className="mt-6">
                <IconPlus size={16} />
                Create Team
              </Button>
            </CreateTeamPopover>
          </EmptyState.Actions>
        </EmptyState.Root>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {teams.map((team, index) => (
            <ListEnter key={team._id} index={index}>
              <TeamCard
                team={team}
                onDelete={(target) =>
                  requestConfirm(
                    () => setDeleteTarget(target),
                    () => {
                      void handleDelete(target);
                    },
                  )
                }
              />
            </ListEnter>
          ))}
        </div>
      )}

      <TeamDeleteDialog
        team={deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => handleDelete()}
        isDeleting={isDeleting}
      />
    </SettingsPage>
  );
}
