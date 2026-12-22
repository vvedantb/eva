import { archiveCopy, type ArchivableKind } from "@eva/shared";
import { Badge } from "@vvedantb/native-ui/primitives";
import { View } from "react-native";

export function ArchivedBar({ kind }: { kind: ArchivableKind }) {
  return (
    <View className="flex-row items-center gap-2 px-4 pb-2">
      <Badge variant="secondary" className="self-center" textClassName="text-xs">
        {archiveCopy(kind).state}
      </Badge>
    </View>
  );
}
