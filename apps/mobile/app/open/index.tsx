import { api, type Id } from "@eva/backend";
import { parseProjectTaskHref, repoBasePath, type ProjectTaskLink } from "@eva/shared";
import { parseAppHref } from "@eva/shared/appHref";
import { legacyTaskPageHref, needsLegacyTaskLookup, projectHasSession, resolveProjectTaskRoute } from "@eva/shared/workRoute";
import { IconExternalLink, IconLinkOff } from "@tabler/icons-react-native";
import { goBackOrReplace } from "@vvedantb/native-ui/expo-router";
import { StackPageHeader } from "@vvedantb/native-ui/layout";
import { Button, CenteredSpinner, EmptyState } from "@vvedantb/native-ui/primitives";
import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { View } from "react-native";
import { openExternalUrl } from "@/openExternalUrl";
import { WEB_URL } from "@/config";

type Repo = FunctionReturnType<typeof api.githubRepos.list>[number];

type WorkLink =
  | { kind: "loading" }
  | { kind: "notFound" }
  | { kind: "chat"; target: Id<"sessions"> }
  | { kind: "href"; href: string };

function useWorkLink(repo: Repo | undefined, projectTask: ProjectTaskLink | null, legacyNumber: number | undefined): WorkLink | null {
  const project = useQuery(api.projects.getByNumId, repo && projectTask ? { repoId: repo._id, numId: projectTask.projectNumId } : "skip");
  const projectArgs = projectTask && project ? { projectId: project._id } : null;
  const liveRows = useQuery(api.sessions.listByProject, projectArgs ?? "skip");
  const deletedRows = useQuery(api.sessions.listByProject, projectArgs ? { ...projectArgs, archived: true } : "skip");
  const rows = liveRows && deletedRows ? [...liveRows, ...deletedRows] : undefined;
  const inProject = projectTask === null ? undefined : project === null ? false : projectHasSession(rows, projectTask.taskNumId);
  const taskNumber = projectTask ? (needsLegacyTaskLookup(inProject) ? projectTask.taskNumId : undefined) : legacyNumber;
  const legacy = useQuery(api.sessions.legacyTaskPage, repo && taskNumber !== undefined ? { repoId: repo._id, taskNumber } : "skip");
  if (!repo) return null;
  if (projectTask) {
    const route = resolveProjectTaskRoute({ basePath: repoBasePath(repo), projectNumId: projectTask.projectNumId, numId: projectTask.taskNumId, inProject, legacy });
    if (route.kind !== "show") return route.kind === "redirect" ? { kind: "href", href: route.href } : route;
    const shown = rows?.find((row) => row.numId === projectTask.taskNumId);
    return shown ? { kind: "chat", target: shown._id } : { kind: "notFound" };
  }
  if (legacyNumber === undefined) return null;
  if (legacy === undefined) return { kind: "loading" };
  return legacy ? { kind: "href", href: legacyTaskPageHref(repoBasePath(repo), legacy) } : { kind: "notFound" };
}

export default function OpenLinkScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ href: string; repo?: string }>();
  const href = params.href ?? "";
  const projectTask = parseProjectTaskHref(href);
  const target = projectTask ? null : parseAppHref(href);
  const repos = useQuery(api.githubRepos.list, {});
  const repo = repos?.find((candidate) => candidate._id === params.repo);
  const args = (kind: string) => (repo && target?.kind === kind && "numId" in target ? { repoId: repo._id, numId: target.numId } : "skip");
  const work = useWorkLink(repo, projectTask, target?.kind === "task" ? target.numId : undefined);
  const project = useQuery(api.projects.getByNumId, args("project"));
  const session = useQuery(api.sessions.getByNumId, args("session"));
  const doc = useQuery(api.docs.getByNumId, args("doc"));

  if (work?.kind === "chat") return <Redirect href={{ pathname: "/chat/[target]", params: { target: work.target } }} />;
  if (repo && work?.kind === "href") return <Redirect href={{ pathname: "/open", params: { href: work.href, repo: repo._id } }} />;
  if (repo && project) return <Redirect href={{ pathname: "/project/[projectId]", params: { projectId: project._id, repo: repo._id } }} />;
  if (session) return <Redirect href={{ pathname: "/chat/[target]", params: { target: session._id } }} />;
  if (repo && doc) return <Redirect href={{ pathname: "/doc/[docId]", params: { docId: doc._id, repo: repo._id } }} />;

  const looked =
    work !== null ? (work.kind === "loading" ? undefined : null) : target?.kind === "project" ? project : target?.kind === "session" ? session : target?.kind === "doc" ? doc : null;
  const loading = repos === undefined || (repo !== undefined && looked === undefined);
  return (
    <View className="flex-1">
      <StackPageHeader title="Open" onBack={() => goBackOrReplace(router, "/")} />
      {loading ? (
        <CenteredSpinner label="Opening" />
      ) : (
        <View className="flex-1 justify-center gap-4 px-6">
          <EmptyState icon={IconLinkOff} title="Not found" description="It was deleted, or you no longer have access." />
          {href ? (
            <Button variant="outline" leftIcon={<IconExternalLink size={16} />} onPress={() => void openExternalUrl(`${WEB_URL}${href}`)}>
              Open on the web
            </Button>
          ) : null}
        </View>
      )}
    </View>
  );
}
