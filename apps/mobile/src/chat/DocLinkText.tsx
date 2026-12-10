import { api, type Id } from "@eva/backend";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { PROJECT_DOCUMENT_PARAM, PROJECT_DOCUMENTS_TAB } from "@eva/shared/projectView";
import { parseEvaDocLink } from "@eva/shared";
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

/** The `renderLink` of chat markdown: an Eva doc link in a project chat opens that doc in the project's Documents tab. */
export function renderChatLink(href: string, text: string) {
  const link = parseEvaDocLink(href, new URL(WEB_URL).origin);
  return link === null ? undefined : <DocLinkText href={href} text={text} numId={link.numId} />;
}

function DocLinkText({ href, text, numId }: { href: string; text: string; numId: number }) {
  const theme = EVA_THEME[useScheme()];
  const router = useRouter();
  const project = use(ProjectChatContext);
  const docs = useQuery(api.docs.listForSource, project ? { source: { kind: "project", projectId: project.projectId } } : "skip");
  const doc = docs?.find((candidate) => candidate.numId === numId);
  const open = () => {
    if (project && doc) {
      router.navigate({
        pathname: "/project/[projectId]",
        params: { projectId: project.projectId, repo: project.repoId, tab: PROJECT_DOCUMENTS_TAB, [PROJECT_DOCUMENT_PARAM]: doc._id },
      });
      return;
    }
    void WebBrowser.openBrowserAsync(href.startsWith("/") ? `${WEB_URL}${href}` : href);
  };
  return (
    <Text onPress={open} accessibilityRole="link" style={{ color: theme.primary, textDecorationLine: "underline" }}>
      {text}
    </Text>
  );
}
