import { describe, expect, test } from "bun:test";
import { failureReason } from "../convex/_computers/failureReason";

const seedFails = (output: string) =>
  failureReason(
    `SEEDRUN-STEP:seed-0\npermission denied\nSEEDRUN-STEP:seed-1\n${output}\n+ echo SEEDRUN-WARN:seed-1\nSEEDRUN-WARN:seed-1`,
    "SEEDRUN-WARN:seed-1",
  );

describe("the reason of a failed preparation command", () => {
  test("is the known error that the command printed", () => {
    expect(
      seedFails(
        [
          "users | 0 | 0 of 0 |",
          "- Importing\r- Importing",
          '\u001b[31m\u2716\u001b[0m Importing data from "/tmp/backend-empty.zip" failed',
          "Hit an error while importing:",
          "agentTaskRunSummaries is still backfilling indexes, so it cannot be replaced.",
          "[empty anonymous-agent (last try)] failed; aborting.",
        ].join("\n"),
      ),
    ).toBe("agentTaskRunSummaries is still backfilling indexes");
    expect(
      seedFails('getaddrinfo ENOTFOUND db.example\ngetaddrinfo ENOTFOUND db.example\nrelation "public.orders" does not exist'),
    ).toBe('ENOTFOUND, relation "public.orders" does not exist');
  });

  test("never holds another part of the log, which can have a person's data", () => {
    const lines = [
      "psql:supabase/seed.sql:12: DETAIL:  Failing row contains (12, Jane Smith, 1980-01-02, HIV, null).",
      "invalid input value: 'Jane Smith'",
      "Patient Jane Smith (DOB 1980-01-02) not found",
      "502 Jane Smith",
      'relation "Jane Smith" does not exist',
      'column "smith" does not exist',
      "Error: key prod:example|c2VjcmV0 failed",
    ];
    for (const line of lines) expect(seedFails(line)).toBeNull();
    expect(
      seedFails(
        'ERROR:  duplicate key value violates unique constraint "patients_nhs_key"\nDETAIL:  Key (nhs)=(943 476 5919) already exists.\nERROR:  invalid input syntax for type date: "Jane Smith"',
      ),
    ).toBe('violates unique constraint "patients_nhs_key", invalid input syntax for type date');
  });

  test("does not take a harmless notice for the error", () => {
    expect(
      seedFails('NOTICE:  relation "orders" already exists, skipping\nERROR:  syntax error at or near "VALUS"'),
    ).toBe("syntax error at or near");
  });

  test("does not take the error of an earlier command for one that printed nothing", () => {
    expect(seedFails("")).toBeNull();
  });

  test("is found in the backend's own log, which comes after the marker, and when the preparation died", () => {
    const log = "SEEDRUN-STAGE:convex-ready-0\nSEEDRUN-FAILED:convex-ready-0\nError: listen EADDRINUSE :::3210\n+ exit 1";
    expect(failureReason(log, "SEEDRUN-FAILED:convex-ready-0")).toBe("EADDRINUSE");
    expect(failureReason("SEEDRUN-STAGE:install\nENOSPC: no space left on device, write", "SEEDRUN-FAILED:exited")).toBe(
      "no space left on device",
    );
  });
});
