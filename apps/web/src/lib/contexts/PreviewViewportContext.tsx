import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";

export interface PublishedPreviewViewport {
  width: number;
  height: number;
  label: string | undefined;
}

interface PreviewViewportValue {
  viewport: PublishedPreviewViewport | null;
  publish: (viewport: PublishedPreviewViewport | null) => void;
}

const PreviewViewportContext = createContext<PreviewViewportValue | null>(null);

export function PreviewViewportProvider({ children }: { children: ReactNode }) {
  const [viewport, publish] = useState<PublishedPreviewViewport | null>(null);
  return (
    <PreviewViewportContext value={{ viewport, publish }}>
      {children}
    </PreviewViewportContext>
  );
}

export function usePreviewViewport(): PublishedPreviewViewport | null {
  return useContext(PreviewViewportContext)?.viewport ?? null;
}

export function usePublishPreviewViewport(
  viewport: PublishedPreviewViewport | null,
) {
  const publish = useContext(PreviewViewportContext)?.publish;
  const width = viewport?.width;
  const height = viewport?.height;
  const label = viewport?.label;
  useEffect(() => {
    if (!publish) return;
    publish(
      width !== undefined && height !== undefined
        ? { width, height, label }
        : null,
    );
    return () => publish(null);
  }, [publish, width, height, label]);
}
