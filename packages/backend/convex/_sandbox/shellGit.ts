import type { SandboxGit, SandboxHandle } from "./provider";

/** Git over plain shell commands, for any provider. */
export class ShellGit implements SandboxGit {
  constructor(private readonly handle: SandboxHandle) {}

  private async sh(cmd: string): Promise<string> {
    const result = await this.handle.exec(cmd);
    if (result.exitCode !== 0) {
      throw new Error(
        `git shell failed (exit ${result.exitCode}): ${cmd}\n${result.output.slice(-2000)}`,
      );
    }
    return result.output;
  }

  async branches(workspaceDir: string): Promise<{ branches: string[] }> {
    const out = await this.sh(
      `cd ${workspaceDir} && git branch --format='%(refname:short)'`,
    );
    const branches = out
      .split("\n")
      .map((b) => b.trim())
      .filter((b) => b.length > 0);
    return { branches };
  }

  async clone(
    url: string,
    dest: string,
    authUser: string,
    authToken: string,
  ): Promise<void> {
    const authed = url.startsWith("https://")
      ? url.replace("https://", `https://${authUser}:${authToken}@`)
      : url;
    await this.sh(`git clone ${authed} ${dest}`);
  }

  async checkoutBranch(
    workspaceDir: string,
    branchName: string,
  ): Promise<void> {
    await this.sh(`cd ${workspaceDir} && git checkout ${branchName}`);
  }
}
