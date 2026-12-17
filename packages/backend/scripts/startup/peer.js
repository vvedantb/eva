import { servePreviewLinks } from "@/previewAuth/connectedTab";

servePreviewLinks(async ({ warmOnly }) => {
  if (!warmOnly) throw new Error("Connected tabs may only request a warm preview");
  return { ready: true, url: "https://fixture.vercel.run/?__eva_grant=fixture" };
});
