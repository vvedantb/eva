import { LogoMark } from "@/lib/components/LogoMark";

export function AuthLoadingScreen() {
  return (
    <div
      className="flex min-h-dvh w-full items-center justify-center bg-background"
      aria-busy="true"
      aria-label="Loading"
    >
      <LogoMark size={32} className="text-primary" />
    </div>
  );
}
