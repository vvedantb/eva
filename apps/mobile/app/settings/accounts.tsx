import { api, PROVIDER_LABELS, type AIProvider, type Id } from "@eva/backend";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { ACCOUNT_PROVIDERS, credentialCountLabel, PROVIDER_CREDENTIAL_FIELDS } from "@eva/shared/providerCredentials";
import { IconKey, IconPencil, IconTrash } from "@tabler/icons-react-native";
import { ProviderIcon } from "@vvedantb/native-ui/brand";
import { Button } from "@vvedantb/native-ui/button";
import { RouterStackPageHeader } from "@vvedantb/native-ui/expo-router";
import { ScreenContainer, SettingsEmptyState, SettingsField, SettingsSection, SettingsToggleRow } from "@vvedantb/native-ui/layout";
import {
  CenteredSpinner,
  ConfirmDialog,
  Input,
  MenuSheet,
  Sheet,
  SheetBody,
  SheetContent,
  SheetFooter,
  SheetHeader,
  SheetRow,
  SheetTitle,
  Spinner,
  Textarea,
} from "@vvedantb/native-ui/primitives";
import { toast } from "@vvedantb/native-ui/toast";
import { useAction, useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { SettingsSwitch } from "@/settings/SettingsSwitch";
import { fromNow } from "@/ui/format";
import { useScheme } from "@/ui/theme";

type Account = FunctionReturnType<typeof api.userProviderAccounts.list>[number];

type Editing = { id: Id<"userProviderAccounts">; provider: AIProvider; values: Record<string, string> | null };

/**
 * Settings → Accounts, as the web page: your coding-agent accounts (each
 * with its provider, credential count and last use), a "Share with team"
 * switch on each, and Add account. A tap on an account offers Edit and
 * Delete; the add and edit form is a sheet with the web's provider choice and
 * credential fields (`PROVIDER_CREDENTIAL_FIELDS`). Editing reveals the saved
 * values first, as the web.
 */
export default function AccountsSettingsScreen() {
  const muted = EVA_THEME[useScheme()].mutedForeground;
  const accounts = useQuery(api.userProviderAccounts.list, {});
  const remove = useMutation(api.userProviderAccounts.remove);
  const setShared = useMutation(api.userProviderAccounts.setShared);
  const revealValue = useAction(api.userProviderAccountsActions.revealValue);
  const [menuFor, setMenuFor] = useState<Account | null>(null);
  const [deleting, setDeleting] = useState<Account | null>(null);
  const [form, setForm] = useState<Editing | "new" | null>(null);

  const openEdit = (account: Account) => {
    setMenuFor(null);
    setForm({ id: account._id, provider: account.provider, values: null });
    Promise.all(
      account.credentials.map(async (entry) => {
        const value = await revealValue({ accountId: account._id, key: entry.key });
        return value === null ? [] : [[entry.key, value] satisfies [string, string]];
      }),
    ).then(
      (pairs) => setForm({ id: account._id, provider: account.provider, values: Object.fromEntries(pairs.flat()) }),
      () => {
        toast.error("Couldn't load account", { id: "account-reveal" });
        setForm(null);
      },
    );
  };

  const deleteAccount = (account: Account) => {
    remove({ accountId: account._id }).then(
      () => toast.success("Account deleted", { id: "account-delete" }),
      () => toast.error("Couldn't delete account", { id: "account-delete" }),
    );
  };

  return (
    <View className="flex-1">
      <RouterStackPageHeader title="Accounts" fallbackHref="/settings" />
      <ScreenContainer>
        <SettingsSection
          title="Your accounts"
          action={
            <Button size="sm" fullWidth={false} onPress={() => setForm("new")}>
              Add account
            </Button>
          }
          bodyVariant="list"
        >
          {accounts === undefined ? (
            <CenteredSpinner label="Loading accounts" />
          ) : accounts.length === 0 ? (
            <SettingsEmptyState icon={IconKey} title="No accounts yet" />
          ) : (
            <View>
              {accounts.map((account) => (
                <Pressable
                  key={account._id}
                  accessibilityRole="button"
                  accessibilityLabel={`${account.label}, ${PROVIDER_LABELS[account.provider]}`}
                  accessibilityHint="Edit or delete"
                  onPress={() => setMenuFor(account)}
                  className="active:opacity-70"
                >
                  <SettingsToggleRow
                    title={account.label}
                    description={[
                      `${PROVIDER_LABELS[account.provider]} · ${credentialCountLabel(account.credentials.length)}`,
                      account.lastUsedAt === undefined
                        ? null
                        : `Last used ${account.lastUsedByName ? `by ${account.lastUsedByName} ` : ""}${fromNow(Math.min(account.lastUsedAt, Date.now()))}`,
                    ]
                      .filter((line) => line !== null)
                      .join("\n")}
                    action={
                      <SettingsSwitch
                        checked={account.shared}
                        label={`Share ${PROVIDER_LABELS[account.provider]} account with team`}
                        onCheckedChange={(shared) => {
                          setShared({ accountId: account._id, shared }).catch(() =>
                            toast.error("Couldn't update sharing", { id: "account-share" }),
                          );
                        }}
                      />
                    }
                  />
                </Pressable>
              ))}
              <Text className="font-instrument-sans px-4 py-3 text-xs" style={{ color: muted }}>
                Share with team: teammates can run sessions and tasks on a shared account. They can never see the credentials.
              </Text>
            </View>
          )}
        </SettingsSection>
      </ScreenContainer>
      <MenuSheet open={menuFor !== null} onOpenChange={(open) => !open && setMenuFor(null)} title={menuFor?.label ?? ""}>
        <SheetRow icon={IconPencil} title="Edit" onPress={() => menuFor && openEdit(menuFor)} />
        <SheetRow
          icon={IconTrash}
          title="Delete"
          danger
          onPress={() => {
            setDeleting(menuFor);
            setMenuFor(null);
          }}
        />
      </MenuSheet>
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title="Delete account"
        description="Delete this account? Sessions and tasks set to use it will fall back to the team credential. This cannot be undone."
        confirmLabel="Delete"
        variant="destructive"
        onConfirm={() => deleting && deleteAccount(deleting)}
      />
      <Sheet open={form !== null} onOpenChange={(open) => !open && setForm(null)}>
        <SheetContent>
          {form === null ? null : (
            <AccountForm key={form === "new" ? "new" : form.id} editing={form === "new" ? null : form} onDone={() => setForm(null)} />
          )}
        </SheetContent>
      </Sheet>
    </View>
  );
}

function AccountForm({ editing, onDone }: { editing: Editing | null; onDone: () => void }) {
  const scheme = useScheme();
  const theme = EVA_THEME[scheme];
  const upsert = useAction(api.userProviderAccountsActions.upsert);
  const [provider, setProvider] = useState<AIProvider>(editing?.provider ?? "claude");
  const [typed, setTyped] = useState<Record<string, string> | null>(null);
  const [saving, setSaving] = useState(false);
  const prefilling = editing !== null && editing.values === null && typed === null;
  const values = typed ?? editing?.values ?? {};
  const fields = PROVIDER_CREDENTIAL_FIELDS[provider];
  const canSave = fields.every((field) => !field.required || (values[field.key]?.trim().length ?? 0) > 0);
  const setValue = (key: string, value: string) => setTyped({ ...values, [key]: value });

  const save = () => {
    if (!canSave) return;
    setSaving(true);
    const credentials = fields.flatMap((field) => {
      const value = values[field.key]?.trim() ?? "";
      return value.length > 0 ? [{ key: field.key, value }] : [];
    });
    upsert({ accountId: editing?.id, provider, credentials }).then(
      () => {
        toast.success(editing ? "Account updated" : "Account added", { id: "account-upsert" });
        onDone();
      },
      () => {
        toast.error(editing ? "Couldn't update account" : "Couldn't add account", { id: "account-upsert" });
        setSaving(false);
      },
    );
  };

  return (
    <>
      <SheetHeader>
        <SheetTitle>{editing ? "Edit account" : "Add account"}</SheetTitle>
      </SheetHeader>
      <SheetBody contentContainerClassName="gap-4">
        <SettingsField label="Provider" description="Shown as your first name with this provider's icon.">
          <View className="flex-row flex-wrap gap-2">
            {ACCOUNT_PROVIDERS.map((option) => {
              const picked = provider === option;
              return (
                <Pressable
                  key={option}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: picked, disabled: editing !== null }}
                  disabled={editing !== null}
                  onPress={() => setProvider(option)}
                  className="min-h-11 flex-row items-center gap-1.5 rounded-full border px-3 active:opacity-70"
                  style={{
                    borderColor: picked ? theme.border : "transparent",
                    backgroundColor: picked ? theme.secondary : theme.muted,
                    opacity: editing !== null && !picked ? 0.6 : 1,
                  }}
                >
                  <ProviderIcon provider={option} size={14} />
                  <Text className="font-instrument-sans-medium text-xs" style={{ color: picked ? theme.foreground : theme.mutedForeground, fontWeight: "500" }}>
                    {PROVIDER_LABELS[option]}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </SettingsField>
        {prefilling ? (
          <View className="items-center py-6">
            <Spinner />
          </View>
        ) : (
          fields.map((field) => (
            <SettingsField key={field.key} label={field.label}>
              {field.multiline ? (
                <Textarea
                  accessibilityLabel={field.label}
                  placeholder={field.placeholder}
                  autoCapitalize="none"
                  autoCorrect={false}
                  value={values[field.key] ?? ""}
                  onChangeText={(value) => setValue(field.key, value)}
                  className="h-28 font-mono text-xs"
                />
              ) : (
                <Input
                  accessibilityLabel={field.label}
                  placeholder={field.placeholder}
                  autoCapitalize="none"
                  autoCorrect={false}
                  value={values[field.key] ?? ""}
                  onChangeText={(value) => setValue(field.key, value)}
                  className="font-mono text-xs"
                />
              )}
            </SettingsField>
          ))
        )}
      </SheetBody>
      <SheetFooter>
        <Button variant="outline" disabled={saving} onPress={onDone}>
          Cancel
        </Button>
        <Button loading={saving} disabled={!canSave || saving || prefilling} onPress={save}>
          {editing ? "Save" : "Add account"}
        </Button>
      </SheetFooter>
    </>
  );
}
