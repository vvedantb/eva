import { useLocalStorage } from "usehooks-ts";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
} from "@vvedantb/ui";
import { SidebarOptionsTrigger } from "@/lib/components/sidebar/_components/SidebarOptionsTrigger";

export type DocsSection = "documents" | "testing-arena";

/**
 * Whether the list includes documents that a session, quick task or project
 * wrote. On in Documents; off in Testing Arena, where chat reports rarely
 * make sense as a spec to test against.
 */
export function useShowChatDocs(section: DocsSection) {
  return useLocalStorage<boolean>(
    `eva:${section}-show-chat-docs:v1`,
    section === "documents",
  );
}

export function DocsSidebarOptionsMenu({ section }: { section: DocsSection }) {
  const [showChatDocs, setShowChatDocs] = useShowChatDocs(section);
  return (
    <DropdownMenu>
      <SidebarOptionsTrigger />
      <DropdownMenuContent align="end" className="w-52">
        <DropdownMenuCheckboxItem
          checked={showChatDocs}
          onCheckedChange={(checked) => setShowChatDocs(checked === true)}
          onSelect={(e) => e.preventDefault()}
        >
          Show chat documents
        </DropdownMenuCheckboxItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
