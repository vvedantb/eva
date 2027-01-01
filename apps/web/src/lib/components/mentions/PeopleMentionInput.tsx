import type { ReactNode, Ref } from "react";
import type { Id } from "@eva/backend";
import type { MentionItem } from "@eva/shared";
import type { SecretTarget } from "@eva/shared/pastedSecrets";
import { UserProfileHoverCardBody } from "@eva/shared/user-initials";
import { cn, fieldFocusClass } from "@vvedantb/ui";
import { MentionEditor, type MentionEditorHandle, type PasteGuard } from "./MentionEditor";
import { usePeopleMentionItems } from "@/lib/hooks/usePeopleMentionItems";

export interface MentionInputProps {
  ref?: Ref<MentionEditorHandle>;
  repoId: Id<"githubRepos"> | undefined;
  value: string;
  onValueChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  onEnterSubmit?: () => void;
  initialTokenMap?: Map<string, string>;
  disabled?: boolean;
  extraPeopleItems?: MentionItem[];
  secretTarget?: SecretTarget;
}

export interface DataMentions {
  homeRepoOnly?: boolean;
  onChipClick: (id: string) => void;
  renderHoverCard: (id: string) => ReactNode;
}

export function PeopleMentionInput({
  ref,
  repoId,
  value,
  onValueChange,
  placeholder,
  className,
  onEnterSubmit,
  initialTokenMap,
  disabled,
  extraPeopleItems = [],
  pasteGuard,
  data,
}: Omit<MentionInputProps, "secretTarget"> & { data?: DataMentions; pasteGuard?: PasteGuard }) {
  const peopleItems = usePeopleMentionItems(repoId);
  const extraIds = new Set(extraPeopleItems.map((item) => item.id));
  const items = [...extraPeopleItems, ...peopleItems];
  const peopleIds = new Set(items.map((item) => item.id));

  return (
    <MentionEditor
      ref={ref}
      value={value}
      onValueChange={onValueChange}
      onEnterSubmit={onEnterSubmit}
      items={items}
      dataRepoId={data ? repoId : undefined}
      homeRepoOnly={data?.homeRepoOnly}
      onMentionChipClick={(id) => {
        if (!peopleIds.has(id)) data?.onChipClick(id);
      }}
      renderMentionChipHoverCard={(id) =>
        extraIds.has(id) ? null : peopleIds.has(id) ? (
          <UserProfileHoverCardBody userId={id} />
        ) : (
          (data?.renderHoverCard(id) ?? null)
        )
      }
      placeholder={placeholder}
      ariaLabel={placeholder ?? "Comment input"}
      initialTokenMap={initialTokenMap}
      disabled={disabled}
      pasteGuard={pasteGuard}
      className={cn(
        "min-h-9 max-h-40 overflow-y-auto rounded-field border border-border bg-field-background px-3 py-2 pr-12 transition-[border-color,box-shadow]",
        fieldFocusClass,
        className,
      )}
    />
  );
}
