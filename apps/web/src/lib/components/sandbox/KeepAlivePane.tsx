import { Activity, Suspense, useState, type ReactNode } from "react";

export function KeepAlivePane({
  active,
  discard = false,
  className,
  children,
}: {
  active: boolean;
  discard?: boolean;
  className: string;
  children: ReactNode;
}) {
  const [visited, setVisited] = useState(active && !discard);
  if (discard) {
    if (visited) setVisited(false);
    return null;
  }
  if (active && !visited) setVisited(true);
  if (!visited) return null;
  return (
    <Activity mode={active ? "visible" : "hidden"}>
      <div className={className}>
        <Suspense fallback={null}>{children}</Suspense>
      </div>
    </Activity>
  );
}
