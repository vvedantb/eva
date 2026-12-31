import { readableServerError } from "@eva/shared";
import { toast } from "@vvedantb/native-ui/toast";
import { useEffect, useRef, useState } from "react";

export type ActionResult<T> =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; data: T; refreshing: boolean };

type Settled<T> = { key: string; result: { status: "error"; message: string } | { status: "ready"; data: T } };

export function useActionResult<T>(
  key: string | null,
  load: (force: boolean) => Promise<T>,
  fallback: string,
): { state: ActionResult<T>; reload: () => void } {
  const [settled, setSettled] = useState<Settled<T> | null>(null);
  const [refreshingKey, setRefreshingKey] = useState<string | null>(null);

  const newestReload = useRef(0);

  const settle = (next: Settled<T>) =>
    setSettled((previous) => (previous !== null && previous.key !== next.key ? previous : next));
  const failure = (keyed: string, cause: Error): Settled<T> => ({
    key: keyed,
    result: { status: "error", message: readableServerError(cause, fallback) },
  });

  useEffect(() => {
    if (key === null) return;
    let live = true;
    load(false).then(
      (data) => {
        if (live) setSettled({ key, result: { status: "ready", data } });
      },
      (cause: Error) => {
        if (live) setSettled(failure(key, cause));
      },
    );
    return () => {
      live = false;
    };
    // oxlint-disable-next-line react/exhaustive-deps
  }, [key]);

  const current = settled?.key === key ? settled.result : null;

  const reload = () => {
    if (key === null) return;
    const hadData = current?.status === "ready";
    if (!hadData) setSettled(null);
    setRefreshingKey(key);
    newestReload.current += 1;
    const reloadId = newestReload.current;
    load(true).then(
      (data) => {
        if (reloadId !== newestReload.current) return;
        setRefreshingKey(null);
        settle({ key, result: { status: "ready", data } });
      },
      (cause: Error) => {
        if (reloadId !== newestReload.current) return;
        setRefreshingKey(null);
        if (hadData) toast.error(readableServerError(cause, fallback));
        else settle(failure(key, cause));
      },
    );
  };

  const state: ActionResult<T> =
    current === null
      ? { status: "loading" }
      : current.status === "error"
        ? current
        : { status: "ready", data: current.data, refreshing: refreshingKey === key };
  return { state, reload };
}
