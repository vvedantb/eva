import { useRouter } from "expo-router";
import { useAppFilter } from "@/ui/AppFilter";

export function useOpenNewWork() {
  const router = useRouter();
  const { selected } = useAppFilter();
  return () =>
    router.push(selected ? { pathname: "/session/new", params: { repoId: selected._id } } : "/session/new");
}
