import { EVA_THEME } from "@eva/shared/evaTheme";
import { usePastedSecretsForm } from "@eva/shared/pastedSecretsForm";
import {
  Button,
  Input,
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@vvedantb/native-ui/primitives";
import { Text, View } from "react-native";
import { useScheme } from "@/ui/theme";
import type { HeldSecrets } from "./useMentionComposer";

/** Asks what to do with a paste that holds keys. Closing it pastes nothing. */
export function PastedSecretsSheet({ held }: { held: HeldSecrets | null }) {
  return held ? <SecretsForm {...held} /> : null;
}

function SecretsForm({ paste, target, onDone, onCancel }: HeldSecrets) {
  const theme = EVA_THEME[useScheme()];
  const form = usePastedSecretsForm(paste, target, onDone);
  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open && !form.saving) onCancel();
      }}
    >
      <SheetContent>
        <SheetHeader>
          <SheetTitle>{form.title}</SheetTitle>
          <SheetDescription>{form.description}</SheetDescription>
        </SheetHeader>
        <SheetBody contentContainerClassName="gap-3">
          {form.rows.map((row, index) => (
            <View key={index} className="gap-1">
              <Input
                accessibilityLabel="Secret name"
                accessibilityHint={row.hint}
                autoCapitalize="characters"
                autoCorrect={false}
                editable={!form.saving}
                value={row.name}
                onChangeText={row.rename}
                className="font-mono text-xs"
              />
              <Text className="font-instrument-sans text-xs" style={{ color: theme.mutedForeground }}>
                {row.hint}
              </Text>
            </View>
          ))}
          {form.error ? (
            <Text accessibilityRole="alert" className="font-instrument-sans text-xs" style={{ color: theme.destructive }}>
              {form.error}
            </Text>
          ) : null}
        </SheetBody>
        <SheetFooter>
          <Button variant="outline" disabled={form.saving} onPress={form.pasteAsText}>
            Paste as text
          </Button>
          <Button loading={form.saving} disabled={!form.canSave} onPress={form.save}>
            Save securely
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
