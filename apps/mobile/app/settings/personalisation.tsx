import { api, PERSONALISATION_PRESETS } from "@eva/backend";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { IconBriefcase, IconBrush, IconChevronDown, IconChevronUp, IconCode } from "@tabler/icons-react-native";
import { Button } from "@vvedantb/native-ui/button";
import { RouterStackPageHeader } from "@vvedantb/native-ui/expo-router";
import { ScreenContainer, SettingsField, SettingsSection } from "@vvedantb/native-ui/layout";
import { CenteredSpinner, Input, SheetRow, Textarea } from "@vvedantb/native-ui/primitives";
import { toast } from "@vvedantb/native-ui/toast";
import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useScheme } from "@/ui/theme";

type RolePresetKey = keyof typeof PERSONALISATION_PRESETS;

const PRESET_KEYS: RolePresetKey[] = ["business", "dev", "designer"];

const PRESET_ICONS: Record<RolePresetKey, typeof IconBriefcase> = { business: IconBriefcase, dev: IconCode, designer: IconBrush };

/**
 * Settings → Personalisation, as the web page: the role preset (a tap picks
 * it, another tap clears it; "View preset prompt" shows its prompt), the work
 * profile Eva routes teammates' questions by (with the `askTeammates` flag),
 * and custom instructions with Save. Drafts follow the saved value until you
 * edit them, as the web.
 */
export default function PersonalisationSettingsScreen() {
  const personalisation = useQuery(api.auth.getPersonalisation, {});
  const askTeammates = useQuery(api.auth.getExperimentalFlags, {})?.askTeammates === true;
  const setRole = useMutation(api.auth.setRole).withOptimisticUpdate((store, args) => {
    const current = store.getQuery(api.auth.getPersonalisation, {});
    if (current) store.setQuery(api.auth.getPersonalisation, {}, { ...current, role: args.role });
  });
  const [showPrompt, setShowPrompt] = useState(false);
  const muted = EVA_THEME[useScheme()].mutedForeground;

  return (
    <View className="flex-1">
      <RouterStackPageHeader title="Personalisation" fallbackHref="/settings" />
      {personalisation === undefined ? (
        <CenteredSpinner label="Loading personalisation" />
      ) : (
        <ScreenContainer>
          <View className="gap-8">
            <SettingsSection title="Role preset" bodyVariant="list">
              {PRESET_KEYS.map((key) => (
                <SheetRow
                  key={key}
                  icon={PRESET_ICONS[key]}
                  title={PERSONALISATION_PRESETS[key].label}
                  detail={PERSONALISATION_PRESETS[key].description}
                  active={personalisation.role === key}
                  onPress={() => {
                    const next: RolePresetKey | null = personalisation.role === key ? null : key;
                    setRole({ role: next }).catch(() => toast.error("Couldn't update role preset", { id: "personalisation-role" }));
                  }}
                />
              ))}
            </SettingsSection>
            {personalisation.role ? (
              <View className="-mt-4 gap-2 px-1">
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ expanded: showPrompt }}
                  onPress={() => setShowPrompt(!showPrompt)}
                  hitSlop={8}
                  className="flex-row items-center gap-1 self-start active:opacity-70"
                >
                  <Text className="font-instrument-sans-medium text-xs" style={{ color: muted, fontWeight: "500" }}>
                    View preset prompt
                  </Text>
                  {showPrompt ? <IconChevronUp size={14} color={muted} /> : <IconChevronDown size={14} color={muted} />}
                </Pressable>
                {showPrompt ? (
                  <Text selectable className="font-mono text-xs leading-relaxed" style={{ color: muted }}>
                    {PERSONALISATION_PRESETS[personalisation.role].prompt}
                  </Text>
                ) : null}
              </View>
            ) : (
              <Text className="-mt-4 px-1 font-instrument-sans text-xs" style={{ color: muted }}>
                No preset selected.
              </Text>
            )}
            {askTeammates ? <WorkProfileSection /> : null}
            <CustomInstructionsSection saved={personalisation.customInstructions ?? ""} />
          </View>
        </ScreenContainer>
      )}
    </View>
  );
}

function CustomInstructionsSection({ saved }: { saved: string }) {
  const setCustomInstructions = useMutation(api.auth.setCustomInstructions).withOptimisticUpdate((store, args) => {
    const current = store.getQuery(api.auth.getPersonalisation, {});
    if (current) store.setQuery(api.auth.getPersonalisation, {}, { ...current, customInstructions: args.customInstructions });
  });
  const [draft, setDraft] = useState(saved);
  const [seenSaved, setSeenSaved] = useState(saved);
  const [saving, setSaving] = useState(false);
  if (saved !== seenSaved) {
    setSeenSaved(saved);
    if (draft === seenSaved) setDraft(saved);
  }
  const dirty = draft !== saved;
  const save = () => {
    setSaving(true);
    setCustomInstructions({ customInstructions: draft })
      .then(
        () => toast.success("Instructions saved", { id: "personalisation-instructions" }),
        () => toast.error("Couldn't save instructions", { id: "personalisation-instructions" }),
      )
      .then(() => setSaving(false));
  };
  return (
    <SettingsSection
      title="Custom instructions"
      footer={<SaveFooter dirty={dirty} saving={saving} label="Save instructions" onSave={save} />}
    >
      <Textarea
        accessibilityLabel="Custom instructions"
        placeholder="e.g. Explain changes in plain English before showing code"
        value={draft}
        onChangeText={setDraft}
        className="min-h-40 font-mono text-xs"
      />
    </SettingsSection>
  );
}

type WorkProfileDraft = { headline: string; owns: string; askMeAbout: string };

const EMPTY_PROFILE: WorkProfileDraft = { headline: "", owns: "", askMeAbout: "" };

function sameProfile(a: WorkProfileDraft, b: WorkProfileDraft): boolean {
  return a.headline === b.headline && a.owns === b.owns && a.askMeAbout === b.askMeAbout;
}

function WorkProfileSection() {
  const profile = useQuery(api.workProfiles.getMine, {});
  const upsert = useMutation(api.workProfiles.upsertMine);
  const saved: WorkProfileDraft = profile ? { headline: profile.headline, owns: profile.owns, askMeAbout: profile.askMeAbout } : EMPTY_PROFILE;
  const [draft, setDraft] = useState(saved);
  const [seenSaved, setSeenSaved] = useState(saved);
  const [saving, setSaving] = useState(false);
  if (!sameProfile(saved, seenSaved)) {
    setSeenSaved(saved);
    if (sameProfile(draft, seenSaved)) setDraft(saved);
  }
  const loading = profile === undefined;
  const save = () => {
    setSaving(true);
    upsert(draft)
      .then(
        () => toast.success("Work profile saved", { id: "work-profile" }),
        () => toast.error("Couldn't save work profile", { id: "work-profile" }),
      )
      .then(() => setSaving(false));
  };
  return (
    <SettingsSection
      title="Work profile"
      footer={<SaveFooter dirty={!sameProfile(draft, saved)} saving={saving} label="Save profile" onSave={save} />}
    >
      <View className="gap-3">
        <SettingsField label="Headline">
          <Input
            accessibilityLabel="Headline"
            editable={!loading}
            placeholder="Product designer — CarePulse web"
            value={draft.headline}
            onChangeText={(headline) => setDraft({ ...draft, headline })}
          />
        </SettingsField>
        <SettingsField label="What you own">
          <Textarea
            accessibilityLabel="What you own"
            editable={!loading}
            placeholder="Empty states, IA, visual polish on web"
            value={draft.owns}
            onChangeText={(owns) => setDraft({ ...draft, owns })}
            className="min-h-20"
          />
        </SettingsField>
        <SettingsField label="Ask me about">
          <Textarea
            accessibilityLabel="Ask me about"
            editable={!loading}
            placeholder="Spacing, copy, which variation to ship"
            value={draft.askMeAbout}
            onChangeText={(askMeAbout) => setDraft({ ...draft, askMeAbout })}
            className="min-h-20"
          />
        </SettingsField>
      </View>
    </SettingsSection>
  );
}

function SaveFooter({ dirty, saving, label, onSave }: { dirty: boolean; saving: boolean; label: string; onSave: () => void }) {
  const muted = EVA_THEME[useScheme()].mutedForeground;
  return (
    <View className="flex-row items-center justify-end gap-3">
      {dirty ? (
        <Text className="font-instrument-sans text-xs" style={{ color: muted }}>
          Unsaved changes
        </Text>
      ) : null}
      <Button size="sm" fullWidth={false} loading={saving} disabled={saving || !dirty} onPress={onSave}>
        {label}
      </Button>
    </View>
  );
}
