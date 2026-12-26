import type { api, Id } from "@eva/backend";
import { CONVEX_ENVIRONMENTS, useConvexDeploymentPicker, type ConvexEnvironment } from "@eva/shared/convexDeployments";
import { SettingsField } from "@vvedantb/native-ui/layout";
import { CenteredSpinner, SheetRow } from "@vvedantb/native-ui/primitives";
import { toast } from "@vvedantb/native-ui/toast";
import { IconCircleOff, IconDatabase } from "@tabler/icons-react-native";
import type { FunctionReturnType } from "convex/server";
import { useState } from "react";
import { View } from "react-native";
import { FooterSheet } from "@/chat/ComposerFooter";
import { FieldRow } from "@/ui/FieldRows";

type Picked = NonNullable<FunctionReturnType<typeof api.convexDeployments.forRepo>>["picked"];

/** As the web `ConvexDeploymentFields`: one row per environment; owners pick from a sheet. */
export function ConvexDeploymentRows({
  repoId,
  canManage,
  picked,
}: {
  repoId: Id<"githubRepos">;
  canManage: boolean;
  picked: Picked;
}) {
  const { state, saving, load, pick } = useConvexDeploymentPicker(repoId, (message) =>
    toast.error(message, { id: "convex-deployments" }),
  );
  const [open, setOpen] = useState<ConvexEnvironment | null>(null);
  const choose = (environment: ConvexEnvironment, name: string | null) => {
    setOpen(null);
    if (name !== (picked[environment]?.name ?? null)) pick(environment, name);
  };
  return (
    <>
      {CONVEX_ENVIRONMENTS.map(({ id, label }) => {
        const current = picked[id];
        return (
          <View key={id} className="pb-3">
            <SettingsField label={`Convex · ${label}`}>
              <FieldRow
                label={`Convex ${label}`}
                value={saving === id ? "Saving…" : (current?.label ?? "None")}
                onPress={
                  canManage && saving === null
                    ? () => {
                        load();
                        setOpen(id);
                      }
                    : undefined
                }
              />
            </SettingsField>
            <FooterSheet open={open === id} onOpenChange={(next) => !next && setOpen(null)} title={`Convex · ${label}`}>
              <SheetRow icon={IconCircleOff} title="None" active={!current} onPress={() => choose(id, null)} />
              {state.kind === "loading" ? <CenteredSpinner label="Loading deployments" /> : null}
              {state.kind === "ready"
                ? state.options.map((option) => (
                    <SheetRow
                      key={option.name}
                      icon={IconDatabase}
                      title={option.label}
                      active={option.name === current?.name}
                      onPress={() => choose(id, option.name)}
                    />
                  ))
                : null}
            </FooterSheet>
          </View>
        );
      })}
    </>
  );
}
