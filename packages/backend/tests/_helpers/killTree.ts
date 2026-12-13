// Kill a `setsid` fixture and everything in its process group. A `setsid`
// pid is also its process group id. Killing only bash would leave its `sleep`
// child alive, reparented, and still running when the job ends.
export const killTree = (pid: number): void => {
  if (pid <= 0) return;
  for (const target of [-pid, pid]) {
    try {
      process.kill(target, "SIGKILL");
    } catch {
    }
  }
};
