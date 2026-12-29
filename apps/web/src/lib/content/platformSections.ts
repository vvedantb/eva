import {
  IconLayoutKanban,
  IconTerminal2,
  IconCode,
  IconFileText,
  type Icon,
} from "@vvedantb/ui/icons";
import {
  PLATFORM_SECTIONS as SECTIONS,
  type PlatformSectionKey,
} from "@eva/shared/platformSections";

export interface PlatformSection {
  icon: Icon;
  label: string;
  shortDesc: string;
  longDesc: string;
}

const ICONS: Record<PlatformSectionKey, Icon> = {
  projects: IconLayoutKanban,
  sessions: IconTerminal2,
  quickTasks: IconCode,
  documents: IconFileText,
};

export const PLATFORM_SECTIONS: PlatformSection[] = SECTIONS.map((section) => ({
  ...section,
  icon: ICONS[section.key],
}));
