import type { api } from "@eva/backend";
import type { FunctionReturnType } from "convex/server";
import { useRepo } from "@/lib/contexts/RepoContext";

type Repo = NonNullable<
  FunctionReturnType<typeof api.githubRepos.getByOwnerAndName>
>;

export type EvaConfig = NonNullable<Repo["evaConfig"]>;

export function EvaConfigError({ error }: { error: string }) {
  return (
    <pre className="whitespace-pre-wrap wrap-break-word rounded-control bg-destructive/10 px-3 py-2 font-mono text-xs leading-relaxed text-destructive">
      {error}
    </pre>
  );
}

export function EvaConfigManagedNote({ evaConfig }: { evaConfig: EvaConfig }) {
  const { owner, name } = useRepo();
  const fileUrl = `https://github.com/${owner}/${name}/blob/${evaConfig.ref}/.eva/config.json`;

  return (
    <div className="grid gap-2">
      <p className="text-xs text-muted-foreground">
        Managed by{" "}
        <a
          href={fileUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="font-mono text-primary hover:underline"
        >
          .eva/config.json
        </a>{" "}
        on <code>{evaConfig.ref}</code>.{" "}
        {evaConfig.appListed === false
          ? "This app is not in the file yet. Add it to set its commands."
          : "Edit the file to change this app's commands."}
      </p>
      {evaConfig.error ? <EvaConfigError error={evaConfig.error} /> : null}
    </div>
  );
}
