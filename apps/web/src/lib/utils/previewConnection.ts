export function preconnect(origin: string, anonymous = false) {
  if (origin === window.location.origin) return;
  if (
    Array.from(
      document.querySelectorAll<HTMLLinkElement>('link[rel="preconnect"]'),
    ).some(
      (link) => link.href === origin + "/" && !!link.crossOrigin === anonymous,
    )
  )
    return;
  const link = document.createElement("link");
  link.rel = "preconnect";
  link.href = origin;
  if (anonymous) link.crossOrigin = "anonymous";
  document.head.append(link);
}
