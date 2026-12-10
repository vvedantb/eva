import { api } from "@eva/backend";
import { Button } from "@vvedantb/native-ui/button";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@vvedantb/native-ui/primitives";
import { toast } from "@vvedantb/native-ui/toast";
import { useAction } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useState } from "react";
import { CodebaseCheckList } from "@/settings/CodebaseCheckList";

export type NewApp = FunctionReturnType<typeof api.github.syncRepos>["newApps"][number];

const appKey = (app: NewApp) => `${app.owner}/${app.name}:${app.path}`;

/**
 * The web "New apps found": shown after Sync Repos finds monorepo apps Eva
 * has never seen. Ticked apps are added; unticked ones are added hidden, so
 * sync does not offer them again. Later closes it and changes nothing.
 */
export function NewAppsSheet({ apps, onClose }: { apps: ReadonlyArray<NewApp>; onClose: () => void }) {
  const importDetectedApps = useAction(api.github.importDetectedApps);
  const [skipped, setSkipped] = useState<ReadonlySet<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const codebases = new Map<string, NewApp[]>();
  for (const app of apps) {
    const key = `${app.owner}/${app.name}`;
    codebases.set(key, [...(codebases.get(key) ?? []), app]);
  }
  const toggle = (key: string, add: boolean) => {
    const next = new Set(skipped);
    if (add) next.delete(key);
    else next.add(key);
    setSkipped(next);
  };
  const save = async () => {
    setSaving(true);
    for (const group of codebases.values()) {
      const [first] = group;
      if (!first) continue;
      const saved = await importDetectedApps({
        owner: first.owner,
        name: first.name,
        installationId: first.installationId,
        teamId: first.teamId,
        apps: group.map((app) => ({ path: app.path, add: !skipped.has(appKey(app)) })),
      }).then(
        () => true,
        (error: Error) => {
          toast.error(error.message || "Couldn't save apps", { id: "new-apps" });
          return false;
        },
      );
      if (!saved) {
        setSaving(false);
        return;
      }
    }
    setSaving(false);
    onClose();
  };
  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent>
        <SheetHeader>
          <SheetTitle>New apps found</SheetTitle>
          <SheetDescription>Unticked apps are hidden. Show them again from Visible Codebases.</SheetDescription>
        </SheetHeader>
        <SheetBody>
          <CodebaseCheckList
            items={apps.map((app) => ({
              key: appKey(app),
              codebase: `${app.owner}/${app.name}`,
              label: app.appName,
              checked: !skipped.has(appKey(app)),
            }))}
            onCheckedChange={(item, checked) => toggle(item.key, checked)}
          />
        </SheetBody>
        <SheetFooter>
          <Button variant="outline" disabled={saving} onPress={onClose}>
            Later
          </Button>
          <Button loading={saving} disabled={saving} onPress={() => void save()}>
            Save
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
