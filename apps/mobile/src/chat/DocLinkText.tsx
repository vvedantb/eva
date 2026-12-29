import { api, type Id } from "@eva/backend";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { PROJECT_DOCUMENT_PARAM, PROJECT_DOCUMENTS_TAB, projectLinkedTaskNumId } from "@eva/shared/projectView";
import { parseEvaDocLink, parseEvaEntityLink, parseEvaTaskLink, type EvaEntityLink } from "@eva/shared";
import { repoForHref } from "@eva/shared/appHref";
import { withAlpha } from "@vvedantb/native-ui/theme";
import { useQuery } from "convex/react";
import * as WebBrowser from "expo-web-browser";
import { useRouter } from "expo-router";
import { createContext, use, type ReactNode } from "react";
import { Text } from "react-native";
import { WEB_URL } from "@/config";
import { openAppLink } from "@/push/openLink";
import { useScheme } from "@/ui/theme";
import { chatHref, projectHref, switchScreenTab } from "@/ui/screenTabs";

type ProjectChat = { projectId: Id<"projects">; repoId: Id<"githubRepos"> };

const ProjectChatContext = createContext<ProjectChat | null>(null);

export function ProjectChatProvider({ value, children }: { value: ProjectChat | null; children: ReactNode }) {
  return <ProjectChatContext value={value}>{children}</ProjectChatContext>;
}

const GITHUB_HREF = /^https:\/\/(?:gist\.)?github\.com(?:[/?#]|$)/;

export function renderChatLink(href: string, text: string) {
  if (GITHUB_HREF.test(href)) return <LinkText text={text} onPress={() => openOnWeb(href)} />;
  const origin = new URL(WEB_URL).origin;
  const docLink = parseEvaDocLink(href, origin);
  if (docLink !== null) return <DocLinkText href={href} text={text} link={docLink} />;
  const taskLink = parseEvaTaskLink(href, origin);
  if (taskLink !== null) return <TaskLinkText href={href} text={text} link={taskLink} />;
  if (parseEvaEntityLink(href, origin) !== null) return <EvaLinkText href={href} text={text} />;
  return undefined;
}

function useOpenEvaLink(href: string) {
  const repos = useQuery(api.githubRepos.listWithComputers, {});
  return () => {
    const path = href.startsWith("/") ? href : new URL(href).pathname;
    openAppLink({ href: path, repoId: repos ? repoForHref(repos, path)?._id : undefined });
  };
}

function EvaLinkText({ href, text }: { href: string; text: string }) {
  const open = useOpenEvaLink(href);
  return <LinkText text={text} onPress={open} />;
}

function openOnWeb(href: string) {
  void WebBrowser.openBrowserAsync(href.startsWith("/") ? `${WEB_URL}${href}` : href);
}

function TaskLinkText({ href, text, link }: { href: string; text: string; link: EvaEntityLink }) {
  const router = useRouter();
  const project = use(ProjectChatContext);
  const target = useQuery(api.mentions.getEntityByPath, project ? link : "skip");
  const tasks = useQuery(api.sessions.listByProject, project ? { projectId: project.projectId } : "skip");
  const archivedTasks = useQuery(api.sessions.listByProject, project ? { projectId: project.projectId, archived: true } : "skip");
  const sessionId = target?.entityId;
  const opensTask =
    sessionId !== undefined && projectLinkedTaskNumId([...(tasks ?? []), ...(archivedTasks ?? [])], sessionId) !== undefined;
  const openInApp = useOpenEvaLink(href);
  const open = () => {
    if (opensTask) {
      router.push(chatHref(sessionId));
      return;
    }
    openInApp();
  };
  return <LinkText text={text} onPress={open} />;
}

function LinkText({ text, onPress }: { text: string; onPress: () => void }) {
  const theme = EVA_THEME[useScheme()];
  return (
    <Text
      onPress={onPress}
      accessibilityRole="link"
      className="font-instrument-sans-medium"
      style={{
        color: theme.primary,
        fontWeight: "500",
        textDecorationLine: "underline",
        textDecorationColor: withAlpha(theme.primary, 0.3),
      }}
    >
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
  const openInApp = useOpenEvaLink(href);
  const open = () => {
    if (project && doc) {
      switchScreenTab(
        router,
        projectHref({ projectId: project.projectId, repo: project.repoId, tab: PROJECT_DOCUMENTS_TAB, [PROJECT_DOCUMENT_PARAM]: doc._id }),
        "projectId",
      );
      return;
    }
    if (target) {
      router.push({ pathname: "/doc/[docId]", params: { docId: target.entityId, repo: target.repoId } });
      return;
    }
    openInApp();
  };
  return <LinkText text={text} onPress={open} />;
}
