import { toast } from "@vvedantb/ui";

export function copyLink(href: string) {
  void navigator.clipboard
    .writeText(new URL(href, window.location.origin).href)
    .then(() => toast.success("Link copied"));
}
