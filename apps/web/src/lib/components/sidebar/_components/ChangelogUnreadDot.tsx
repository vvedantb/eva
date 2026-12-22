import { useQuery } from "convex/react";
import { api } from "@eva/backend";
import { UnreadDot } from "@vvedantb/ui";

export function ChangelogUnreadDot() {
  const changelog = useQuery(api.changelog.getLatestChangelog);

  return <UnreadDot show={changelog?.show === true} className="ml-auto" />;
}
