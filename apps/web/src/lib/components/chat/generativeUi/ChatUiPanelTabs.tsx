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
