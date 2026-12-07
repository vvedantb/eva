import { UNARCHIVE_LABEL, archiveCopy, type ArchivableKind } from "@eva/shared";
import { Badge, Button } from "@vvedantb/native-ui/primitives";
import { View } from "react-native";

/**
 * The state of a deleted quick task or an archived project page: its badge,
 * and for a project Unarchive to bring it back. The page stays read-only
 * while it shows.
 */
export function ArchivedBar({ kind, onUnarchive }: { kind: ArchivableKind; onUnarchive?: () => void }) {
  return (
    <View className="flex-row items-center justify-between gap-2 px-4 pb-2">
      <Badge variant="secondary" className="self-center" textClassName="text-xs">
        {archiveCopy(kind).state}
      </Badge>
      {onUnarchive ? (
        <Button size="sm" variant="secondary" fullWidth={false} onPress={onUnarchive}>
          {UNARCHIVE_LABEL}
        </Button>
      ) : null}
    </View>
  );
}
