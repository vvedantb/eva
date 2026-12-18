export type RepoGroupMember = {
  id: string;
  owner: string;
  name: string;
};

export function validateRepoGroupMembers(
  primary: RepoGroupMember,
  linked: ReadonlyArray<RepoGroupMember>,
): string | null {
  if (linked.length === 0) {
    return "Select at least one linked repository";
  }

  const seenIds = new Set<string>([primary.id]);
  const seenNames = new Set<string>([primary.name]);
  const seenSlugs = new Set<string>([`${primary.owner}/${primary.name}`]);

  for (const repo of linked) {
    if (repo.id === primary.id) {
      return "The primary repository cannot also be a linked repository";
    }
    if (seenIds.has(repo.id)) {
      return `Repository ${repo.owner}/${repo.name} is listed twice`;
    }
    const slug = `${repo.owner}/${repo.name}`;
    if (seenSlugs.has(slug)) {
      return `Repository ${slug} is already in this group — a linked repository is always the whole checkout`;
    }
    if (seenNames.has(repo.name)) {
      return `Two repositories are both named "${repo.name}" and would share one workspace folder`;
    }
    seenIds.add(repo.id);
    seenNames.add(repo.name);
    seenSlugs.add(slug);
  }

  return null;
}
