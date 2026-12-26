import type { api, Id } from "@eva/backend";
import type { FunctionReturnType } from "convex/server";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  SettingsField,
  toast,
} from "@vvedantb/ui";
import {
  CONVEX_ENVIRONMENTS,
  useConvexDeploymentPicker,
} from "@eva/shared/convexDeployments";
import { ConvexLogo } from "@/lib/components/ui/providerLogos";

type Picked = NonNullable<
  FunctionReturnType<typeof api.convexDeployments.forRepo>
>["picked"];

const NONE = "none";

export function ConvexDeploymentFields({
  repoId,
  canManage,
  picked,
}: {
  repoId: Id<"githubRepos">;
  canManage: boolean;
  picked: Picked;
}) {
  const { state, saving, load, pick } = useConvexDeploymentPicker(
    repoId,
    (message) => toast.error(message, { id: "convex-deployments" }),
  );
  return CONVEX_ENVIRONMENTS.map(({ id, label }) => {
    const current = picked[id];
    const listed = state.kind === "ready" ? state.options : [];
    const options =
      current && !listed.some((option) => option.name === current.name)
        ? [current, ...listed]
        : listed;
    return (
      <SettingsField
        key={id}
        htmlFor={`convex-${id}`}
        label={
          <span className="flex items-center gap-2">
            <ConvexLogo size={16} className="shrink-0" />
            Convex · {label}
          </span>
        }
      >
        <Select
          value={current?.name ?? NONE}
          disabled={!canManage || saving !== null}
          onOpenChange={(open) => {
            if (open) load();
          }}
          onValueChange={(name) => pick(id, name === NONE ? null : name)}
        >
          <SelectTrigger id={`convex-${id}`} className="h-9">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NONE}>None</SelectItem>
            {options.map((option) => (
              <SelectItem key={option.name} value={option.name}>
                {option.label}
              </SelectItem>
            ))}
            {state.kind === "loading" ? (
              <SelectItem value="loading" disabled>
                Loading…
              </SelectItem>
            ) : null}
          </SelectContent>
        </Select>
      </SettingsField>
    );
  });
}
