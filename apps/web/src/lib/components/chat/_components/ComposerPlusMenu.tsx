import { useState, type RefObject } from "react";
import {
  PromptInputActionMenu,
  PromptInputActionMenuContent,
  PromptInputActionMenuTrigger,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  SearchInput,
  Spinner,
  usePromptInputAttachments,
} from "@vvedantb/ui";
import {
  IconFile,
  IconSparkles,
  IconDatabase,
} from "@tabler/icons-react";
import type { MentionTextareaHandle } from "@/lib/components/chat/MentionTextarea";
import {
  MentionRow,
  mergeMentionItems,
  type SlashItem,
} from "@/lib/components/mentions";
import { usePeopleMentionItems } from "@/lib/hooks/usePeopleMentionItems";
import type { Id } from "@eva/backend";
import {
  COMPOSER_PLUS_MENU_COPY,
  MENTION_TRIGGERS,
  dataMentionItems,
  mentionItemChipKind,
} from "@eva/shared";
import { useMentionData } from "@eva/shared/pointInTimeQuery";

function matchesQuery(
  query: string,
  label: string,
  description?: string,
): boolean {
  const q = query.trim().toLowerCase();
  if (q.length === 0) return true;
  if (label.toLowerCase().includes(q)) return true;
  if (description?.toLowerCase().includes(q)) return true;
  return false;
}

function SubmenuSearch({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
}) {
  return (
    <div className="sticky top-0 z-10 border-b border-border bg-popover p-1.5">
      <SearchInput
        value={value}
        onChange={onChange}
        onClear={() => onChange("")}
        placeholder={placeholder}
        className="max-w-none"
        inputClassName="h-8"
        autoFocus
        onKeyDown={(event) => event.stopPropagation()}
        onPointerDown={(event) => event.stopPropagation()}
      />
    </div>
  );
}

function openFilePicker(onFiles: (files: File[]) => void) {
  const input = document.createElement("input");
  input.type = "file";
  input.multiple = true;
  input.addEventListener("change", () => {
    if (input.files && input.files.length > 0) {
      onFiles([...input.files]);
    }
  });
  input.click();
}

interface ComposerInserts {
  repoId: Id<"githubRepos"> | undefined;
  skillItems: SlashItem[];
  mentionRef: RefObject<MentionTextareaHandle | null>;
}

interface ComposerPlusMenuProps {
  inserts?: ComposerInserts;
  onAttachFiles?: (files: File[]) => void;
  compact?: boolean;
  disabled?: boolean;
}

export function ComposerPlusMenu({
  inserts,
  onAttachFiles,
  compact = false,
  disabled = false,
}: ComposerPlusMenuProps) {
  const attachments = usePromptInputAttachments();
  return (
    <PromptInputActionMenu>
      <PromptInputActionMenuTrigger
        aria-label={COMPOSER_PLUS_MENU_COPY.trigger}
        disabled={disabled}
        className={
          compact
            ? "size-8 shrink-0 rounded-full bg-surface-secondary text-foreground hover:bg-surface-secondary/80 hover:text-foreground"
            : undefined
        }
      />
      <PromptInputActionMenuContent className="min-w-52">
        <DropdownMenuItem
          onSelect={(e) => {
            e.preventDefault();
            openFilePicker(
              onAttachFiles ?? ((files) => attachments.add(files)),
            );
          }}
        >
          <IconFile className="mr-2 size-4" />
          {COMPOSER_PLUS_MENU_COPY.attachFiles}
        </DropdownMenuItem>
        {inserts ? <InsertSubmenus {...inserts} /> : null}
      </PromptInputActionMenuContent>
    </PromptInputActionMenu>
  );
}

function InsertSubmenus({ repoId, skillItems, mentionRef }: ComposerInserts) {
  const people = usePeopleMentionItems(repoId);
  const data = useMentionData(repoId ? { repoId } : "skip");
  const loading = repoId !== undefined && data === undefined;
  const { items: dataItems } = mergeMentionItems(people, dataMentionItems(data ?? []));
  const [skillsQuery, setSkillsQuery] = useState("");
  const [dataQuery, setDataQuery] = useState("");

  const filteredSkills = skillItems.filter((skill) =>
    matchesQuery(skillsQuery, skill.label, skill.description),
  );
  const filteredData = dataItems.filter((item) =>
    matchesQuery(dataQuery, item.label, item.description),
  );

  return (
    <>
      <DropdownMenuSeparator />

      <DropdownMenuSub
        onOpenChange={(open) => {
          if (!open) setSkillsQuery("");
        }}
      >
        <DropdownMenuSubTrigger>
          <IconSparkles className="mr-2 size-4" />
          Skills
        </DropdownMenuSubTrigger>
        <DropdownMenuSubContent className="flex max-h-72 min-w-56 max-w-72 flex-col overflow-hidden p-0">
          {skillItems.length === 0 ? (
            <DropdownMenuItem disabled className="m-1.5">
              No available skills
            </DropdownMenuItem>
          ) : (
            <>
              <SubmenuSearch
                value={skillsQuery}
                onChange={setSkillsQuery}
                placeholder="Search skills…"
              />
              <div className="max-h-56 overflow-y-auto p-1.5">
                {filteredSkills.length === 0 ? (
                  <DropdownMenuItem disabled>
                    No matching skills
                  </DropdownMenuItem>
                ) : (
                  filteredSkills.map((skill) => (
                    <DropdownMenuItem
                      key={skill.id}
                      className="items-start py-2"
                      onSelect={() => {
                        mentionRef.current?.insertSkill(skill);
                      }}
                    >
                      <MentionRow
                        prefix="/"
                        label={skill.label}
                        description={skill.description}
                        badge={skill.badge}
                        provider={skill.provider}
                      />
                    </DropdownMenuItem>
                  ))
                )}
              </div>
            </>
          )}
        </DropdownMenuSubContent>
      </DropdownMenuSub>

      <DropdownMenuSub
        onOpenChange={(open) => {
          if (!open) setDataQuery("");
        }}
      >
        <DropdownMenuSubTrigger>
          <IconDatabase className="mr-2 size-4" />
          Data
        </DropdownMenuSubTrigger>
        <DropdownMenuSubContent className="flex max-h-72 min-w-56 max-w-72 flex-col overflow-hidden p-0">
          {dataItems.length === 0 && !loading ? (
            <DropdownMenuItem disabled className="m-1.5">
              No data to mention
            </DropdownMenuItem>
          ) : (
            <>
              <SubmenuSearch
                value={dataQuery}
                onChange={setDataQuery}
                placeholder="Search data…"
              />
              <div className="max-h-56 overflow-y-auto p-1.5">
                {filteredData.length === 0 && !loading ? (
                  <DropdownMenuItem disabled>
                    No matching data
                  </DropdownMenuItem>
                ) : (
                  filteredData.map((item) => (
                    <DropdownMenuItem
                      key={item.id}
                      className="items-start py-2"
                      onSelect={() => {
                        mentionRef.current?.insertMention(item);
                      }}
                    >
                      <MentionRow
                        prefix={
                          MENTION_TRIGGERS[mentionItemChipKind(item)].char
                        }
                        label={item.label}
                        description={item.description}
                        badge={item.badge}
                        provider={item.provider}
                        kind={item.kind}
                        repoLabel={item.repoLabel}
                        personUserId={item.personUserId}
                      />
                    </DropdownMenuItem>
                  ))
                )}
                {loading ? (
                  <DropdownMenuItem disabled>
                    <Spinner variant="circle" size="sm" className="size-3.5" />
                  </DropdownMenuItem>
                ) : null}
              </div>
            </>
          )}
        </DropdownMenuSubContent>
      </DropdownMenuSub>
    </>
  );
}
