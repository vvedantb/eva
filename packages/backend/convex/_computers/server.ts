import { requiredEnv } from "@vvedantb/server";
import {
  resolvePublicConvexCloudUrl,
  resolvePublicConvexSiteUrl,
} from "../_env/publicConvexUrls";

/** The addresses at which a person's computer reaches this deployment. */
export function computerServer(): { cloudUrl: string; siteUrl: string } {
  const cloudUrl =
    resolvePublicConvexCloudUrl(process.env) ?? requiredEnv("CONVEX_CLOUD_URL");
  const siteUrl =
    resolvePublicConvexSiteUrl(process.env, cloudUrl) ?? requiredEnv("CONVEX_SITE_URL");
  return { cloudUrl, siteUrl };
}
