import { v } from "convex/values";
import { sessionFields } from "../validators";

export const DEFAULT_SESSION_TITLE = "New session";

export const sessionValidator = v.object({
  _id: v.id("sessions"),
  _creationTime: v.number(),
  ...sessionFields,
});
