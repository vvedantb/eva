import { api, type Id } from "@eva/backend";
import { chatSourceKindLabel, chatSourceShortLabel, repoBasePath, type ChatSourceKind, type ChatSourceLabelFields } from "@eva/shared";
import { EVA_THEME } from "@eva/shared/evaTheme";
import {
  IconClipboard,
  IconCode,
  IconFile,
  IconLayoutKanban,
  IconLink,
  IconMarkdown,
  IconMessage,
  IconPencil,
  IconTerminal2,
  IconTrash,
  type IconProps,
} from "@tabler/icons-react-native";
import { tabBarReserve } from "@vvedantb/native-ui/floating";
import {
  Button,
  ConfirmDialog,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  EmptyState,
  Input,
  ListDivider,
  MenuDivider,
  MenuSheet,
  SheetRow,
} from "@vvedantb/native-ui/primitives";
import { useLargerText } from "@vvedantb/native-ui/theme";
import { toast } from "@vvedantb/native-ui/toast";
import { usePerAppRows } from "@eva/shared/appFilter";
import { isListedDoc } from "@eva/shared/docList";
import { useConvex, useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useRouter } from "expo-router";
import { useRef, useState, type ComponentRef, type ComponentType } from "react";
import { FlatList, Pressable, Text, View, type TextInput } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { META_TEXT } from "@/quickTasks/QuickTaskRow";
import { WEB_URL } from "@/config";
import { copyText } from "@/ui/copyText";
import { displayTitle, timeAgo } from "@/ui/format";
import { AppMark, type App } from "@/ui/AppFilter";
import { useScheme, XS_TRACKING } from "@/ui/theme";
import { LIST_WINDOW } from "@/ui/listWindow";
import { SessionsOptionsTrigger } from "@/sessions/SessionListOptions";
import { jsonParser, persistedStore } from "@/storage/persistedStore";
import { z } from "zod";

type DocRow = FunctionReturnType<typeof api.docs.list>[number];

const SOURCE_ICONS: Record<ChatSourceKind, ComponentType<IconProps>> = {
  session: IconTerminal2,
  task: IconCode,
  project: IconLayoutKanban,
};

const showChatDocsStore = persistedStore<boolean>("docs-show-chat-docs", true, jsonParser(z.boolean()));

export function DocsOptionsButton() {
  const showChatDocs = showChatDocsStore.useValue("docs");
  const [open, setOpen] = useState(false);
  return (
    <>
      <SessionsOptionsTrigger onPress={() => setOpen(true)} label="Documents options" />
      <MenuSheet open={open} onOpenChange={setOpen} title="Options">
        <SheetRow
          icon={IconMessage}
          title="Show chat documents"
          multiple
          active={showChatDocs}
          onPress={() => showChatDocsStore.set("docs", !showChatDocs)}
        />
      </MenuSheet>
    </>
  );
}

/**
 * Every app's documents in one list, most recently updated first, each row
 * led by its app's logo, as the web's Documents rail. Only `isListedDoc`
 * rows show; chat documents show while "Show chat documents" is on.
 */
export function DocsSection() {
  const repos = useQuery(api.githubRepos.list, {});
  const docs = usePerAppRows<DocRow>(api.docs.list, "docs", repos?.map((repo) => repo._id));
  const showChatDocs = showChatDocsStore.useValue("docs");
  const actions = useDocActions();
  const largerText = useLargerText();
  const insets = useSafeAreaInsets();
  if (repos === undefined || docs === undefined) return null;
  if (repos.length === 0) {
    return <EmptyState icon={IconFile} title="No repos" description="Connect a repo on the web. It shows up here." />;
  }
  const repoById = new Map(repos.map((repo) => [repo._id, repo]));
  const seen = new Set<string>();
  const rows = docs
    .filter(isListedDoc)
    .filter((doc) => showChatDocs || !doc.source)
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .flatMap((doc) => {
      const app = repoById.get(doc.repoId);
      if (!app || seen.has(doc._id)) return [];
      seen.add(doc._id);
      return [{ doc, app }];
    });
  if (rows.length === 0) {
    return <EmptyState icon={IconFile} title="No documents yet" />;
  }
  return (
    <>
      <FlatList
        {...LIST_WINDOW}
        data={rows}
        keyExtractor={({ doc }) => doc._id}
        ItemSeparatorComponent={ListDivider}
        renderItem={({ item: { doc, app } }) => (
          <DocListRow doc={doc} repoId={app._id} app={app} onLongPress={() => actions.openSheet(doc)} />
        )}
        contentContainerStyle={{ paddingBottom: tabBarReserve(largerText, insets.bottom) }}
      />
      {actions.dialogs}
    </>
  );
}

export function DocListRow({
  doc,
  repoId,
  app,
  onLongPress,
  source = doc.source,
}: {
  doc: DocRow;
  repoId: Id<"githubRepos">;
  app?: App;
  onLongPress: () => void;
  source?: ChatSourceLabelFields | null;
}) {
  const router = useRouter();
  const theme = EVA_THEME[useScheme()];
  const title = displayTitle(doc.title);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={() => router.push({ pathname: "/doc/[docId]", params: { docId: doc._id, repo: repoId } })}
      onLongPress={onLongPress}
      accessibilityActions={[{ name: "longpress", label: "Document actions" }]}
      onAccessibilityAction={onLongPress}
      className="min-h-14 flex-row items-center gap-3 px-4 py-2 active:opacity-70"
    >
      {app ? <AppMark app={app} size={14} /> : null}
      <View className="min-w-0 flex-1 gap-1">
        <Text numberOfLines={1} className="font-instrument-sans text-sm" style={{ color: theme.foreground }}>
          {title}
        </Text>
        {source ? <ChatSourceBadge source={source} /> : null}
      </View>
      <Text
        className="font-instrument-sans text-xs"
        style={{ color: theme.mutedForeground, letterSpacing: XS_TRACKING, fontVariant: ["tabular-nums"] }}
      >
        {timeAgo(doc.updatedAt)}
      </Text>
    </Pressable>
  );
}

export function ChatSourceBadge({ source }: { source: ChatSourceLabelFields }) {
  const theme = EVA_THEME[useScheme()];
  const Icon = SOURCE_ICONS[source.kind];
  return (
    <View className="flex-row items-center gap-1 self-start rounded-md px-1.5 py-0.5" style={{ backgroundColor: theme.muted }}>
      <Icon size={12} color={theme.mutedForeground} />
      <Text
        numberOfLines={1}
        className="font-instrument-sans-medium"
        style={{ ...META_TEXT, fontWeight: "500", color: theme.mutedForeground, fontVariant: ["tabular-nums"] }}
      >
        {chatSourceShortLabel(source)}
      </Text>
    </View>
  );
}

type DocMenuTarget = Pick<DocRow, "_id" | "title" | "source" | "repoId" | "numId" | "hasContent">;

export function useDocActions() {
  const router = useRouter();
  const theme = EVA_THEME[useScheme()];
  const [target, setTarget] = useState<DocMenuTarget | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DocMenuTarget | null>(null);
  const [renameTarget, setRenameTarget] = useState<DocMenuTarget | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [isRenaming, setIsRenaming] = useState(false);
  const renameInput = useRef<ComponentRef<typeof TextInput>>(null);
  const convex = useConvex();
  const repos = useQuery(api.githubRepos.list, {});
  const updateDoc = useMutation(api.docs.update);
  const removeDoc = useMutation(api.docs.remove);
  const source = target?.source;
  const targetRepo = repos?.find((repo) => repo._id === target?.repoId);
  const link =
    targetRepo && target?.numId !== undefined ? `${WEB_URL}${repoBasePath(targetRepo)}/documents/${target.numId}` : undefined;

  const pick = (action: (doc: DocMenuTarget) => void) => () => {
    if (!target) return;
    setTarget(null);
    action(target);
  };

  const copyMarkdown = async (doc: DocMenuTarget) => {
    const full = await convex.query(api.docs.get, { id: doc._id });
    if (!full) throw new Error("Document not found");
    await copyText(full.content);
  };

  const canSaveRename = renameValue.trim() !== "" && !isRenaming;
  const saveRename = () => {
    if (!renameTarget || !canSaveRename) return;
    setIsRenaming(true);
    updateDoc({ id: renameTarget._id, title: renameValue.trim() })
      .then(() => {
        toast.success("Document renamed", { id: "document-rename" });
        setRenameTarget(null);
      })
      .catch(() => toast.error("Couldn't rename document", { id: "document-rename" }))
      .then(() => setIsRenaming(false));
  };

  const dialogs = (
    <>
      <MenuSheet
        open={target !== null}
        onOpenChange={(open) => {
          if (!open) setTarget(null);
        }}
        title={displayTitle(target?.title ?? "")}
      >
        {source ? (
          <>
            <SheetRow
              icon={IconMessage}
              title={`Open ${chatSourceKindLabel(source.kind).toLowerCase()}`}
              onPress={() => {
                setTarget(null);
                router.push({ pathname: "/chat/[target]", params: { target: source.id } });
              }}
            />
            <MenuDivider />
          </>
        ) : null}
        <SheetRow
          icon={IconPencil}
          title="Rename"
          onPress={pick((doc) => {
            setRenameValue(doc.title);
            setRenameTarget(doc);
          })}
        />
        <SheetRow icon={IconClipboard} title="Copy title" onPress={pick((doc) => void copyText(doc.title))} />
        {link ? <SheetRow icon={IconLink} title="Copy link" onPress={pick(() => void copyText(link))} /> : null}
        <SheetRow
          icon={IconMarkdown}
          title="Copy Markdown"
          disabled={target?.hasContent === false}
          onPress={pick((doc) => {
            copyMarkdown(doc).then(
              () => toast.success("Markdown copied", { id: "doc-copy" }),
              () => toast.error("Couldn't copy the document", { id: "doc-copy" }),
            );
          })}
        />
        <MenuDivider />
        <SheetRow icon={IconTrash} title="Delete" danger onPress={pick(setDeleteTarget)} />
      </MenuSheet>
      <Dialog
        open={renameTarget !== null}
        onOpenChange={(open) => {
          if (!open) setRenameTarget(null);
        }}
      >
        <DialogContent onShow={() => renameInput.current?.focus()}>
          <DialogHeader>
            <DialogTitle>Rename document</DialogTitle>
          </DialogHeader>
          <Input
            ref={renameInput}
            accessibilityLabel="Document title"
            value={renameValue}
            onChangeText={setRenameValue}
            onSubmitEditing={saveRename}
            returnKeyType="done"
            selectTextOnFocus
          />
          <DialogFooter>
            <Button variant="ghost" disabled={isRenaming} onPress={() => setRenameTarget(null)}>
              Cancel
            </Button>
            <Button disabled={!canSaveRename} onPress={saveRename}>
              {isRenaming ? "Saving…" : "Save"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title="Delete Document"
        description={
          <>
            Are you sure you want to delete{" "}
            <Text className="font-instrument-sans-medium" style={{ fontWeight: "500", color: theme.foreground }}>
              {deleteTarget?.title}
            </Text>
            ?{"\n\nThis action cannot be undone. The document will be permanently deleted."}
          </>
        }
        confirmLabel="Delete"
        variant="destructive"
        onConfirm={() => {
          if (!deleteTarget) return;
          removeDoc({ id: deleteTarget._id })
            .then(() => toast.success("Document deleted", { id: "doc-delete" }))
            .catch(() => toast.error("Couldn't delete document", { id: "doc-delete" }));
        }}
      />
    </>
  );

  return { openSheet: (doc: DocMenuTarget) => setTarget(doc), dialogs };
}
