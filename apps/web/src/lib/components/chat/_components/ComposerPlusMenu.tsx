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
  type MentionItem,
  type SlashItem,
} from "@/lib/components/mentions";
import {
  COMPOSER_PLUS_MENU_COPY,
  MENTION_TRIGGERS,
  mentionItemChipKind,
} from "@eva/shared";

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
  dataItems: MentionItem[];
  skillItems: SlashItem[];
  mentionRef: RefObject<MentionTextareaHandle | null>;
}

interface ComposerPlusMenuProps {
  inserts?: ComposerInserts;
  onAttachFiles?: (files: File[]) => void;
  compact?: boolean;
}

/**
 * Composer "+" action menu: Attach files (any type) and, with `inserts` (the
 * chat composer), Skills / Data submenus that insert mention chips into the
 * draft. A preview comment composer passes no `inserts` and its own
 * `onAttachFiles` (the attachment rules); the default adds to the
 * surrounding PromptInput's attachments.
 */
export function ComposerPlusMenu({
  inserts,
  onAttachFiles,
  compact = false,
}: ComposerPlusMenuProps) {
  const attachments = usePromptInputAttachments();
  return (
    <PromptInputActionMenu>
      <PromptInputActionMenuTrigger
        aria-label={COMPOSER_PLUS_MENU_COPY.trigger}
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

function InsertSubmenus({ dataItems, skillItems, mentionRef }: ComposerInserts) {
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
          {dataItems.length === 0 ? (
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
                {filteredData.length === 0 ? (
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
              </div>
            </>
          )}
        </DropdownMenuSubContent>
      </DropdownMenuSub>
    </>
  );
}
