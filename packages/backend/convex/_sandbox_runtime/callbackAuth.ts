export function streamingHeartbeatHmacMessage(entityId: string): string {
  return "streaming-heartbeat:" + entityId;
}

export function previewActivityHmacMessage(sandboxId: string): string {
  return "preview-activity:" + sandboxId;
}
