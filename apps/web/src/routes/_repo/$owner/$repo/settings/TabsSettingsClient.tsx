import { useState } from "react";
import { useQuery, useMutation } from "convex/react";
import { api } from "@eva/backend";
import {
  Button,
  Input,
  toast,
  SettingsField,
  SettingsSection,
  SettingsEmptyState,
  ListEnter,
  CenteredSpinner,
} from "@vvedantb/ui";
import { useRepo } from "@/lib/contexts/RepoContext";
import { SettingsPage } from "@/lib/components/settings/SettingsPage";
import {
  appTabNameError,
  parseAppTabPort,
  slugifyAppTabName,
} from "@eva/shared/appTabSlug";
import {
  DEFAULT_APP_TAB_ICON,
  type AppTabIconName,
} from "@eva/shared/appTabIcons";
import { AppTabIconPicker } from "@/lib/components/appTabs/AppTabIconPicker";
import { CustomTabRow } from "./_components/CustomTabRow";
import { IconLayoutNavbar } from "@vvedantb/ui/icons";

export function TabsSettingsClient() {
  const { repoId } = useRepo();
  const tabs = useQuery(api.appTabs.list, { repoId });
  const create = useMutation(api.appTabs.create);

  const [name, setName] = useState("");
  const [icon, setIcon] = useState<AppTabIconName>(DEFAULT_APP_TAB_ICON);
  const [port, setPort] = useState("");
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isAdding, setIsAdding] = useState(false);

  const takenSlugs = (() => {
    const set = new Set<string>();
    for (const tab of tabs ?? []) {
      set.add(slugifyAppTabName(tab.name));
    }
    return set;
  })();

  const parsedPort = parseAppTabPort(port);
  const validationError = appTabNameError(name, takenSlugs);
  const slug = slugifyAppTabName(name);
  const canAdd =
    !isAdding &&
    name.trim() !== "" &&
    parsedPort !== null &&
    validationError === null;

  async function handleAdd() {
    if (!canAdd || parsedPort === null) return;
    setSubmitError(null);
    setIsAdding(true);
    try {
      await create({
        repoId,
        name: name.trim(),
        icon,
        port: parsedPort,
        enabled: true,
      });
      setName("");
      setIcon(DEFAULT_APP_TAB_ICON);
      setPort("");
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : "Failed to add tab");
      toast.error("Couldn't add tab", { id: "app-tab-create" });
    }
    setIsAdding(false);
  }

  const formError = validationError ?? submitError;

  return (
    <SettingsPage title="Tabs">
      <SettingsSection
        title="Add a tab"
        footer={
          <Button
            size="sm"
            variant="secondary"
            disabled={!canAdd}
            onClick={handleAdd}
          >
            Add
          </Button>
        }
      >
        <div className="grid gap-5 sm:grid-cols-[auto_1fr_6rem]">
          <SettingsField label="Icon">
            <AppTabIconPicker
              value={icon}
              onChange={setIcon}
              disabled={isAdding}
              className="size-9"
            />
          </SettingsField>
          <SettingsField label="Name">
            <Input
              value={name}
              readOnly={isAdding}
              onChange={(e) => {
                setName(e.target.value);
                setSubmitError(null);
              }}
              className="h-9"
              placeholder="Supabase"
            />
          </SettingsField>
          <SettingsField label="Port">
            <Input
              type="number"
              value={port}
              readOnly={isAdding}
              onChange={(e) => setPort(e.target.value)}
              className="h-9"
              placeholder="53432"
            />
          </SettingsField>
        </div>
        {slug && !validationError ? (
          <p className="mt-4 text-xs text-muted-foreground">
            Slug: <code>{slug}</code>
          </p>
        ) : null}
        {formError ? (
          <p className="mt-4 text-xs text-destructive">{formError}</p>
        ) : null}
      </SettingsSection>

      <SettingsSection title="Custom tabs" bodyVariant="list">
        {tabs === undefined ? (
          <CenteredSpinner label="Loading tabs" />
        ) : tabs.length > 0 ? (
          <div className="divide-y divide-border/50">
            {tabs.map((tab, index) => (
              <ListEnter key={tab._id} index={index}>
                <CustomTabRow tab={tab} takenSlugs={takenSlugs} />
              </ListEnter>
            ))}
          </div>
        ) : (
          <SettingsEmptyState
            icon={IconLayoutNavbar}
            title="No custom tabs yet"
          />
        )}
      </SettingsSection>
    </SettingsPage>
  );
}
