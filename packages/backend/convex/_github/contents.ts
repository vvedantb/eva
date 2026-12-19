import { z } from "zod";
import type { getInstallationOctokit } from "../githubAuth";
import {
  decodeGitHubContent,
  decodeGitHubContentBytes,
  githubContentContainsNul,
} from "../_repoSkills/decodeGitHubContent";

type InstallationOctokit = Awaited<ReturnType<typeof getInstallationOctokit>>;

export type BlobResult = {
  contents: string | null;
  skipped: null | "too-large" | "binary";
};

const fileContentsSchema = z.object({
  type: z.literal("file"),
  encoding: z.string(),
  content: z.string(),
  size: z.number(),
});

const requestErrorSchema = z.object({ status: z.number() });

type FileAtRefArgs = {
  owner: string;
  name: string;
  path: string;
  ref: string;
  maxBytes: number;
};

type FetchedFile =
  | { kind: "missing" }
  | { kind: "too-large" }
  | { kind: "file"; bytes: Uint8Array; base64: string };

async function fetchFileAtRef(
  octokit: InstallationOctokit,
  args: FileAtRefArgs,
): Promise<FetchedFile> {
  let file: z.infer<typeof fileContentsSchema>;
  try {
    const res = await octokit.rest.repos.getContent({
      owner: args.owner,
      repo: args.name,
      path: args.path,
      ref: args.ref,
    });
    const parsed = fileContentsSchema.safeParse(res.data);
    if (!parsed.success) return { kind: "missing" };
    file = parsed.data;
  } catch (error) {
    const parsed = requestErrorSchema.safeParse(error);
    if (parsed.success && parsed.data.status === 404) return { kind: "missing" };
    if (parsed.success && parsed.data.status === 403) {
      return { kind: "too-large" };
    }
    throw error;
  }
  if (file.size > args.maxBytes) return { kind: "too-large" };
  return {
    kind: "file",
    bytes: decodeGitHubContentBytes(file.content),
    base64: file.content,
  };
}

export async function readFileAtRef(
  octokit: InstallationOctokit,
  args: FileAtRefArgs,
): Promise<BlobResult> {
  const file = await fetchFileAtRef(octokit, args);
  if (file.kind === "missing") return { contents: null, skipped: null };
  if (file.kind === "too-large") {
    return { contents: null, skipped: "too-large" };
  }
  if (githubContentContainsNul(file.bytes)) {
    return { contents: null, skipped: "binary" };
  }
  return { contents: decodeGitHubContent(file.base64), skipped: null };
}

/** Raw bytes of a file at `ref`, or null when it is missing or over `maxBytes`. */
export async function readFileBytesAtRef(
  octokit: InstallationOctokit,
  args: FileAtRefArgs,
): Promise<Uint8Array | null> {
  const file = await fetchFileAtRef(octokit, args);
  return file.kind === "file" ? file.bytes : null;
}
