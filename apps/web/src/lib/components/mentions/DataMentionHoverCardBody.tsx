import type { ReactNode } from "react";
import type { FunctionReturnType } from "convex/server";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { api } from "@eva/backend";
import type { Id } from "@eva/backend";
import { prShortLabel, projectTaskLinkStatus } from "@eva/shared/projectView";
import { Spinner } from "@vvedantb/ui";
import { projectTaskDisplayStatusConfig } from "@/lib/components/projects/ProjectPhaseBadge";
import { useProjectTaskStatus } from "@/lib/components/projects/useProjectStatus";
import {
  MENTION_PREVIEW_SURFACE_CLASS,
  MentionContentPreview,
} from "./MentionContentPreview";
import { LINK_CARD_META_CHIP_CLASS, LinkPreviewCard } from "./LinkPreviewCard";
import { MentionKindIcon } from "./MentionRow";

interface DataMentionHoverCardBodyProps {
  entityId: string;
  repoId: Id<"githubRepos">;
}

const KIND_PILL_CLASS = "bg-surface-secondary/60 text-muted-foreground";

/**
 * Hover preview for Data `@` chips and Eva links in chat. Documents show
 * content; sessions, quick tasks and projects use the GitHub link card layout.
 * A project task's pill shows its live status, and any task with a PR links
 * to it.
 */
export function DataMentionHoverCardBody({
  entityId,
  repoId,
}: DataMentionHoverCardBodyProps) {
  const entity = useQuery(api.mentions.getEntity, { id: entityId, repoId });

  if (entity === undefined) {
    return (
      <MentionContentPreview title="Loading…">
        <Spinner className="size-4" />
      </MentionContentPreview>
    );
  }

  if (entity === null) {
    return (
      <MentionContentPreview title="Not found">
        <p>This reference may have been deleted.</p>
      </MentionContentPreview>
    );
  }

  if (entity.kind === "document") {
    const preview =
      entity.content?.trim() || entity.description?.trim() || "No content yet.";
    return (
      <MentionContentPreview title={entity.label}>
        <pre className="whitespace-pre-wrap wrap-break-word font-mono text-2xs leading-relaxed text-foreground">
          {preview}
        </pre>
      </MentionContentPreview>
    );
  }

  const kindPill: Pill = {
    label: entity.badge,
    className: KIND_PILL_CLASS,
    icon: <MentionKindIcon kind={entity.kind} size={12} />,
  };
  if (entity.projectId !== undefined) {
    return (
      <ProjectTaskLinkCard
        entity={entity}
        projectId={entity.projectId}
        repoId={repoId}
        kindPill={kindPill}
      />
    );
  }
  return <EntityLinkCard entity={entity} pill={kindPill} />;
}

type LinkEntity = NonNullable<FunctionReturnType<typeof api.mentions.getEntity>>;
type Pill = { label: string; className: string; icon: ReactNode };

function EntityLinkCard({ entity, pill }: { entity: LinkEntity; pill: Pill }) {
  return (
    <div className={`${MENTION_PREVIEW_SURFACE_CLASS} w-80`}>
      <LinkPreviewCard
        pill={pill}
        reference={entity.numId !== undefined ? `#${entity.numId}` : null}
        updatedAt={entity.updatedAt ?? null}
        title={entity.label}
        description={entity.description}
        author={
          entity.authorName !== undefined
            ? { name: entity.authorName, avatarUrl: null }
            : null
        }
      >
        {entity.prUrl !== undefined ? (
          <a
            href={entity.prUrl}
            target="_blank"
            rel="noreferrer"
            className={`${LINK_CARD_META_CHIP_CLASS} tabular-nums transition-colors hover:text-foreground`}
          >
            PR {prShortLabel(entity.prUrl)}
          </a>
        ) : undefined}
      </LinkPreviewCard>
    </div>
  );
}

function ProjectTaskLinkCard({
  entity,
  projectId,
  repoId,
  kindPill,
}: {
  entity: LinkEntity;
  projectId: Id<"projects">;
  repoId: Id<"githubRepos">;
  kindPill: Pill;
}) {
  const { tasks, failedTaskIds } = useProjectTaskStatus(projectId, repoId);
  const status = projectTaskLinkStatus(tasks ?? [], entity.id, failedTaskIds);
  if (status === null) return <EntityLinkCard entity={entity} pill={kindPill} />;
  const config = projectTaskDisplayStatusConfig[status.view.displayStatus];
  const StatusIcon = config.icon;
  return (
    <EntityLinkCard
      entity={entity}
      pill={{
        label: status.stageLabel,
        className: `${config.bg} ${config.text}`,
        icon: <StatusIcon size={12} aria-hidden />,
      }}
    />
  );
}
