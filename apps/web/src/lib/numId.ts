export function parseRouteNumId(value: string): number | null {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1) {
    return null;
  }
  return parsed;
}

export type EntityResolveStatus = "loading" | "not-found" | "ready";

export type EntityResolveResult<TDoc extends { _id: string }> = {
  status: EntityResolveStatus;
  doc: TDoc | null;
  convexId: TDoc["_id"] | null;
  numId: number | null;
  redirectTo: string | null;
};

export function replaceRouteIdSegment(
  pathname: string,
  legacyId: string,
  numId: number,
): string {
  return pathname
    .split("/")
    .map((segment) => (segment === legacyId ? String(numId) : segment))
    .join("/");
}

export type LegacyRedirect =
  | { kind: "none" }
  | { kind: "loading" }
  | { kind: "not-found" }
  | { kind: "redirect"; to: string };

export function resolveEntity<TDoc extends { _id: string }>(
  param: string | undefined,
  doc: TDoc | null | undefined,
  legacy: LegacyRedirect,
): EntityResolveResult<TDoc> {
  const parsedNumId = param !== undefined ? parseRouteNumId(param) : null;

  if (legacy.kind !== "none") {
    return {
      status: legacy.kind === "not-found" ? "not-found" : "loading",
      doc: null,
      convexId: null,
      numId: null,
      redirectTo: legacy.kind === "redirect" ? legacy.to : null,
    };
  }
  if (parsedNumId === null) {
    return {
      status: "not-found",
      doc: null,
      convexId: null,
      numId: null,
      redirectTo: null,
    };
  }
  if (doc === undefined) {
    return {
      status: "loading",
      doc: null,
      convexId: null,
      numId: parsedNumId,
      redirectTo: null,
    };
  }
  if (doc === null) {
    return {
      status: "not-found",
      doc: null,
      convexId: null,
      numId: parsedNumId,
      redirectTo: null,
    };
  }
  return {
    status: "ready",
    doc,
    convexId: doc._id,
    numId: parsedNumId,
    redirectTo: null,
  };
}

export function entityPathSegment(entity: { numId?: number }): string | null {
  if (entity.numId === undefined) {
    return null;
  }
  return String(entity.numId);
}

export function routeNumIdFromPath(
  pathname: string,
  basePath: string,
): string | null {
  const prefix = `${basePath}/`;
  if (!pathname.startsWith(prefix)) {
    return null;
  }
  const segment = pathname.slice(prefix.length).split("/")[0];
  return segment.length > 0 ? segment : null;
}
