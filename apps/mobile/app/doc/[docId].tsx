import { api } from "@eva/backend";
import { EVA_THEME } from "@eva/shared/evaTheme";
import {
  IconCopy,
  IconDots,
  IconFileText,
  IconPencil,
} from "@tabler/icons-react-native";
import { goBackOrReplace } from "@vvedantb/native-ui/expo-router";
import { StackPageHeader } from "@vvedantb/native-ui/layout";
import { Markdown } from "@vvedantb/native-ui/markdown";
import {
  Button,
  CenteredSpinner,
  EmptyState,
  MenuSheet,
  Sheet,
  SheetBody,
  SheetContent,
  SheetFooter,
  SheetHeader,
  SheetRow,
  SheetTitle,
  Textarea,
} from "@vvedantb/native-ui/primitives";
import { toast } from "@vvedantb/native-ui/toast";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { useState, type ReactNode } from "react";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { WebView } from "react-native-webview";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { displayTitle, timeAgo } from "@/ui/format";
import { copyText } from "@/ui/copyText";
import { SegmentedTabs } from "@/ui/SegmentedTabs";
import { useScheme, XS_TRACKING } from "@/ui/theme";

type Doc = NonNullable<FunctionReturnType<typeof api.docs.get>>;
type DocTab = "content" | "html";

export default function DocScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ docId: string; repo?: string }>();
  const leave = () => goBackOrReplace(router, "/projects?section=docs");
  const repos = useQuery(api.githubRepos.list, {});
  const repo = repos?.find((candidate) => candidate._id === params.repo);
  const docs = useQuery(api.docs.list, repo ? { repoId: repo._id } : "skip");
  const listed = docs?.find((candidate) => candidate._id === params.docId);
  const doc = useQuery(api.docs.get, listed ? { id: listed._id } : "skip");

  const loading = repos === undefined || (repo !== undefined && (docs === undefined || (listed !== undefined && doc === undefined)));
  if (loading || !repo || !doc) {
    return (
      <Screen onBack={leave}>
        {loading ? (
          <CenteredSpinner label="Loading document" />
        ) : (
          <EmptyState icon={IconFileText} title="Document not found" description="It was deleted, or you no longer have access." />
        )}
      </Screen>
    );
  }
  if (doc.kind === "pr-recap" && doc.prNumber !== undefined) {
    return <Redirect href={{ pathname: "/review/[repoId]/[prNumber]", params: { repoId: repo._id, prNumber: String(doc.prNumber) } }} />;
  }
  return <DocPage doc={doc} onBack={leave} />;
}

function DocPage({ doc, onBack }: { doc: Doc; onBack: () => void }) {
  const insets = useSafeAreaInsets();
  const theme = EVA_THEME[useScheme()];
  const [tab, setTab] = useState<DocTab>("content");
  const [editing, setEditing] = useState(false);

  return (
    <Screen
      onBack={onBack}
      headerRight={
        <DocOptions doc={doc} onEdit={() => setEditing(true)} />
      }
    >
      <View className="gap-3 px-4 pb-2 pt-2">
        <View className="flex-row items-start gap-3">
          <Text accessibilityRole="header" className="font-instrument-sans-medium min-w-0 flex-1 text-lg" style={{ fontWeight: "500", color: theme.foreground }}>
            {displayTitle(doc.title)}
          </Text>
          <Text className="font-instrument-sans pt-1.5 text-xs" style={{ color: theme.mutedForeground, letterSpacing: XS_TRACKING, fontVariant: ["tabular-nums"] }}>
            {timeAgo(doc.updatedAt)}
          </Text>
        </View>
        <SegmentedTabs
          value={tab}
          options={[
            { value: "content", label: "Markdown" },
            { value: "html", label: "HTML" },
          ]}
          onChange={setTab}
        />
      </View>
      {tab === "content" ? (
        <ScrollView className="flex-1" contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: insets.bottom + 24 }}>
          {doc.content.trim() ? (
            <Markdown onCopyCode={copyText} onCopyTable={copyText}>
              {doc.content}
            </Markdown>
          ) : (
            <Text className="font-instrument-sans text-sm italic" style={{ color: theme.mutedForeground }}>
              No content
            </Text>
          )}
        </ScrollView>
      ) : doc.html ? (
        <View className="flex-1 px-4" style={{ paddingBottom: insets.bottom + 16 }}>
          <WebView originWhitelist={["about:blank"]} source={{ html: doc.html }} style={{ flex: 1, backgroundColor: "transparent" }} />
        </View>
      ) : (
        <Text className="font-instrument-sans px-4 pt-2 text-sm" style={{ color: theme.mutedForeground }}>
          No HTML for this document yet.
        </Text>
      )}
      <DocEditSheet open={editing} onOpenChange={setEditing} doc={doc} />
    </Screen>
  );
}

function Screen({ onBack, headerRight, children }: { onBack: () => void; headerRight?: ReactNode; children: ReactNode }) {
  return (
    <View className="flex-1">
      <StackPageHeader title="Documents" onBack={onBack} headerRight={headerRight} />
      {children}
    </View>
  );
}

function DocOptions({ doc, onEdit }: { doc: Doc; onEdit: () => void }) {
  const muted = EVA_THEME[useScheme()].mutedForeground;
  const [open, setOpen] = useState(false);
  const pick = (action: () => void) => () => {
    setOpen(false);
    action();
  };
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Document options"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(true)}
        className="h-11 w-11 items-center justify-center rounded-lg active:opacity-70"
      >
        <IconDots size={16} color={muted} />
      </Pressable>
      <MenuSheet open={open} onOpenChange={setOpen} title="Options">
        <SheetRow icon={IconCopy} title="Copy PRD" onPress={pick(() => void copyText(doc.content).then(() => toast.success("Copied")))} />
        <SheetRow icon={IconPencil} title="Edit" onPress={pick(onEdit)} />
      </MenuSheet>
    </>
  );
}

function DocEditSheet({ open, onOpenChange, doc }: { open: boolean; onOpenChange: (open: boolean) => void; doc: Doc }) {
  const theme = EVA_THEME[useScheme()];
  const update = useMutation(api.docs.update);
  const [title, setTitle] = useState(doc.title);
  const [content, setContent] = useState(doc.content);
  const [saving, setSaving] = useState(false);
  const save = () => {
    setSaving(true);
    update({ id: doc._id, title: title.trim() || doc.title, content })
      .then(() => {
        toast.success("Document saved", { id: "doc-save" });
        onOpenChange(false);
      })
      .catch(() => toast.error("Couldn't save the document", { id: "doc-save" }))
      .then(() => setSaving(false));
  };
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (saving) return;
        onOpenChange(next);
      }}
    >
      <SheetContent
        className="gap-3 px-4"
        onShow={() => {
          setTitle(doc.title);
          setContent(doc.content);
        }}
      >
        <SheetHeader>
          <SheetTitle>Edit document</SheetTitle>
        </SheetHeader>
        <SheetBody contentContainerClassName="gap-3">
          <TextInput
            accessibilityLabel="Document title"
            value={title}
            onChangeText={setTitle}
            placeholder="Document title"
            placeholderTextColor={theme.mutedForeground}
            className="font-instrument-sans-medium rounded-xl border px-3 py-3 text-base"
            style={{ color: theme.foreground, borderColor: theme.border, fontWeight: "500" }}
          />
          <Textarea accessibilityLabel="Document markdown" value={content} onChangeText={setContent} className="min-h-80" />
        </SheetBody>
        <SheetFooter>
          <Button variant="secondary" disabled={saving} onPress={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button loading={saving} disabled={saving} onPress={save}>
            Save
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
