export function openArtifactInNewTab(artifactId: string) {
  window.open(`/artifacts/${artifactId}`, "_blank", "noopener");
}
