import { api } from "@eva/backend";
import { useMutation } from "convex/react";
import * as SecureStore from "expo-secure-store";
import { useEffect } from "react";
import { Platform } from "react-native";
import { type LastCrash, useLastCrash } from "@/logging/lastCrash";

const REPORTED_KEY = "eva.lastCrashReported";

type Send = (report: LastCrash & { platform: string }) => Promise<null>;

async function reportOnce(crash: LastCrash, send: Send) {
  try {
    const reported = Number((await SecureStore.getItemAsync(REPORTED_KEY)) ?? 0);
    if (crash.at <= reported) return;
    await send({ ...crash, platform: Platform.OS });
    await SecureStore.setItemAsync(REPORTED_KEY, String(crash.at));
  } catch {
  }
}

export function useReportLastCrash() {
  const crash = useLastCrash();
  const send = useMutation(api.crashReports.report);
  useEffect(() => {
    if (crash) void reportOnce(crash, send);
  }, [crash, send]);
}
