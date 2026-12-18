import { AveLauncherButton } from "@/lib/components/ave/AveLauncherButton";
import { AvePanel } from "@/lib/components/ave/AvePanel";
import { useAveLauncherPosition } from "@/lib/components/ave/useAveLauncherPosition";
import { AVE_SURFACE_ATTR } from "@/lib/components/ave/pageSelection";

function preloadAvePanelBody() {
  void import("@/lib/components/ave/AvePanelBody");
}

export function AveLauncherSurface({
  isOpen,
  isMounted,
  isHidden,
  onOpen,
  onMinimize,
}: {
  isOpen: boolean;
  isMounted: boolean;
  isHidden: boolean;
  onOpen: () => void;
  onMinimize: () => void;
}) {
  const { cssVars, dragHandlers, isDragging, shouldIgnoreClick } =
    useAveLauncherPosition();

  return (
    <div {...AVE_SURFACE_ATTR} className="contents" style={cssVars}>
      {isMounted ? (
        <AvePanel visible={isOpen && !isHidden} onMinimize={onMinimize} />
      ) : null}
      {isHidden ? null : (
        <AveLauncherButton
          isOpen={isOpen}
          onIntent={preloadAvePanelBody}
          onToggle={isOpen ? onMinimize : onOpen}
          dragHandlers={dragHandlers}
          isDragging={isDragging}
          shouldIgnoreClick={shouldIgnoreClick}
        />
      )}
    </div>
  );
}
