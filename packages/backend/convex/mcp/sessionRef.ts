const PR_URL_PATTERN =
  /^(?:https?:\/\/)?(?:www\.)?github\.com\/([^/\s]+)\/([^/\s]+)\/pull\/(\d+)(?:[/?#].*)?$/i;

export function canonicalPrUrl(input: string): string | null {
  const match = PR_URL_PATTERN.exec(input.trim());
  if (!match) return null;
  const [, owner, repo, number] = match;
  if (owner === undefined || repo === undefined || number === undefined) {
    return null;
  }
  return `https://github.com/${owner}/${repo}/pull/${Number(number)}`;
}
