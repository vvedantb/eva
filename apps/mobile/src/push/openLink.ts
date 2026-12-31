import { parseAppHref } from "@eva/shared/appHref";
import { router } from "expo-router";
import { openExternalUrl } from "@/openExternalUrl";
import { WEB_URL } from "@/config";
import { chatHref, reviewHref } from "@/ui/screenTabs";

export function openAppLink(link: { chatTarget?: string; threadRootId?: string; href?: string; repoId?: string }) {
  if (link.chatTarget && link.threadRootId) {
    router.push({ pathname: "/chat/[target]/thread/[rootId]", params: { target: link.chatTarget, rootId: link.threadRootId } });
    return;
  }
  if (link.chatTarget) {
    router.push(chatHref(link.chatTarget));
    return;
  }
  if (!link.href) return;
  if (link.href === "/ave") {
    router.push("/ave");
    return;
  }
  const target = parseAppHref(link.href);
  if (target && link.repoId) {
    if (target.kind === "review") {
      router.push(reviewHref(link.repoId, target.prNumber));
    } else {
      router.push({ pathname: "/open", params: { href: link.href, repo: link.repoId } });
    }
    return;
  }
  void openExternalUrl(`${WEB_URL}${link.href}`);
}
