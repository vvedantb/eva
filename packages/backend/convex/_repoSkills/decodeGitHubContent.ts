import { base64ToBytes } from "@vvedantb/server";

export function decodeGitHubContentBytes(content: string): Uint8Array {
  return base64ToBytes(content);
}

export function githubContentContainsNul(bytes: Uint8Array): boolean {
  return bytes.includes(0);
}

export function decodeGitHubContent(content: string): string {
  return new TextDecoder("utf-8").decode(decodeGitHubContentBytes(content));
}
