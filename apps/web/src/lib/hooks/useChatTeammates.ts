import { useQuery } from "convex-helpers/react/cache/hooks";
import { chatTeammatesHook } from "@eva/shared/chatTeammates";

export const useChatTeammates = chatTeammatesHook(useQuery);
