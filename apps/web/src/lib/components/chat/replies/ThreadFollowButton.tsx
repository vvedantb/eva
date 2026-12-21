import { useMutation } from "convex/react";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { IconCheck } from "@tabler/icons-react";
import { Button, toast } from "@vvedantb/ui";
import { api } from "@eva/backend";

export function ThreadFollowButton({ rootId }: { rootId: string }) {
  const state = useQuery(api.threads.readState, { rootId });
  const setFollowing = useMutation(api.threads.setFollowing);
  if (state === undefined) return null;
  const following = state?.following ?? false;
  const toggle = () => {
    setFollowing({ rootId, following: !following }).catch(() =>
      toast.error("Could not change this thread's notifications."),
    );
  };
  return following ? (
    <Button size="xs" variant="secondary" onClick={toggle}>
      <IconCheck />
      Following
    </Button>
  ) : (
    <Button size="xs" variant="ghost" onClick={toggle}>
      Follow
    </Button>
  );
}
