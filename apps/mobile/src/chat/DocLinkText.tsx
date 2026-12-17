import { api, type Id } from "@eva/backend";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { PROJECT_DOCUMENT_PARAM, PROJECT_DOCUMENTS_TAB, projectLinkedTaskNumId } from "@eva/shared/projectView";
import { parseEvaDocLink, parseEvaTaskLink, type EvaEntityLink } from "@eva/shared";
import { useQuery } from "convex/react";
import * as WebBrowser from "expo-web-browser";
import { useRouter } from "expo-router";
import { createContext, use, type ReactNode } from "react";
import { Text } from "react-native";
import { WEB_URL } from "@/config";
import { useScheme } from "@/ui/theme";

type ProjectChat = { projectId: Id<"projects">; repoId: Id<"githubRepos"> };

const ProjectChatContext = createContext<ProjectChat | null>(null);

export function ProjectChatProvider({ value, children }: { value: ProjectChat | null; children: ReactNode }) {
  return <ProjectChatContext value={value}>{children}</ProjectChatContext>;
}

/**
 * The `renderLink` of chat markdown. An Eva doc link opens that doc in the project's Documents tab in a
 * project chat, and in the in-app doc view for any other doc the viewer can read. A link to one of the
 * project's tasks opens that task's chat, as its Tasks list row does.
 */
export function renderChatLink(href: string, text: string) {
  const origin = new URL(WEB_URL).origin;
  const docLink = parseEvaDocLink(href, origin);
  if (docLink !== null) return <DocLinkText href={href} text={text} link={docLink} />;
  const taskLink = parseEvaTaskLink(href, origin);
  if (taskLink !== null) return <TaskLinkText href={href} text={text} link={taskLink} />;
  return undefined;
}

function openOnWeb(href: string) {
  void WebBrowser.openBrowserAsync(href.startsWith("/") ? `${WEB_URL}${href}` : href);
}

function TaskLinkText({ href, text, link }: { href: string; text: string; link: EvaEntityLink }) {
  const router = useRouter();
  const project = use(ProjectChatContext);
  const target = useQuery(api.mentions.getEntityByPath, project ? link : "skip");
  const tasks = useQuery(api.agentTasks.listByProject, project ? { projectId: project.projectId } : "skip");
  const archivedTasks = useQuery(api.agentTasks.listByProject, project ? { projectId: project.projectId, archived: true } : "skip");
  const taskId = target?.entityId;
  const opensTask =
    taskId !== undefined && projectLinkedTaskNumId([...(tasks ?? []), ...(archivedTasks ?? [])], taskId) !== undefined;
  const open = () => {
    if (opensTask) {
      router.push({ pathname: "/chat/[target]", params: { target: taskId } });
      return;
    }
    openOnWeb(href);
  };
  return <LinkText text={text} onPress={open} />;
}

function LinkText({ text, onPress }: { text: string; onPress: () => void }) {
  const theme = EVA_THEME[useScheme()];
  return (
    <Text onPress={onPress} accessibilityRole="link" style={{ color: theme.primary, textDecorationLine: "underline" }}>
      {text}
    </Text>
  );
}

function DocLinkText({ href, text, link }: { href: string; text: string; link: EvaEntityLink }) {
  const router = useRouter();
  const project = use(ProjectChatContext);
  const docs = useQuery(api.docs.listForSource, project ? { source: { kind: "project", projectId: project.projectId } } : "skip");
  const target = useQuery(api.mentions.getEntityByPath, link);
  const doc = target ? docs?.find((candidate) => candidate._id === target.entityId) : undefined;
  const open = () => {
    if (project && doc) {
      router.navigate({
        pathname: "/project/[projectId]",
        params: { projectId: project.projectId, repo: project.repoId, tab: PROJECT_DOCUMENTS_TAB, [PROJECT_DOCUMENT_PARAM]: doc._id },
      });
      return;
    }
    if (target) {
      router.push({ pathname: "/doc/[docId]", params: { docId: target.entityId, repo: target.repoId } });
      return;
    }
    openOnWeb(href);
  };
  return <LinkText text={text} onPress={open} />;
}
