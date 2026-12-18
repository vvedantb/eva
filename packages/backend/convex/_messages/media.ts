type MediaFields<TId> = {
  imageStorageId?: TId;
  videoStorageId?: TId;
  mediaStorageIds?: TId[];
};

export function incomingMediaStorageIds<TId>(args: MediaFields<TId>): TId[] {
  return [
    ...(args.mediaStorageIds ?? []),
    ...(args.videoStorageId ? [args.videoStorageId] : []),
    ...(args.imageStorageId ? [args.imageStorageId] : []),
  ];
}

export function appendMediaStorageIds<TId>(
  existing: TId[] | undefined,
  args: MediaFields<TId>,
): TId[] | undefined {
  const incoming = incomingMediaStorageIds(args);
  if (incoming.length === 0) return undefined;
  return [...(existing ?? []), ...incoming];
}

export function messageMediaStorageIds<TId>(doc: MediaFields<TId>): TId[] {
  if (doc.mediaStorageIds !== undefined) return doc.mediaStorageIds;
  return [doc.videoStorageId, doc.imageStorageId].filter(
    (id): id is TId => id !== undefined,
  );
}

export function messageNeedsUrlResolution<TId>(
  doc: MediaFields<TId> & {
    attachmentStorageIds?: TId[];
    annotation?: { snapshot?: TId };
  },
): boolean {
  return (
    (doc.attachmentStorageIds?.length ?? 0) > 0 ||
    messageMediaStorageIds(doc).length > 0 ||
    doc.annotation?.snapshot !== undefined
  );
}
