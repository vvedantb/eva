import { useSimpleViewPart } from "@eva/shared/experimentalFlags";
import { createFileRoute, Navigate, redirect } from "@tanstack/react-router";
import { TeamDetailClient } from "../TeamDetailClient";
import { isTeamDetailTab } from "@/lib/search-params";
import {
  isSimpleViewHiddenTeamTab,
} from "@/lib/hooks/simpleViewHidden";

export const Route = createFileRoute("/_global/teams/$teamId/$teamTab")({
  beforeLoad: ({ params }) => {
    if (params.teamTab === "env") {
      throw redirect({
        to: "/teams/$teamId/$teamTab",
        params: {
          teamId: params.teamId,
          teamTab: "secrets",
        },
        replace: true,
      });
    }
    if (params.teamTab === "repos") {
      throw redirect({
        to: "/teams/$teamId/$teamTab",
        params: {
          teamId: params.teamId,
          teamTab: "codebases",
        },
        replace: true,
      });
    }
    if (!isTeamDetailTab(params.teamTab)) {
      throw redirect({
        to: "/teams/$teamId/$teamTab",
        params: {
          teamId: params.teamId,
          teamTab: "activity",
        },
      });
    }
  },
  component: TeamDetailTabRoute,
});

function TeamDetailTabRoute() {
  const { teamId, teamTab } = Route.useParams();
  const simpleNavigation = useSimpleViewPart("navigation");
  if (!isTeamDetailTab(teamTab)) {
    return null;
  }
  if (simpleNavigation && isSimpleViewHiddenTeamTab(teamTab)) {
    return (
      <Navigate
        to="/teams/$teamId/$teamTab"
        params={{ teamId, teamTab: "activity" }}
        replace
      />
    );
  }
  return <TeamDetailClient teamId={teamId} tab={teamTab} />;
}
