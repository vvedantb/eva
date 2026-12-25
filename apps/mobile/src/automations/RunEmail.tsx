import { api, type Doc } from "@eva/backend";
import { canResendRunEmail, runEmailStatusLabel, type RunEmail as RunEmailData } from "@eva/shared/automations";
import { useDraftField } from "@eva/shared/draftField";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { IconMail, IconSend, IconTrash } from "@tabler/icons-react-native";
import { Button } from "@vvedantb/native-ui/button";
import { Input } from "@vvedantb/native-ui/primitives";
import { toast } from "@vvedantb/native-ui/toast";
import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { Text, View } from "react-native";
import { WebView } from "react-native-webview";
import { SegmentedTabs } from "@/ui/SegmentedTabs";
import { useScheme } from "@/ui/theme";

type Mode = "preview" | "edit";

const MODES: ReadonlyArray<{ value: Mode; label: string }> = [
  { value: "preview", label: "Preview" },
  { value: "edit", label: "Edit" },
];

export function RunEmail({ runId, email }: { runId: Doc<"automationRuns">["_id"]; email: RunEmailData }) {
  const theme = EVA_THEME[useScheme()];
  if (email.status !== "draft") {
    return (
      <View className="flex-row items-center gap-1.5">
        <IconMail size={12} color={theme.mutedForeground} />
        <Text numberOfLines={1} className="font-instrument-sans shrink text-xs" style={{ color: theme.mutedForeground }}>
          {runEmailStatusLabel(email)}: {email.subject}
        </Text>
        {canResendRunEmail(email) ? <ResendButton runId={runId} /> : null}
      </View>
    );
  }
  return <EmailDraft key={runId} runId={runId} email={email} />;
}

function ResendButton({ runId }: { runId: Doc<"automationRuns">["_id"] }) {
  const theme = EVA_THEME[useScheme()];
  const resendEmail = useMutation(api.automations.resendRunEmail);
  return (
    <Button
      size="sm"
      variant="ghost"
      fullWidth={false}
      leftIcon={<IconSend size={14} color={theme.foreground} />}
      onPress={() =>
        resendEmail({ runId }).then(
          () => toast.success("Sending email", { id: "automation-email-send" }),
          () => toast.error("Couldn't send the email", { id: "automation-email-send" }),
        )
      }
    >
      Send again
    </Button>
  );
}

function EmailDraft({ runId, email }: { runId: Doc<"automationRuns">["_id"]; email: RunEmailData }) {
  const theme = EVA_THEME[useScheme()];
  const [mode, setMode] = useState<Mode>("preview");
  const preview = useQuery(api.automations.previewRunEmail, { runId });
  const updateEmail = useMutation(api.automations.updateRunEmail);
  const sendEmail = useMutation(api.automations.sendRunEmail);
  const discardEmail = useMutation(api.automations.discardRunEmail);
  const save = (fields: { subject: string } | { body: string }) =>
    updateEmail({ runId, ...fields }).catch((failure: Error) => {
      toast.error("Couldn't save the email", { id: "automation-email-save" });
      throw failure;
    });
  const subject = useDraftField(email.subject, (text) => save({ subject: text }));
  const body = useDraftField(email.body, (text) => save({ body: text }));
  const recipients =
    preview === undefined || preview === null ? null : `${preview.recipientCount} recipient${preview.recipientCount === 1 ? "" : "s"}`;
  return (
    <View className="gap-3 rounded-2xl p-3" style={{ backgroundColor: theme.secondary }}>
      <View className="flex-row items-center gap-1.5">
        <IconMail size={14} color={theme.mutedForeground} />
        <Text className="font-instrument-sans-medium text-sm" style={{ color: theme.foreground, fontWeight: "500" }}>
          Email draft
        </Text>
      </View>
      <Text className="font-instrument-sans text-xs" style={{ color: theme.mutedForeground }}>
        Nothing is sent until you tap Send.
      </Text>
      <SegmentedTabs value={mode} options={MODES} onChange={setMode} />
      {mode === "edit" ? (
        <View className="gap-2">
          <Input accessibilityLabel="Subject" value={subject.value} onChangeText={subject.setDraft} onEndEditing={subject.commit} />
          <Input
            accessibilityLabel="Body (markdown)"
            multiline
            value={body.value}
            onChangeText={body.setDraft}
            onEndEditing={body.commit}
            className="font-mono text-xs"
            style={{ minHeight: 240, textAlignVertical: "top" }}
          />
        </View>
      ) : (
        <View className="gap-2">
          <Text numberOfLines={1} className="font-instrument-sans text-sm" style={{ color: theme.foreground }}>
            <Text style={{ color: theme.mutedForeground }}>Subject: </Text>
            {email.subject}
          </Text>
          <View className="overflow-hidden rounded-xl" style={{ height: 420 }}>
            {preview ? (
              <WebView originWhitelist={["about:blank"]} source={{ html: preview.html }} style={{ flex: 1, backgroundColor: "transparent" }} />
            ) : null}
          </View>
        </View>
      )}
      <View className="flex-row justify-end gap-2">
        <Button
          size="sm"
          variant="ghost"
          fullWidth={false}
          leftIcon={<IconTrash size={14} color={theme.foreground} />}
          onPress={() =>
            discardEmail({ runId }).catch(() => toast.error("Couldn't discard the email", { id: "automation-email-discard" }))
          }
        >
          Discard
        </Button>
        <Button
          size="sm"
          fullWidth={false}
          disabled={recipients === null}
          leftIcon={<IconSend size={14} color={theme.primaryForeground} />}
          onPress={() =>
            sendEmail({ runId }).then(
              () => toast.success("Sending email", { id: "automation-email-send" }),
              () => toast.error("Couldn't send the email", { id: "automation-email-send" }),
            )
          }
        >
          {recipients === null ? "Send" : `Send to ${recipients}`}
        </Button>
      </View>
    </View>
  );
}
