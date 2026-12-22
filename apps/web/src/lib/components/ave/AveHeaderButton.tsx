import { Button, ErrorBoundary } from "@vvedantb/ui";
import { AveActiveDot } from "@/lib/components/ave/AveActiveDot";
import { AveBadge } from "@/lib/components/ave/AveBadge";
import { AveMark } from "@/lib/components/ave/AveMark";
import { useAveLauncher } from "@/lib/components/ave/AveLauncherContext";

export function AveHeaderButton() {
  const { isOpen, isHidden, toggle } = useAveLauncher();
  if (isHidden) return null;

  return (
    <Button
      shape="rounded"
      size="icon"
      variant="ghost"
      onClick={toggle}
      aria-label={isOpen ? "Close Manager Ave" : "Manager Ave"}
      aria-expanded={isOpen}
      className="relative shrink-0 [&_svg]:size-5"
    >
      <AveMark size={20} />
      <ErrorBoundary>
        <AveActiveDot />
        <AveBadge />
      </ErrorBoundary>
    </Button>
  );
}
