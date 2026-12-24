import { toast } from "@vvedantb/ui";

export function toastIfChatHidden(message: string) {
  if (window.matchMedia("(max-width: 767px)").matches) toast.success(message);
}
