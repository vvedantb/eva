import { Button, Text } from "@vvedantb/native-ui/primitives";
import { toast } from "@vvedantb/native-ui/toast";
import { useState } from "react";
import { readableServerError } from "@eva/shared";

/** Fills a rename field with a suggested title. Nothing saves until Save. */
export function RegenerateTitleButton({
  onRegenerate,
  onTitle,
}: {
  onRegenerate: () => Promise<{ title: string }>;
  onTitle: (title: string) => void;
}) {
  const [isRegenerating, setIsRegenerating] = useState(false);
  const regenerate = () => {
    setIsRegenerating(true);
    void onRegenerate()
      .then(({ title }) => onTitle(title))
      .catch((error: Error) =>
        toast.error(readableServerError(error, "Couldn't regenerate title"), { id: "regenerate-title" }),
      )
      .then(() => setIsRegenerating(false));
  };
  return (
    <Button variant="ghost" disabled={isRegenerating} onPress={regenerate}>
      <Text>{isRegenerating ? "Regenerating…" : "Regenerate title"}</Text>
    </Button>
  );
}
