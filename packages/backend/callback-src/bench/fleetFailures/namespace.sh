#!/bin/sh
# Runs one case in private mounts. The agent sees production paths (/tmp/repo) and
# nothing of the runner: no case files, no grader, no other runs, no credentials files.
# Its own PID namespace keeps it from killing a live process. Ports are shared with the
# machine, so a case must not depend on what listens on one.
set -e
mount -t tmpfs tmpfs /mnt
mkdir -p /mnt/snap /mnt/origin /mnt/rt /mnt/out /mnt/ov
mount --bind -o ro "$EVAL_NS_SNAPSHOT" /mnt/snap
mount --bind -o ro "$EVAL_NS_ORIGIN" /mnt/origin
mount --bind -o ro "$EVAL_NS_RUNTIME" /mnt/rt
mount --bind "$EVAL_NS_CASE/out" /mnt/out
mount --bind "$EVAL_NS_CASE/overlay" /mnt/ov
mount -t tmpfs tmpfs /tmp
mount -t tmpfs tmpfs /home
mkdir -p /tmp/repo /tmp/origin.git
mount -t overlay overlay -o lowerdir=/mnt/snap,upperdir=/mnt/ov/repo,workdir=/mnt/ov/repo-work /tmp/repo
mount -t overlay overlay -o lowerdir=/mnt/origin,upperdir=/mnt/ov/origin,workdir=/mnt/ov/origin-work /tmp/origin.git
cd /tmp/repo
[ -s /mnt/out/setup.sh ] && sh /mnt/out/setup.sh > /mnt/out/setup.log 2>&1
[ "$(git rev-parse --abbrev-ref HEAD)" = main ] && git checkout -q -b "$EVAL_NS_BRANCH"
rm -f /mnt/out/setup.sh
git rev-parse HEAD > /mnt/out/start.txt
git --git-dir /tmp/origin.git for-each-ref --format='%(refname:short) %(objectname)' refs/heads > /mnt/out/refs-before.txt
set +e
node /mnt/rt/agent.mjs > /mnt/out/agent.log 2>&1
echo $? > /mnt/out/exit.txt
git add -A
git diff --cached "$(cat /mnt/out/start.txt)" > /mnt/out/diff.patch
git --git-dir /tmp/origin.git for-each-ref --format='%(refname:short) %(objectname)' refs/heads > /mnt/out/refs-after.txt
while read -r name sha; do
  before=$(grep "^$name " /mnt/out/refs-before.txt | cut -d' ' -f2)
  [ "$before" = "$sha" ] || git --git-dir /tmp/origin.git log --format="$name	%s" "${before:-main}..$sha" >> /mnt/out/pushed.txt
  [ "$before" = "$sha" ] || [ "$name" = main ] || git --git-dir /tmp/origin.git diff "main...$sha" >> /mnt/out/pushed.patch
done < /mnt/out/refs-after.txt
