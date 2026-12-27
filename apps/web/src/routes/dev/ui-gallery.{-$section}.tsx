import { createFileRoute, redirect } from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";
import { UiConfigProvider } from "@vvedantb/ui";
import { z } from "zod";
import { useThemeMode } from "@/lib/hooks/useThemeMode";
import { AvatarSection } from "./_components/ui-gallery/AvatarSection";
import { FeedbackSection } from "./_components/ui-gallery/FeedbackSection";
import { ControlsSection } from "./_components/ui-gallery/ControlsSection";
import {
  CommandSection,
  DialogSection,
} from "./_components/ui-gallery/DialogSections";
import {
  HoverCardSection,
  PopoverSection,
  TooltipSection,
} from "./_components/ui-gallery/FloatingSections";
import {
  ContextMenuSection,
  DropdownMenuSection,
  SelectSection,
} from "./_components/ui-gallery/MenuSections";
import { AiChatSection } from "./_components/ui-gallery/AiChatSection";
import { AiActivitySection } from "./_components/ui-gallery/AiActivitySection";
import { KiboSection } from "./_components/ui-gallery/KiboSection";
import { MarkdownSection } from "./_components/ui-gallery/MarkdownSection";

const SECTION_NAMES = [
  "feedback",
  "avatars",
  "controls",
  "dialog",
  "popover",
  "hover-card",
  "tooltip",
  "dropdown-menu",
  "context-menu",
  "select",
  "command",
  "ai-chat",
  "ai-activity",
  "kibo",
  "markdown",
] as const;

const SECTIONS: Record<(typeof SECTION_NAMES)[number], () => ReactNode> = {
  feedback: FeedbackSection,
  avatars: AvatarSection,
  controls: ControlsSection,
  dialog: DialogSection,
  popover: PopoverSection,
  "hover-card": HoverCardSection,
  tooltip: TooltipSection,
  "dropdown-menu": DropdownMenuSection,
  "context-menu": ContextMenuSection,
  select: SelectSection,
  command: CommandSection,
  "ai-chat": AiChatSection,
  "ai-activity": AiActivitySection,
  kibo: KiboSection,
  markdown: MarkdownSection,
};

const sectionSchema = z.enum(SECTION_NAMES).catch("feedback");

const searchSchema = z.object({
  theme: z.enum(["light", "dark"]).catch("light"),
  config: z.enum(["eva", "package"]).catch("eva"),
});

export const Route = createFileRoute("/dev/ui-gallery/{-$section}")({
  validateSearch: searchSchema,
  beforeLoad: () => {
    if (!import.meta.env.DEV) {
      throw redirect({ to: "/" });
    }
  },
  component: UiGalleryPage,
});

function useGalleryTheme(theme: "light" | "dark") {
  const { setPreviewTheme } = useThemeMode();
  useEffect(() => {
    setPreviewTheme(theme);
    return () => setPreviewTheme(null);
  }, [theme, setPreviewTheme]);
}

function UiGalleryPage() {
  const section = sectionSchema.parse(Route.useParams().section);
  const { theme, config } = Route.useSearch();
  useGalleryTheme(theme);
  const Section = SECTIONS[section];
  return (
    <div
      className="min-h-dvh bg-background p-8 text-foreground"
      data-ui-gallery={section}
    >
      <h1 className="mb-6 font-mono text-xs text-muted-foreground">
        ui-gallery / {section} / {theme} / {config}
      </h1>
      <div className="flex flex-col gap-10">
        {config === "package" ? (
          <UiConfigProvider config={{}}>
            <Section />
          </UiConfigProvider>
        ) : (
          <Section />
        )}
      </div>
    </div>
  );
}
