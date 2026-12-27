import { Button } from "@vvedantb/ui";
import { AuthLoadingScreen } from "./AuthLoadingScreen";

export function EnsureUserGate({
  isAuthenticated,
  isReady,
  failed,
  retry,
  children,
}: {
  isAuthenticated: boolean;
  isReady: boolean;
  failed: boolean;
  retry: () => void;
  children: React.ReactNode;
}) {
  if (!isAuthenticated || isReady) return children;
  if (!failed) return <AuthLoadingScreen />;
  return (
    <div className="flex min-h-dvh items-center justify-center bg-background p-4">
      <div className="ui-surface w-full max-w-md p-6 text-center">
        <h1 className="text-balance text-lg font-medium text-foreground">
          Could not load your account
        </h1>
        <Button className="mt-4" onClick={retry}>
          Retry
        </Button>
      </div>
    </div>
  );
}
