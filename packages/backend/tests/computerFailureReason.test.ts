import { describe, expect, test } from "bun:test";
import { failureReason } from "../convex/_computers/failureReason";

const SECRET = "prod:example-source-1|c2VjcmV0";

const seedLog = (output: string) =>
  `SEEDRUN-STAGE:startup-post-daemon\nerror: an earlier step\nSEEDRUN-STAGE:seed-commands\n${output}+ echo SEEDRUN-WARN:seed-0`;

describe("the reason of a failed preparation command", () => {
  test("is the error at the end of its output, without progress lines", () => {
    const output = [
      "users | 0 | 0 of 0 |",
      "- Importing\r- Importing",
      '\u001b[31m✖\u001b[0m Importing data from "/tmp/backend-empty.zip" failed',
      "Hit an error while importing:",
      "agentTaskRunSummaries is still backfilling indexes, so it cannot be replaced.",
      "[empty anonymous-agent (last try)] failed; aborting.",
      "",
    ].join("\n");
    expect(failureReason(seedLog(output), [])).toBe(
      'Hit an error while importing: · agentTaskRunSummaries is still backfilling indexes, so it cannot be replaced. · [empty anonymous-agent (last try)] failed; aborting.',
    );
  });

  test("holds no secret and no value from the app's data", () => {
    const output = [
      `Error: the key ${SECRET} is not valid, token ghp_abcdefghijklmnopqrstuvwxyz0123456789`,
      'Document with ID "x1" in table "patients" does not match the schema: a field is missing',
      'Object: {name: "Sam Example", nhsNumber: "943 476 5919"}',
      "DETAIL:  Key (email)=(sam@example.org) already exists.",
      "failed for sam@example.org with 943 476 5919, value {name: Sam Example}",
      "",
    ].join("\n");
    const reason = failureReason(seedLog(output), [SECRET]) ?? "";
    expect(reason).toContain("Error: the key *** is not valid");
    expect(reason).toContain('in table "patients" does not match the schema');
    for (const value of ["c2VjcmV0", "ghp_", "Sam", "943", "@"]) expect(reason).not.toContain(value);
  });

  test("masks the value that a database refuses", () => {
    const output = 'ERROR:  invalid input syntax for type date: "Sam Example"\nCONTEXT:  COPY patients, line 3: "Sam"\n';
    expect(failureReason(seedLog(output), [])).toBe('ERROR:  invalid input syntax for type date: "***"');
  });

  test("is the last output of a command without an error word, and nothing for a silent one", () => {
    expect(failureReason(seedLog("step 1\nstep 2\nexit status 3\n"), [])).toBe("step 2 · exit status 3");
    expect(failureReason("+ echo SEEDRUN-WARN:stop-0", [])).toBeNull();
  });

  test("is the backend's own log when Eva prints that after the marker", () => {
    const log = "SEEDRUN-STAGE:convex-ready-0\nSEEDRUN-FAILED:convex-ready-0\nError: port 3210 is in use\n+ exit 1";
    expect(failureReason(log, [])).toBe("Error: port 3210 is in use");
  });
});
