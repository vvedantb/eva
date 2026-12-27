import { z } from "zod";
import { SHARED_LAYERS } from "./chatDocker";
import { call, isStatus, runToEnd } from "./dockerApi";

const idsSchema = z.array(z.object({ Id: z.string() }));
const volumesSchema = z.object({ Volumes: z.array(z.object({ Name: z.string() })).nullable() });

interface Filters {
  label: string[];
  dangling?: string[];
}

const toQuery = (filters: Filters) => encodeURIComponent(JSON.stringify(filters));

export async function volumesWith(filters: Filters): Promise<string[]> {
  const { Volumes } = volumesSchema.parse(JSON.parse(await call("GET", `/volumes?filters=${toQuery(filters)}`)));
  return (Volumes ?? []).map(({ Name }) => Name);
}

export async function hasVolume(name: string): Promise<boolean> {
  try {
    await call("GET", `/volumes/${name}`);
    return true;
  } catch (error) {
    if (isStatus(error, 404)) return false;
    throw error;
  }
}

/**
 * Leaves the images that a chat still uses. Not with `prune`, because that breaks each
 * save that runs at the same moment.
 */
export async function removeUnusedImages(filters: Filters): Promise<void> {
  const images = await call("GET", `/images/json?filters=${toQuery(filters)}`);
  for (const { Id } of idsSchema.parse(JSON.parse(images))) {
    await call("DELETE", `/images/${Id}`).catch((error) => {
      if (!isStatus(error, 404) && !isStatus(error, 409)) console.error(`remove image ${Id}: ${error}`);
    });
  }
}

/** Does nothing when a chat still uses the volume. */
export async function removeVolume(name: string): Promise<void> {
  await call("DELETE", `/volumes/${name}`).catch((error) => {
    if (!isStatus(error, 404) && !isStatus(error, 409)) console.error(`remove volume ${name}: ${error}`);
  });
}

const COPY = "tar -c --xattrs --xattrs-include='*' $without . | tar -x --xattrs --xattrs-include='*' -C /to";
const COPY_ALL = `set -eo pipefail; cd /from; without=; ${COPY}`;

const COPY_BUT_SHARE_LAYERS = `set -eo pipefail; cd /from
# A layer with others on top never changes. Docker marks it as committed.
for mark in ./overlay2/*/committed; do [ ! -e $mark ] || echo \${mark%committed}diff; done >/tmp/shared
without='--anchored -X /tmp/shared'; ${COPY}
while read -r layer; do ln -s ${SHARED_LAYERS}/$layer /to/$layer; done </tmp/shared`;

/** The names of the containers that copy. They have the label of a chat, so what removes chats removes them. */
export const COPY_PREFIX = "eva-copy-";

/**
 * Copies what the Docker in a chat holds. That is in a volume, because Docker
 * cannot keep its layers in the files of a container, so a copy of the container
 * leaves it out. With `shareLayers`, the new chat reads the image layers from the
 * volume of its snapshot: each chat of an app with Supabase saves about 6 GB.
 */
export async function copyData(copy: {
  from: string;
  to: string;
  labels: Record<string, string>;
  image: string;
  shareLayers: boolean;
}): Promise<void> {
  if (!(await hasVolume(copy.from))) return;
  await removeVolume(copy.to);
  await call("POST", "/volumes/create", { Name: copy.to, Labels: copy.labels });
  const container = {
    Image: copy.image,
    Labels: copy.labels,
    User: "root",
    WorkingDir: "/",
    Cmd: ["bash", "-c", copy.shareLayers ? COPY_BUT_SHARE_LAYERS : COPY_ALL],
    HostConfig: {
      NetworkMode: "none",
      Mounts: [
        { Type: "volume", Source: copy.from, Target: "/from", ReadOnly: true },
        { Type: "volume", Source: copy.to, Target: "/to" },
      ],
    },
  };
  try {
    const exitCode = await runToEnd(container, `${COPY_PREFIX}${copy.to}`);
    if (exitCode !== 0) throw new Error(`The Docker data did not copy (exit ${exitCode})`);
  } catch (error) {
    await removeVolume(copy.to);
    throw error;
  }
}
