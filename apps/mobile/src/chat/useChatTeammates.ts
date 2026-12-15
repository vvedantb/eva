import { useQuery } from "convex/react";
import { chatTeammatesHook } from "@eva/shared/chatTeammates";

export const useChatTeammates = chatTeammatesHook(useQuery);
