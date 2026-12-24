export const PRD_UPLOAD_EXTENSIONS: readonly string[] = [".md", ".txt"];

export function prdTitleFromFileName(fileName: string): string {
  return fileName.replace(/\.[^/.]+$/, "") || "Untitled";
}

export function prdTitleFromContent(content: string): string {
  const firstLine = content
    .split("\n")
    .map((line) => line.trim())
    .find((line) => line.length > 0);
  if (!firstLine) return "Uploaded PRD";
  return firstLine.replace(/^#+\s*/, "").slice(0, 80) || "Uploaded PRD";
}
