import { EVA_THEME } from "@eva/shared/evaTheme";
import { Button, Input, Sheet, SheetBody, SheetContent, SheetFooter, SheetHeader, SheetTitle } from "@vvedantb/native-ui/primitives";
import { useState } from "react";
import { Text, type TextInputProps } from "react-native";
import { useScheme } from "@/ui/theme";

/**
 * A one-field form in a sheet, as the web's small dialogs (Create Team, Add
 * Team Member): the field, its error under it, Cancel and the action.
 * `onSubmit` resolves the error to show, or null when it is done.
 */
export function TextEntrySheet({
  open,
  onOpenChange,
  title,
  placeholder,
  submitLabel,
  busyLabel,
  emptyError,
  keyboardType,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  placeholder: string;
  submitLabel: string;
  busyLabel: string;
  emptyError: string;
  keyboardType?: TextInputProps["keyboardType"];
  onSubmit: (value: string) => Promise<string | null>;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent>
        {open ? (
          <EntryForm
            title={title}
            placeholder={placeholder}
            submitLabel={submitLabel}
            busyLabel={busyLabel}
            emptyError={emptyError}
            keyboardType={keyboardType}
            onSubmit={onSubmit}
            onDone={() => onOpenChange(false)}
          />
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

function EntryForm({
  title,
  placeholder,
  submitLabel,
  busyLabel,
  emptyError,
  keyboardType,
  onSubmit,
  onDone,
}: {
  title: string;
  placeholder: string;
  submitLabel: string;
  busyLabel: string;
  emptyError: string;
  keyboardType?: TextInputProps["keyboardType"];
  onSubmit: (value: string) => Promise<string | null>;
  onDone: () => void;
}) {
  const destructive = EVA_THEME[useScheme()].destructive;
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const submit = () => {
    if (!value.trim()) {
      setError(emptyError);
      return;
    }
    setError("");
    setSubmitting(true);
    onSubmit(value.trim()).then((failure) => {
      if (failure === null) {
        onDone();
        return;
      }
      setError(failure);
      setSubmitting(false);
    });
  };
  return (
    <>
      <SheetHeader>
        <SheetTitle>{title}</SheetTitle>
      </SheetHeader>
      <SheetBody contentContainerClassName="gap-2">
        <Input
          accessibilityLabel={placeholder}
          placeholder={placeholder}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType={keyboardType}
          returnKeyType="done"
          value={value}
          onChangeText={(next) => {
            setValue(next);
            setError("");
          }}
          onSubmitEditing={submit}
        />
        {error ? (
          <Text className="font-instrument-sans text-sm" style={{ color: destructive }}>
            {error}
          </Text>
        ) : null}
      </SheetBody>
      <SheetFooter>
        <Button variant="outline" disabled={submitting} onPress={onDone}>
          Cancel
        </Button>
        <Button disabled={submitting} onPress={submit}>
          {submitting ? busyLabel : submitLabel}
        </Button>
      </SheetFooter>
    </>
  );
}
