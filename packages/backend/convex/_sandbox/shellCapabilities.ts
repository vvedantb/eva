"use node";

import { z } from "zod";
import { VERCEL_DESKTOP_INTERNAL_PORT } from "../_sandbox_runtime/previewProxy";
import {
  CHROME_RUNTIME_LIBRARY_PACKAGES,
  PACKAGE_HELPER_SCRIPT,
  pkgInstall,
} from "../_sandbox_runtime/packageManager";
import { configuredDesktopStreamer } from "./desktopStreamer";
import type { DesktopStreamer } from "./desktopStreamer";
import { FFMPEG_INSTALL_SCRIPT } from "./ffmpegInstall";
import type { SandboxDesktop, SandboxGit, SandboxHandle } from "./provider";
import { VOXL_INSTALL_SCRIPT } from "./voxlInstall";

type ShellHandle = Pick<SandboxHandle, "exec" | "execDetached">;

export class ShellGit implements SandboxGit {
  constructor(private readonly handle: ShellHandle) {}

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

function liveProcessCheck(comm: string): string {
  return `ps -eo stat=,comm= | awk '$1 !~ /Z/ && $2 == "${comm}" { found=1 } END { exit(found ? 0 : 1) }'`;
}

const STREAMER_HEALTHY: Record<DesktopStreamer, string> = {
  novnc: [
    "ps -eo pid,stat,cmd | awk '$2 !~ /Z/ && /websockify/ { found=1 } END { exit(found ? 0 : 1) }'",
    `&& (curl -fsS http://127.0.0.1:${VERCEL_DESKTOP_INTERNAL_PORT}/vnc_lite.html >/dev/null 2>&1 || curl -fsS http://127.0.0.1:${VERCEL_DESKTOP_INTERNAL_PORT}/vnc.html >/dev/null 2>&1)`,
  ].join(" "),
  voxl: [
    liveProcessCheck("voxl"),
    `&& curl -fsS http://127.0.0.1:${VERCEL_DESKTOP_INTERNAL_PORT}/healthz >/dev/null 2>&1`,
  ].join(" "),
};

const STOP_VIEWERS = [
  "pkill -9 -f '[w]ebsockify' 2>/dev/null || true",
  "pkill -9 -x voxl 2>/dev/null || true",
  `fuser -k ${VERCEL_DESKTOP_INTERNAL_PORT}/tcp 2>/dev/null || true`,
].join("\n");

const desktopProbeSchema = z.enum(["down", "display", "novnc", "voxl"]);
type DesktopProbe = z.infer<typeof desktopProbeSchema>;

export class ShellDesktop implements SandboxDesktop {
  constructor(private readonly handle: ShellHandle) {}

  async start(): Promise<DesktopStreamer> {
    await this.handle.exec(FFMPEG_INSTALL_SCRIPT, { timeoutSeconds: 180 });

    const wanted = configuredDesktopStreamer();
    const found = await this.probe();
    if (found === wanted) return wanted;
    if (found === "down") await this.startDisplay();
    return this.startViewer(wanted);
  }

  async stop(): Promise<void> {
    await this.handle.exec(
      [
        "pkill -9 -x Xvnc 2>/dev/null || true",
        "pkill -9 -x x0vncserver 2>/dev/null || true",
        STOP_VIEWERS,
        "fuser -k 5901/tcp 2>/dev/null || true",
        "pkill -f '[X]vfb :0' 2>/dev/null || true",
      ].join("\n"),
      { timeoutSeconds: 30 },
    );
  }

  private async probe(): Promise<DesktopProbe> {
    const result = await this.handle.exec(
      [
        `${liveProcessCheck("Xvnc")} && xprop -display :1 -root >/dev/null 2>&1 || { echo down; exit 0; }`,
        `if ${STREAMER_HEALTHY.voxl}; then echo voxl`,
        `elif ${STREAMER_HEALTHY.novnc}; then echo novnc`,
        "else echo display; fi",
      ].join("\n"),
      { timeoutSeconds: 15 },
    );
    const parsed = desktopProbeSchema.safeParse(
      result.output.trim().split("\n").pop()?.trim(),
    );
    return parsed.success ? parsed.data : "down";
  }

  private async startDisplay(): Promise<void> {
    await this.handle.exec(
      [
        PACKAGE_HELPER_SCRIPT,
        'NOVNC_DIR=""',
        "if [ -d /opt/novnc ]; then NOVNC_DIR=/opt/novnc; elif [ -d /opt/noVNC ]; then NOVNC_DIR=/opt/noVNC; fi",
        "INSTALLED=0",
        'if command -v Xvnc >/dev/null 2>&1 && command -v websockify >/dev/null 2>&1 && [ -n "$NOVNC_DIR" ]; then INSTALLED=1; fi',
        'if [ "$INSTALLED" != "1" ]; then',
        `  ${pkgInstall("vnc-server", "vnc-common", "python3", "python3-pip", "x11-utils", "x11-xserver-utils", "xterm", "dbus-x11", "procps", "psmisc", "git")} || true`,
        `  ${pkgInstall(...CHROME_RUNTIME_LIBRARY_PACKAGES)} || true`,
        "  sudo python3 -m pip install --break-system-packages websockify >/tmp/websockify-pip.log 2>&1 || python3 -m pip install --user websockify >/tmp/websockify-pip.log 2>&1",
        "  command -v websockify >/dev/null 2>&1 || sudo ln -sf $(python3 -m site --user-base)/bin/websockify /usr/local/bin/websockify || true",
        '  if [ -z "$NOVNC_DIR" ]; then sudo git clone --depth 1 https://github.com/novnc/noVNC.git /opt/novnc >/tmp/novnc-git.log 2>&1; NOVNC_DIR=/opt/novnc; fi',
        "fi",
        "eva_pkg_install_chrome || true",
        "mkdir -p /home/eva/.vnc /tmp",
        "sudo mkdir -p /tmp/.X11-unix && sudo chmod 1777 /tmp/.X11-unix",
        "pkill -9 -x Xvnc 2>/dev/null || true",
        "pkill -9 -x x0vncserver 2>/dev/null || true",
        STOP_VIEWERS,
        "fuser -k 5901/tcp 2>/dev/null || true",
        "rm -f /tmp/.X1-lock /tmp/.X11-unix/X1 2>/dev/null || true",
        "sleep 1",
      ].join("\n"),
      { timeoutSeconds: 240 },
    );

    await this.handle.execDetached(
      "rm -f /tmp/.X1-lock /tmp/.X11-unix/X1 2>/dev/null || true; Xvnc :1 -geometry ${VNC_RESOLUTION:-1920x1080} -depth 24 -SecurityTypes None -AlwaysShared=1 >/tmp/xvnc.log 2>&1",
    );

    await this.handle.exec(
      [
        "for i in $(seq 1 30); do xprop -display :1 -root >/dev/null 2>&1 && break; sleep 0.5; done",
        "xprop -display :1 -root >/dev/null 2>&1",
        "command -v xsetroot >/dev/null 2>&1 && DISPLAY=:1 xsetroot -solid '#1a1a1a' || true",
      ].join("\n"),
      { timeoutSeconds: 60 },
    );
  }

  private async startViewer(wanted: DesktopStreamer): Promise<DesktopStreamer> {
    await this.handle.exec(STOP_VIEWERS, { timeoutSeconds: 15 });

    if (wanted === "voxl") {
      const install = await this.handle.exec(VOXL_INSTALL_SCRIPT, {
        timeoutSeconds: 180,
      });
      if (install.exitCode === 0) {
        await this.handle.execDetached(
          [
            `DISPLAY=:1 exec /usr/local/bin/voxl --addr=127.0.0.1 --port=${VERCEL_DESKTOP_INTERNAL_PORT}`,
            "--enable-basic-auth=false --allowed-hosts='*' --allowed-origins='*'",
            "--audio-enabled=false --microphone-enabled=false --file-transfers=none",
            ">/tmp/voxl.log 2>&1",
          ].join(" "),
        );
        if (await this.waitHealthy("voxl")) return "voxl";
      }
      console.warn(
        `[desktop] voxl unavailable, falling back to noVNC: ${install.output.slice(-500)}`,
      );
      await this.handle.exec(STOP_VIEWERS, { timeoutSeconds: 15 });
    }

    await this.handle.execDetached(
      [
        'NOVNC_DIR=""; if [ -d /opt/novnc ]; then NOVNC_DIR=/opt/novnc; elif [ -d /opt/noVNC ]; then NOVNC_DIR=/opt/noVNC; fi',
        'WEBSOCKIFY_BIN="$(command -v websockify || echo "$(python3 -m site --user-base)/bin/websockify")"',
        `exec "$WEBSOCKIFY_BIN" --web="$NOVNC_DIR" 127.0.0.1:${VERCEL_DESKTOP_INTERNAL_PORT} 127.0.0.1:5901 >/tmp/novnc.log 2>&1`,
      ].join("; "),
    );
    if (!(await this.waitHealthy("novnc"))) {
      throw new Error("desktop start: websockify/noVNC not healthy");
    }
    return "novnc";
  }

  private async waitHealthy(streamer: DesktopStreamer): Promise<boolean> {
    const result = await this.handle.exec(
      [
        "for i in $(seq 1 30); do",
        `  if ${STREAMER_HEALTHY[streamer]}; then exit 0; fi`,
        "  sleep 0.5",
        "done",
        `echo "desktop start: ${streamer} not healthy" >&2`,
        `tail -40 ${streamer === "voxl" ? "/tmp/voxl.log" : "/tmp/novnc.log"} >&2 || true`,
        "tail -20 /tmp/xvnc.log >&2 || true",
        "exit 1",
      ].join("\n"),
      { timeoutSeconds: 60 },
    );
    if (result.exitCode !== 0) console.warn(result.output.slice(-1500));
    return result.exitCode === 0;
  }
}
