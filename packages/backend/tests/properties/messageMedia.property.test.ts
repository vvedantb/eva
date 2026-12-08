import { expect, test } from "bun:test";
import fc from "fast-check";
import { appendMediaStorageIds, messageMediaStorageIds } from "../../convex/_messages/media";

const id = fc.stringMatching(/^[a-z0-9]{1,8}$/);
const capture = fc.record(
  {
    mediaStorageIds: fc.array(id, { maxLength: 3 }),
    videoStorageId: id,
    imageStorageId: id,
  },
  { requiredKeys: [] },
);

test("cf7a3cbac: repeated media captures in one turn accumulate and never drop an earlier upload", () => {
  fc.assert(
    fc.property(fc.option(fc.array(id, { maxLength: 4 }), { nil: undefined }), fc.array(capture, { maxLength: 5 }), (initial, captures) => {
      let stored = initial;
      const uploaded: string[] = [...(initial ?? [])];
      for (const args of captures) {
        const before = stored ?? [];
        const next = appendMediaStorageIds(stored, args);
        const incoming = [args.mediaStorageIds ?? [], args.videoStorageId ?? [], args.imageStorageId ?? []].flat();
        if (next === undefined) {
          expect(incoming).toEqual([]);
          continue;
        }
        expect(next.slice(0, before.length)).toEqual(before);
        expect(next.slice(before.length).toSorted()).toEqual(incoming.toSorted());
        uploaded.push(...incoming);
        stored = next;
      }
      expect(messageMediaStorageIds({ mediaStorageIds: stored ?? [] }).toSorted()).toEqual(uploaded.toSorted());
    }),
  );
});
