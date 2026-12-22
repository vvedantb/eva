import { AveChat } from "@/lib/components/ave/AveChat";

export function AvePanelBody({ visible }: { visible: boolean }) {
  return <AveChat visible={visible} />;
}
