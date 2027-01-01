import { expect, test } from "bun:test";
import { findPastedSecrets, hidePastedSecrets, secretsPastedBetween } from "./pastedSecrets";

const body = (length: number) => "a1B2c3D4e5F6g7H8".repeat(5).slice(0, length);
const openAi = `sk-proj-${body(40)}`;
const stripe = `sk_live_${body(24)}`;
const slack = `xoxb-${body(24)}`;

const names = (text: string) => findPastedSecrets(text).map(({ name }) => name);

test("a pasted command still works once its key is hidden", () => {
  const command = `curl -H "Authorization: Bearer ${openAi}" https://api.openai.com/v1/models`;
  expect(hidePastedSecrets(command, findPastedSecrets(command))).toBe(
    'curl -H "Authorization: Bearer $OPENAI_API_KEY" https://api.openai.com/v1/models',
  );
});

test("an .env paste keeps its own names, hides every secret and leaves the rest", () => {
  const env = [
    `BILLING_KEY="${stripe}"`,
    `AWS_SECRET_ACCESS_KEY=${body(40)}`,
    `VITE_MAP_TOKEN=${body(30)}`,
    "MAX_TOKENS=4000",
    "TOKEN_FILE=/var/run/secrets/token1234",
  ].join("\n");
  expect(names(env)).toEqual(["BILLING_KEY", "AWS_SECRET_ACCESS_KEY"]);
  expect(hidePastedSecrets(env, findPastedSecrets(env))).toBe(
    [
      'BILLING_KEY="$BILLING_KEY"',
      "AWS_SECRET_ACCESS_KEY=$AWS_SECRET_ACCESS_KEY",
      `VITE_MAP_TOKEN=${body(30)}`,
      "MAX_TOKENS=4000",
      "TOKEN_FILE=/var/run/secrets/token1234",
    ].join("\n"),
  );
});

test("two keys of one service get two names, and a repeated key gets one", () => {
  const other = `sk-proj-${body(39)}9`;
  expect(names(`${openAi}\n${other}\n${openAi}`)).toEqual(["OPENAI_API_KEY", "OPENAI_API_KEY_2"]);
});

test("a private key is held whole", () => {
  const pem = `-----BEGIN PRIVATE KEY-----\n${body(64)}\n${body(20)}\n-----END PRIVATE KEY-----`;
  expect(findPastedSecrets(`use this:\n${pem}\nthanks`)).toEqual([{ name: "PRIVATE_KEY", value: pem }]);
});

test("ordinary text is not a key", () => {
  for (const text of [
    "sk-learn-pipeline-estimator and sk-xxxxxxxxxxxxxxxxxxxxxxxx",
    "73b418013e080ab025ce256e8217a8a7b2dff6b8 fix: token refresh",
    "const API_KEY = process.env.OPENAI_API_KEY_V2;",
    "https://github.com/a/b/pull/12?token=short1",
  ]) {
    expect(findPastedSecrets(text)).toEqual([]);
  }
});

test("on the phone, only an edit that brings in a key counts as a paste", () => {
  expect(secretsPastedBetween("use ", `use ${slack}`)).toEqual([{ name: "SLACK_TOKEN", value: slack }]);
  expect(secretsPastedBetween("s", `${slack}s`)).toHaveLength(1);
  expect(secretsPastedBetween(slack.slice(0, -1), slack)).toEqual([]);
  expect(secretsPastedBetween(slack, `${slack} and then a long sentence about it`)).toEqual([]);
});
