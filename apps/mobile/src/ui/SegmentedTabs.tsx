import { Tabs, TabsList, TabsTrigger } from "@vvedantb/native-ui/primitives";
import { useLargerText } from "@vvedantb/native-ui/theme";
import { segmentTrough } from "@/ui/HeaderRail";
import { useScheme } from "@/ui/theme";

/** The kit slides the fill itself, so the selected segment can be dragged to another tab. */
export function SegmentedTabs<Value extends string>({
  value,
  options,
  onChange,
}: {
  value: Value;
  options: readonly { value: Value; label: string }[];
  onChange: (value: Value) => void;
}) {
  const scheme = useScheme();
  const largerText = useLargerText();
  return (
    <Tabs
      value={value}
      onValueChange={(next: string) => onChange(options.find((option) => option.value === next)?.value ?? value)}
    >
      <TabsList
        variant="segmented"
        size="sm"
        className="gap-0 self-stretch p-1"
        style={{ backgroundColor: segmentTrough(scheme) }}
      >
        {options.map((option) => (
          <TabsTrigger key={option.value} value={option.value} className="flex-1" minHeight={largerText ? undefined : 40}>
            {option.label}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  );
}
