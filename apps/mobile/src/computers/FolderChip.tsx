import { api, type Id } from "@eva/backend";
import { FOLDER_COPY, folderName, foldersFor, parseFolderPath } from "@eva/shared/computers";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { IconCopy, IconFolder, IconPlus } from "@tabler/icons-react-native";
import { SheetRow, Text } from "@vvedantb/native-ui/primitives";
import { useQuery } from "convex/react";
import { useState } from "react";
import { FooterSheet } from "@/chat/ComposerFooter";
import { OptionPill } from "@/quickTasks/OptionChips";
import { TextEntrySheet } from "@/settings/TextEntrySheet";
import { textColor, useScheme } from "@/ui/theme";

/** Picks whether a chat on a computer gets a fresh clone or works in a folder there. */
export function FolderChip({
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
  const scheme = useScheme();
  const theme = EVA_THEME[scheme];
  const [open, setOpen] = useState<"none" | "list" | "path">("none");
  const computer = useQuery(api.computers.list, {})?.find((row) => row._id === computerId);
  const known = computer ? foldersFor(computer, repo) : [];
  const folders = value === null || known.includes(value) ? known : [value, ...known];
  const PickedIcon = value === null ? IconCopy : IconFolder;
  const pick = (folder: string | null) => {
    onChange(folder);
    setOpen("none");
  };
  return (
    <>
      <OptionPill
        icon={<PickedIcon size={14} color={theme.foreground} />}
        label={value === null ? FOLDER_COPY.freshCopy : folderName(value)}
        set
        accessibilityLabel={`Works in: ${value ?? FOLDER_COPY.freshCopy}`}
        expanded={open !== "none"}
        onPress={() => setOpen("list")}
      />
      <FooterSheet open={open === "list"} onOpenChange={(next) => setOpen(next ? "list" : "none")} title="Work in">
        <SheetRow icon={IconCopy} title={FOLDER_COPY.freshCopy} active={value === null} onPress={() => pick(null)} />
        {folders.map((folder) => (
          <SheetRow
            key={folder}
            icon={IconFolder}
            title={FOLDER_COPY.ownFolder}
            detail={folder}
            active={value === folder}
            onPress={() => pick(folder)}
          />
        ))}
        <SheetRow
          icon={IconPlus}
          title={folders.length === 0 ? FOLDER_COPY.ownFolder : "Another folder"}
          detail={FOLDER_COPY.pathLabel}
          onPress={() => setOpen("path")}
        />
        <Text variant="muted" className="px-2 pt-2 text-xs" style={textColor(scheme, "muted")}>
          {`${FOLDER_COPY.ownFolder}: ${FOLDER_COPY.note}`}
        </Text>
      </FooterSheet>
      <TextEntrySheet
        open={open === "path"}
        onOpenChange={(next) => setOpen(next ? "path" : "none")}
        title={FOLDER_COPY.pathLabel}
        placeholder={FOLDER_COPY.pathPlaceholder}
        submitLabel="Use folder"
        busyLabel="Use folder"
        emptyError={FOLDER_COPY.invalid}
        onSubmit={async (text) => {
          const folder = parseFolderPath(text);
          if (folder === null) return FOLDER_COPY.invalid;
          onChange(folder);
          return null;
        }}
      />
    </>
  );
}
