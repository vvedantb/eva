import { useState, type ReactElement } from "react";
import { useMutation } from "convex/react";
import { api } from "@eva/backend";
import { userFacingErrorMessage } from "@vvedantb/ui";
import { FieldPopover } from "@/lib/components/FieldPopover";

export function CreateTeamPopover({
  align,
  children,
}: {
  align?: "start" | "end";
  children: ReactElement;
}) {
  const [open, setOpen] = useState(false);
  const createTeam = useMutation(api.teams.create);
  return (
    <FieldPopover
      open={open}
      onOpenChange={setOpen}
      opensFrom="trigger"
      align={align}
      label="Team name"
      placeholder="Team name"
      submitLabel="Create"
      toastId="team-create"
      onSubmit={async (name) => {
        await createTeam({ name });
      }}
      failureMessage={(error) =>
        userFacingErrorMessage(error, "Couldn't create the team.")
      }
    >
      {children}
    </FieldPopover>
  );
}
