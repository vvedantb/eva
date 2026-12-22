import type { FileOptions } from "@pierre/diffs/react";
import type { ThemeTypes } from "@pierre/diffs";
import { File } from "@pierre/diffs/react";
import { DIFF_THEMES } from "@/lib/components/sandbox/diffWorkerPool";

export interface SandboxFileSurfaceProps {
  name: string;
  contents: string;
  cacheKey: string;
  wrap: boolean;
  resolvedTheme: ThemeTypes;
}

export function sandboxFileOptions({
  wrap,
  resolvedTheme,
}: Pick<
  SandboxFileSurfaceProps,
  "wrap" | "resolvedTheme"
>): FileOptions<undefined, undefined> {
  return {
    disableFileHeader: true,
    theme: DIFF_THEMES,
    themeType: resolvedTheme,
    overflow: wrap ? "wrap" : "scroll",
  };
}

export function SandboxFileCode({
  name,
  contents,
  cacheKey,
  wrap,
  resolvedTheme,
}: SandboxFileSurfaceProps) {
  return (
    <File
      file={{ name, contents, cacheKey }}
      options={sandboxFileOptions({ wrap, resolvedTheme })}
      className="min-h-full text-xs"
    />
  );
}
