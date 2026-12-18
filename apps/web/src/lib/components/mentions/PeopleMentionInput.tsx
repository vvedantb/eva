import type { ReactNode, Ref } from "react";
import type { Id } from "@eva/backend";
import { mergeMentionItems, type MentionItem } from "@eva/shared";
import { UserProfileHoverCardBody } from "@eva/shared/user-initials";
import { cn, fieldFocusClass } from "@vvedantb/ui";
import { MentionEditor, type MentionEditorHandle } from "./MentionEditor";
import { usePeopleMentionItems } from "@/lib/hooks/usePeopleMentionItems";

/** Props every reply mention input takes (see `ReplyComposer`). */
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
}

/** `#` data mentions on top of the people, where the app can open them. */
export interface DataMentions {
  items: MentionItem[];
  otherReposFrom: Id<"githubRepos"> | undefined;
  onChipClick: (id: string) => void;
  renderHoverCard: (id: string) => ReactNode;
}

/**
 * A comment field with `@` people mentions for the repo, plus any
 * `extraPeopleItems` (such as `@Eva`). It needs no router, so it also runs in
 * the preview comments embed; `CommentMentionInput` adds `#` data mentions.
 */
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
  data,
}: MentionInputProps & { data?: DataMentions }) {
  const peopleItems = usePeopleMentionItems(repoId);
  const merged = mergeMentionItems(peopleItems, data?.items ?? []);
  const extraIds = new Set(extraPeopleItems.map((item) => item.id));
  const items = [...extraPeopleItems, ...merged.items];
  const peopleIds = new Set([...merged.peopleIds, ...extraIds]);

  return (
    <MentionEditor
      ref={ref}
      value={value}
      onValueChange={onValueChange}
      onEnterSubmit={onEnterSubmit}
      items={items}
      otherReposFrom={data?.otherReposFrom}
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
      className={cn(
        "min-h-9 max-h-40 overflow-y-auto rounded-field border border-border bg-field-background px-3 py-2 pr-12 transition-[border-color,box-shadow]",
        fieldFocusClass,
        className,
      )}
    />
  );
}
