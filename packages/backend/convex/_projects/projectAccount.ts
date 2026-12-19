import type { Doc, Id } from "../_generated/dataModel";
import type { DatabaseReader } from "../_generated/server";
import { lastTaskRunOutcome } from "../_agentTasks/taskRunStatus";
import type { ChatSettingsSource } from "../_sessionChats/helpers";
import {
  sessionOwnerProjectId,
  sessionOwnerTaskId,
} from "../_sessions/owner";
import { findWorkChat } from "../_sessions/ownerState";

export async function evaChatSettings(
  db: DatabaseReader,
  project: Doc<"projects">,
): Promise<ChatSettingsSource | null> {
  return (await findWorkChat(db, { kind: "project", project }))?.chat ?? null;
}

export type ProjectAccount = {
  userId: Id<"users">;
  providerAccountId: Id<"userProviderAccounts"> | undefined;
};

export async function projectAccount(
  db: DatabaseReader,
  project: Doc<"projects">,
): Promise<ProjectAccount> {
  const settings = await evaChatSettings(db, project);
  return {
    userId: project.userId,
    providerAccountId: settings?.providerAccountId,
  };
}

export async function takesEvaSettings(
  db: DatabaseReader,
  task: Doc<"agentTasks">,
): Promise<boolean> {
  const last = await lastTaskRunOutcome(db, task);
  return last !== null && last.usageLimited;
}

export function accountHolder(
  project: ProjectAccount | null,
  providerAccountId: Id<"userProviderAccounts"> | undefined,
  fallback: Id<"users">,
): Id<"users"> {
  return project !== null &&
    providerAccountId !== undefined &&
    providerAccountId === project.providerAccountId
    ? project.userId
    : fallback;
}

export async function sessionAccountHolder(
  db: DatabaseReader,
  session: Pick<Doc<"sessions">, "owner" | "createdBy" | "userId">,
  providerAccountId: Id<"userProviderAccounts"> | undefined,
): Promise<Id<"users">> {
  const fallback = session.createdBy ?? session.userId;
  if (providerAccountId === undefined) return fallback;
  const taskId = sessionOwnerTaskId(session);
  const task = taskId !== undefined ? await db.get(taskId) : null;
  const project =
    task?.projectId !== undefined ? await db.get(task.projectId) : null;
  return accountHolder(
    project ? await projectAccount(db, project) : null,
    providerAccountId,
    fallback,
  );
}

export async function sessionProject(
  db: DatabaseReader,
  session: Pick<Doc<"sessions">, "owner">,
): Promise<Doc<"projects"> | null> {
  const projectId = sessionOwnerProjectId(session);
  if (projectId !== undefined) return await db.get(projectId);
  const taskId = sessionOwnerTaskId(session);
  const task = taskId !== undefined ? await db.get(taskId) : null;
  return task?.projectId !== undefined ? await db.get(task.projectId) : null;
}
