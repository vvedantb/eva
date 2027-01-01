import {
  CONTEXT_COMPACTED_LABEL,
  compactionTokenChange,
} from "@eva/shared/contextCompaction";
import { callbackState as S } from "../runtime/state.js";
import { mergeClaudeRateLimitEvent } from "../runtime/usageLimits.js";
import type { CanonicalEvent, JsonObject, JsonValue } from "../types.js";
import { isJsonObject, log, trimmedString } from "../utils.js";

const COMPACTING_LABEL = "Compacting context...";

const loggedUnknownKinds = new Set<string>();

const knownBackgroundTaskIds = new Set<string>();

function readCompactionChange(metadata: JsonValue): string | undefined {
  if (!isJsonObject(metadata)) return undefined;
  const { pre_tokens: before, post_tokens: after } = metadata;
  if (typeof before !== "number" || typeof after !== "number") return undefined;
  return compactionTokenChange(before, after);
}

function readStringArray(value: JsonValue): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const item of value) {
    const s = trimmedString(item);
    if (s) out.push(s);
  }
  return out;
}

function pushNoticeStep(label: string, detail?: string): CanonicalEvent[] {
  return [
    {
      kind: "push_step",
      step: {
        type: "notice",
        label,
        detail,
        status: "complete",
      },
    },
  ];
}

function completeActiveStatusStep(): void {
  for (let i = S.accumulatedSteps.length - 1; i >= 0; i--) {
    const step = S.accumulatedSteps[i];
    if (step.type === "status" && step.status === "active") {
      step.status = "complete";
      return;
    }
  }
}

function continueRepeatedCompactingStep(): boolean {
  const last = S.accumulatedSteps.at(-1);
  if (last?.type !== "status" || last.label !== COMPACTING_LABEL) return false;
  last.status = "active";
  last.durationMs = undefined;
  return true;
}

function patchStepDetailByToolUseId(toolUseId: string, detail: string): void {
  for (let i = S.accumulatedSteps.length - 1; i >= 0; i--) {
    const step = S.accumulatedSteps[i];
    if (step.toolUseId === toolUseId && step.status === "active") {
      step.detail = detail;
      return;
    }
  }
  const last = S.accumulatedSteps[S.accumulatedSteps.length - 1];
  if (last?.status === "active") {
    last.detail = detail;
  }
}

function patchStepsWithSummary(toolUseIds: string[], summary: string): void {
  const idSet = new Set(toolUseIds);
  for (const step of S.accumulatedSteps) {
    if (step.toolUseId && idSet.has(step.toolUseId)) {
      step.detail = summary;
    }
  }
}

function appendHookDetail(hookId: string, detail: string): void {
  for (let i = S.accumulatedSteps.length - 1; i >= 0; i--) {
    const step = S.accumulatedSteps[i];
    if (step.type === "hook" && step.toolUseId === hookId) {
      const trimmed = detail.trim();
      if (!trimmed) return;
      step.detail = step.detail ? `${step.detail}\n${trimmed}` : trimmed;
      return;
    }
  }
}

function readFileNamesFromPersisted(event: JsonObject): string {
  const filesField = event.files;
  if (!Array.isArray(filesField)) return "";
  const names: string[] = [];
  for (const entry of filesField) {
    if (!isJsonObject(entry)) {
      continue;
    }
    const filename = trimmedString(entry.filename);
    if (filename) names.push(filename);
  }
  return names.join(", ");
}

function readBackgroundTaskIds(event: JsonObject): string[] {
  const tasksField = event.tasks;
  if (!Array.isArray(tasksField)) return [];
  const ids: string[] = [];
  for (const task of tasksField) {
    if (!isJsonObject(task)) {
      continue;
    }
    const taskId = trimmedString(task.task_id);
    if (taskId) ids.push(taskId);
  }
  return ids;
}

function readBackgroundTaskDescriptions(
  event: JsonObject,
): Map<string, string> {
  const tasksField = event.tasks;
  const descriptions = new Map<string, string>();
  if (!Array.isArray(tasksField)) return descriptions;
  for (const task of tasksField) {
    if (!isJsonObject(task)) {
      continue;
    }
    const taskId = trimmedString(task.task_id);
    const description = trimmedString(task.description);
    if (taskId && description) {
      descriptions.set(taskId, description);
    }
  }
  return descriptions;
}

function diffNewBackgroundTaskIds(taskIds: string[]): string[] {
  const newly: string[] = [];
  for (const id of taskIds) {
    if (!knownBackgroundTaskIds.has(id)) {
      newly.push(id);
    }
  }
  for (const id of taskIds) {
    knownBackgroundTaskIds.add(id);
  }
  return newly;
}

function logUnknownSdkKind(kind: string): void {
  if (loggedUnknownKinds.has(kind)) return;
  loggedUnknownKinds.add(kind);
  log("unhandled sdk kind: " + kind);
}

function parseModelReroute(event: JsonObject): CanonicalEvent[] | null {
  const subtype = trimmedString(event.subtype);
  if (subtype === "model_reroute" || subtype === "model_fallback") {
    const reason =
      trimmedString(event.reason) ??
      trimmedString(event.message) ??
      trimmedString(event.content);
    return pushNoticeStep("Model rerouted", reason);
  }
  if (subtype === "model_refusal_fallback") {
    return pushNoticeStep(
      "Request declined, model changed",
      trimmedString(event.content),
    );
  }
  if (subtype === "model_refusal_no_fallback") {
    return pushNoticeStep("Request declined", trimmedString(event.content));
  }
  if (subtype === "informational") {
    const content = trimmedString(event.content);
    if (
      content &&
      (content.toLowerCase().includes("rerouted") ||
        content.toLowerCase().includes("fallback model"))
    ) {
      return pushNoticeStep("Model rerouted", content);
    }
  }
  return null;
}

function isTaskSystemSubtype(subtype: string): boolean {
  return (
    subtype === "task_started" ||
    subtype === "task_updated" ||
    subtype === "task_notification" ||
    subtype === "task_progress"
  );
}

export function consumesClaudeSdkTaxonomyMessage(event: JsonObject): boolean {
  const messageType =
    typeof event.type === "string" ? event.type.trim() : undefined;
  if (!messageType) return false;
  if (
    messageType === "tool_progress" ||
    messageType === "tool_use_summary" ||
    messageType === "auth_status" ||
    messageType === "rate_limit_event"
  ) {
    return true;
  }
  if (messageType !== "system") return false;
  const subtype =
    typeof event.subtype === "string" ? event.subtype.trim() : undefined;
  if (!subtype || subtype === "init" || isTaskSystemSubtype(subtype)) {
    return false;
  }
  return true;
}

export function parseClaudeSdkTaxonomy(event: JsonObject): CanonicalEvent[] {
  const messageType = trimmedString(event.type);
  if (!messageType) return [];

  if (
    messageType !== "system" &&
    messageType !== "tool_progress" &&
    messageType !== "tool_use_summary" &&
    messageType !== "auth_status" &&
    messageType !== "rate_limit_event"
  ) {
    return [];
  }

  if (messageType === "rate_limit_event") {
    mergeClaudeRateLimitEvent(event);
    return [];
  }

  if (messageType === "auth_status") {
    return [];
  }

  if (messageType === "tool_progress") {
    completeActiveStatusStep();
    const toolUseId = trimmedString(event.tool_use_id);
    const elapsed = event.elapsed_time_seconds;
    if (toolUseId && typeof elapsed === "number" && Number.isFinite(elapsed)) {
      const seconds = Math.max(0, Math.floor(elapsed));
      patchStepDetailByToolUseId(toolUseId, `${seconds}s elapsed`);
    }
    return [];
  }

  if (messageType === "tool_use_summary") {
    completeActiveStatusStep();
    const summary = trimmedString(event.summary);
    const ids = readStringArray(event.preceding_tool_use_ids);
    if (summary && ids.length > 0) {
      patchStepsWithSummary(ids, summary);
    }
    return [];
  }

  const subtype = trimmedString(event.subtype);
  if (!subtype) {
    logUnknownSdkKind(`${messageType}:?`);
    return [];
  }

  if (subtype === "thinking_tokens") {
    return [];
  }

  if (subtype === "status") {
    if (event.status === "compacting") {
      if (continueRepeatedCompactingStep()) return [];
      return [
        { kind: "mark_last_complete" },
        {
          kind: "push_step",
          step: {
            type: "status",
            label: COMPACTING_LABEL,
            status: "active",
          },
        },
      ];
    }
    return [];
  }

  completeActiveStatusStep();

  if (subtype === "compact_boundary") {
    return pushNoticeStep(CONTEXT_COMPACTED_LABEL, readCompactionChange(event.compact_metadata));
  }

  if (subtype === "files_persisted") {
    const names = readFileNamesFromPersisted(event);
    return pushNoticeStep(
      "Files persisted",
      names.length > 0 ? names : undefined,
    );
  }

  if (subtype === "hook_started") {
    const hookId = trimmedString(event.hook_id);
    const hookName = trimmedString(event.hook_name) ?? "Hook";
    if (!hookId) return [];
    return [
      { kind: "mark_last_complete" },
      {
        kind: "push_step",
        step: {
          type: "hook",
          label: hookName,
          toolUseId: hookId,
          status: "active",
        },
        trackingId: hookId,
      },
    ];
  }

  if (subtype === "hook_progress") {
    const hookId = trimmedString(event.hook_id);
    const output =
      trimmedString(event.output) ??
      trimmedString(event.stdout) ??
      trimmedString(event.stderr);
    if (hookId && output) {
      appendHookDetail(hookId, output);
    }
    return [];
  }

  if (subtype === "hook_response") {
    const hookId = trimmedString(event.hook_id);
    if (!hookId) return [];
    return [{ kind: "complete_tool", trackingId: hookId }];
  }

  if (subtype === "background_tasks_changed") {
    const taskIds = readBackgroundTaskIds(event);
    const descriptions = readBackgroundTaskDescriptions(event);
    const newly = diffNewBackgroundTaskIds(taskIds);
    const events: CanonicalEvent[] = [];
    for (const taskId of newly) {
      const description = descriptions.get(taskId);
      events.push(
        ...pushNoticeStep("Agent moved to background", description ?? taskId),
      );
    }
    return events;
  }

  const reroute = parseModelReroute(event);
  if (reroute) {
    return reroute;
  }

  if (
    subtype !== "init" &&
    subtype !== "task_started" &&
    subtype !== "task_updated" &&
    subtype !== "task_notification" &&
    subtype !== "task_progress"
  ) {
    logUnknownSdkKind(`${messageType}:${subtype}`);
  }

  return [];
}

export function completeStatusOnNonStatusMessage(event: JsonObject): void {
  const messageType = trimmedString(event.type);
  if (messageType === "system" && event.subtype === "status") {
    return;
  }
  completeActiveStatusStep();
}

export function resetSdkTaxonomyStateForTest(): void {
  loggedUnknownKinds.clear();
  knownBackgroundTaskIds.clear();
}
