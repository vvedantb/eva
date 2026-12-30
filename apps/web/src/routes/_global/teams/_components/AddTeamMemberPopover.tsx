import { useState } from "react";
import { useMutation } from "convex/react";
import { api } from "@eva/backend";
import type { Id } from "@eva/backend";
import { Button, userFacingErrorMessage } from "@vvedantb/ui";
import { IconUserPlus } from "@vvedantb/ui/icons";
import { FieldPopover } from "@/lib/components/FieldPopover";

const NO_SUCH_USER = "User not found";
const NO_SUCH_USER_COPY =
  "No Eva account uses that email yet. Ask them to sign in to Eva first.";

export function AddTeamMemberPopover({ teamId }: { teamId: Id<"teams"> }) {
  const [open, setOpen] = useState(false);
  const addMember = useMutation(api.teamMembers.add);
  return (
    <FieldPopover
      open={open}
      onOpenChange={setOpen}
      opensFrom="trigger"
      align="end"
      label="Email address"
      placeholder="Email address"
      submitLabel="Add"
      toastId="team-member-add"
      onSubmit={async (userEmail) => {
        await addMember({ teamId, userEmail });
      }}
      failureMessage={(error) => {
        const message = userFacingErrorMessage(
          error,
          "Couldn't add that member.",
        );
        return message === NO_SUCH_USER ? NO_SUCH_USER_COPY : message;
      }}
    >
      <Button size="sm">
        <IconUserPlus size={16} className="mr-1.5" />
        Add Member
      </Button>
    </FieldPopover>
  );
}
