import { quote } from "shell-quote";

export function gitRemoteAuthPrefix(
  workspaceDir: string,
  repoUrl: string,
): string {
  return (
    `cd ${workspaceDir} && ` +
    `git config --unset-all http.https://github.com/.extraheader 2>/dev/null; ` +
    `git remote set-url origin ${quote([repoUrl])} && ` +
    `GIT_TERMINAL_PROMPT=0`
  );
}
