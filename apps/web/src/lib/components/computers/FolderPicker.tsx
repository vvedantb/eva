import { api, type Id } from "@eva/backend";
import {
  FOLDER_COPY,
  folderName,
  foldersFor,
  parseFolderPath,
} from "@eva/shared/computers";
import { IconCheck, IconCopy, IconFolder } from "@tabler/icons-react";
import {
  Command,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@vvedantb/ui";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { useRef, useState } from "react";
import { QUICK_TASK_OPTION_BADGE_CLASS } from "@/lib/components/quick-tasks/_utils/optionBadge";

/** Picks whether a chat on a computer gets a fresh clone or works in a folder there. */
export function FolderPicker({
  computerId,
  repo,
  value,
  onChange,
}: {
  computerId: Id<"computers">;
  repo: { owner: string; name: string };
  value: string | null;
  onChange: (folder: string | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const computers = useQuery(api.computers.list, {});
  const computer = computers?.find((row) => row._id === computerId);
  const known = computer ? foldersFor(computer, repo) : [];
  const typed = parseFolderPath(text);
  const folders = typed === null ? known : [typed];
  const PickedIcon = value === null ? IconCopy : IconFolder;
  const pick = (folder: string | null) => {
    onChange(folder);
    setText("");
    setOpen(false);
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        {/* design-check-ignore-next-line — the form's option chip, same trigger as the Tags and Branch chips (`QUICK_TASK_OPTION_BADGE_CLASS`) */}
        <button
          type="button"
          className={QUICK_TASK_OPTION_BADGE_CLASS}
          aria-label={`Works in: ${value ?? FOLDER_COPY.freshCopy}`}
          title={value ?? undefined}
        >
          <PickedIcon size={14} />
          <span className="max-w-40 truncate text-foreground">
            {value === null ? FOLDER_COPY.freshCopy : folderName(value)}
          </span>
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-96 max-w-[calc(100vw-2rem)] p-0">
        <Command shouldFilter={false}>
          <CommandInput
            ref={inputRef}
            value={text}
            onValueChange={setText}
            placeholder={FOLDER_COPY.pathPlaceholder}
            aria-label={FOLDER_COPY.pathLabel}
          />
          <CommandList>
            {text.trim() !== "" && typed === null ? (
              <p className="px-3 py-3 text-xs text-muted-foreground">{FOLDER_COPY.invalid}</p>
            ) : (
              <CommandGroup>
                {typed === null ? (
                  <CommandItem value="fresh-copy" onSelect={() => pick(null)}>
                    <IconCopy size={14} />
                    {FOLDER_COPY.freshCopy}
                    {value === null ? <IconCheck size={14} className="ml-auto" /> : null}
                  </CommandItem>
                ) : null}
                {folders.map((folder) => (
                  <CommandItem key={folder} value={folder} onSelect={() => pick(folder)}>
                    <IconFolder size={14} className="shrink-0" />
                    <span className="shrink-0">{FOLDER_COPY.ownFolder}</span>
                    <span className="truncate text-xs text-muted-foreground" title={folder}>
                      {folder}
                    </span>
                    {value === folder ? <IconCheck size={14} className="ml-auto shrink-0" /> : null}
                  </CommandItem>
                ))}
                {folders.length === 0 ? (
                  <CommandItem value="my-folder" onSelect={() => inputRef.current?.focus()}>
                    <IconFolder size={14} className="shrink-0" />
                    <span className="shrink-0">{FOLDER_COPY.ownFolder}</span>
                    <span className="truncate text-xs text-muted-foreground">{FOLDER_COPY.writePath}</span>
                  </CommandItem>
                ) : null}
              </CommandGroup>
            )}
          </CommandList>
          <p className="px-3 pb-3 pt-1 text-xs text-muted-foreground">
            {`${FOLDER_COPY.ownFolder}: ${FOLDER_COPY.note}`}
          </p>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
