import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTransition,
  TabsTrigger,
} from "@vvedantb/ui";
import { useState, type ReactNode } from "react";

interface ChatUiPanelTabsProps {
  panel: ReactNode;
  text: ReactNode;
}

const REPLY_FORMATS = ["ui", "text"];

/**
 * A turn that composed a panel says the same thing twice — once as the card,
 * once as the prose that introduced it. Showing both stacked doubles the turn's
 * height and makes the reader diff two renderings of one answer, so the panel
 * takes the slot and the prose moves one click away. Exactly one of the two is
 * on screen; switching slides like the other tab sets.
 */
export function ChatUiPanelTabs({ panel, text }: ChatUiPanelTabsProps) {
  const [format, setFormat] = useState("ui");
  return (
    <Tabs value={format} onValueChange={setFormat}>
      <TabsList size="sm" aria-label="Reply format">
        <TabsTrigger value="ui">UI</TabsTrigger>
        <TabsTrigger value="text">Text</TabsTrigger>
      </TabsList>
      <TabsTransition value={format} order={REPLY_FORMATS}>
        {format === "ui" ? (
          <TabsContent forceMount value="ui" className="mt-2">
            <div className="flex min-w-0 flex-col gap-2">{panel}</div>
          </TabsContent>
        ) : (
          <TabsContent forceMount value="text" className="mt-2">
            {text}
          </TabsContent>
        )}
      </TabsTransition>
    </Tabs>
  );
}
