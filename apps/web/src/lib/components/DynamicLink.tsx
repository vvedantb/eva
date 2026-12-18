import { Link } from "@tanstack/react-router";
import type { ComponentProps } from "react";

type DynamicLinkProps = Omit<ComponentProps<typeof Link>, "to"> & {
  to: string;
};

export function DynamicLink(props: DynamicLinkProps) {
  return <Link {...props} />;
}
