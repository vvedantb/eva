import { archiveCopy, type ArchivableKind } from "@eva/shared";
import { Badge } from "@vvedantb/native-ui/primitives";
import { View } from "react-native";

/**
 * The state of a deleted quick task or project page: its badge. The page
 * stays read-only while it shows; the delete toast's Undo is the way back.
 */
export function ArchivedBar({ kind }: { kind: ArchivableKind }) {
  return (
    <View className="flex-row items-center gap-2 px-4 pb-2">
      <Badge variant="secondary" className="self-center" textClassName="text-xs">
        {archiveCopy(kind).state}
      </Badge>
    </View>
  );
}
