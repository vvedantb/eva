import { expect, test } from "bun:test";
import {
  mediaCandidateRoots,
  mediaSearchDirs,
  mountedDirs,
} from "../callback-src/runtime/sandboxMedia";

test("mediaCandidateRoots includes app rootDirectory", () => {
  expect(mediaCandidateRoots("/tmp/repo", "apps/web")).toEqual([
    "/tmp/repo",
    "/tmp/repo/apps/web",
  ]);
});

test("mediaCandidateRoots ignores empty or unsafe rootDirectory", () => {
  expect(mediaCandidateRoots("/tmp/repo", "")).toEqual(["/tmp/repo"]);
  expect(mediaCandidateRoots("/tmp/repo", ".")).toEqual(["/tmp/repo"]);
  expect(mediaCandidateRoots("/tmp/repo", "../escape")).toEqual(["/tmp/repo"]);
  expect(mediaCandidateRoots("/tmp/repo", "/abs")).toEqual(["/tmp/repo"]);
});

test("mediaSearchDirs lists recordings and screenshots under each root", () => {
  expect(mediaSearchDirs("/tmp/repo", "apps/web")).toEqual({
    recordings: ["/tmp/repo/recordings", "/tmp/repo/apps/web/recordings"],
    screenshots: ["/tmp/repo/screenshots", "/tmp/repo/apps/web/screenshots"],
  });
});

test("mountedDirs leaves out a folder that belongs to the person", () => {
  const mountInfo = `1041 1027 253:16 /home/me/code/eva /tmp/repo rw,relatime - xfs /dev/vdb rw
1042 1041 253:16 /docker/volumes/a1/_data /tmp/repo/recordings rw,relatime - xfs /dev/vdb rw`;
  const { recordings, screenshots } = mediaSearchDirs("/tmp/repo", "apps/web");
  expect(mountedDirs(recordings, mountInfo)).toEqual(["/tmp/repo/recordings"]);
  expect(mountedDirs(screenshots, mountInfo)).toEqual([]);
});
