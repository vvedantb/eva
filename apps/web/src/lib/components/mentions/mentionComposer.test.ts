import { describe, expect, it } from "bun:test";
import {
  acceptMentionTrigger,
  dataMentionItems,
  enabledTriggers,
  filterMentionItems,
  findMentionTrigger,
  peopleMentionItems,
  skillSlashItems,
  triggerPool,
  systemSkillTokenId,
  tokenizeMentionText,
  tokenizedToEditable,
} from "@eva/shared";
import type { Id } from "@eva/backend";
import { z } from "zod";

const ADA = z.custom<Id<"users">>().parse("k17ada0000000000000000000000ad01");
const DOC = "k17doc000000000000000000000000d1";

const ALL = { at: true, hash: true, slash: true };

describe("findMentionTrigger", () => {
  it("opens on an @, # or / at the start or after whitespace, up to the end", () => {
    expect(findMentionTrigger("@ad", ALL)).toEqual({
      kind: "at",
      query: "ad",
      startIndex: 0,
    });
    expect(findMentionTrigger("see #64", ALL)).toEqual({
      kind: "hash",
      query: "64",
      startIndex: 4,
    });
    expect(findMentionTrigger("hi /rev", ALL)).toEqual({
      kind: "slash",
      query: "rev",
      startIndex: 3,
    });
  });

  it("stays closed inside a word, after a space, or for a kind with no list", () => {
    expect(findMentionTrigger("mail@ada", ALL)).toBeNull();
    expect(findMentionTrigger("abc#1", ALL)).toBeNull();
    expect(findMentionTrigger("https://x.dev/a#b", ALL)).toBeNull();
    expect(findMentionTrigger("src/app", ALL)).toBeNull();
    expect(findMentionTrigger("@ada lovelace", ALL)).toBeNull();
    expect(findMentionTrigger("@ad", { ...ALL, at: false })).toBeNull();
  });

  it("takes the later trigger when several are typed", () => {
    expect(findMentionTrigger("/rev @a", ALL)?.kind).toBe("at");
    expect(findMentionTrigger("@a #sp", ALL)?.kind).toBe("hash");
  });
});

describe("accepting a pick and sending it", () => {
  it("replaces the trigger with the chip and a space, then tokenizes to the web wire format", () => {
    const trigger = findMentionTrigger("ask @ad", ALL);
    if (!trigger) throw new Error("no trigger");
    const accepted = acceptMentionTrigger("ask @ad", trigger, "Ada Lovelace");
    expect(accepted).toEqual({
      value: "ask @Ada Lovelace ",
      inserted: { startIndex: 4, token: "@Ada Lovelace" },
    });
    const skillId = systemSkillTokenId("eva-capture");
    const tokenMap = new Map([
      ["@Ada Lovelace", ADA],
      ["#Spec", DOC],
      ["/eva-capture", skillId],
    ]);
    const wire = tokenizeMentionText(
      `${accepted.value}#Spec /eva-capture`,
      tokenMap,
    );
    expect(wire).toBe(
      `ask @[Ada Lovelace](${ADA}) #[Spec](${DOC}) /[eva-capture](${skillId})`,
    );
    expect(tokenizedToEditable(wire)).toEqual({
      displayText: "ask @Ada Lovelace #Spec /eva-capture",
      tokenMap,
    });
  });

  it("does not tokenize a data label typed after @", () => {
    expect(tokenizeMentionText("@Spec", new Map([["#Spec", DOC]]))).toBe(
      "@Spec",
    );
  });
});

describe("picker lists", () => {
  const pools = {
    mentions: [
      { id: ADA, label: "Ada", personUserId: ADA },
      { id: "eva", label: "Eva" },
      { id: "doc", label: "Billing", kind: "document" as const, numId: 64 },
      { id: "t64", label: "Zebra", kind: "quickTask" as const, numId: 64 },
      { id: "t7", label: "Fix #64 bug", kind: "quickTask" as const, numId: 7 },
    ],
    skills: [],
  };

  it("lists people and Eva for @, data for #", () => {
    expect(triggerPool("at", pools).map((item) => item.id)).toEqual([
      ADA,
      "eva",
    ]);
    expect(triggerPool("hash", pools).map((item) => item.id)).toEqual([
      "doc",
      "t64",
      "t7",
    ]);
    expect(enabledTriggers(pools)).toEqual({
      at: true,
      hash: true,
      slash: false,
    });
  });

  it("opens # with no rows of its own when other repos are searched", () => {
    const empty = { mentions: [], skills: [] };
    expect(enabledTriggers(empty).hash).toBe(false);
    expect(enabledTriggers(empty, { searchesOtherRepos: true }).hash).toBe(true);
  });

  it("puts the task with an exact #number first", () => {
    expect(
      filterMentionItems(triggerPool("hash", pools), "64").map(
        (item) => item.id,
      ),
    ).toEqual(["t64", "doc", "t7"]);
  });

  it("filters by label or description, alphabetically", () => {
    const items = [
      { id: "b", label: "Billing", description: "invoice flow" },
      { id: "a", label: "Auth" },
    ];
    expect(filterMentionItems(items, "").map((item) => item.id)).toEqual([
      "a",
      "b",
    ]);
    expect(filterMentionItems(items, "INVOICE").map((item) => item.id)).toEqual(
      ["b"],
    );
  });

  it("lists other repos' rows after this repo's, and matches their repo name", () => {
    const items = [
      { id: "other", label: "Auth", kind: "session" as const, repoLabel: "carepulse" },
      { id: "home", label: "Billing", kind: "session" as const },
    ];
    expect(filterMentionItems(items, "").map((item) => item.id)).toEqual([
      "home",
      "other",
    ]);
    expect(filterMentionItems(items, "carep").map((item) => item.id)).toEqual([
      "other",
    ]);
  });

  it("builds people, data and skill rows from the query results", () => {
    expect(
      peopleMentionItems([
        { _id: ADA, fullName: " Ada Lovelace " },
        { _id: ADA, email: "" },
      ]),
    ).toEqual([
      { id: ADA, label: "Ada Lovelace", badge: "Person", personUserId: ADA },
    ]);
    expect(
      dataMentionItems([
        { id: DOC, label: "Spec", badge: "Document", kind: "document" },
      ]),
    ).toEqual([
      { id: DOC, label: "Spec", badge: "Document", kind: "document" },
    ]);
    const skills = skillSlashItems(
      [],
      [
        { name: "eva-capture", description: "Capture", installed: true },
        { name: "eva-off", description: "Off", installed: false },
      ],
      "claude",
      [{ name: "loop", description: "Loop" }],
    );
    expect(skills.map((item) => [item.label, item.badge])).toEqual([
      ["eva-capture", "Eva"],
      ["loop", "Claude"],
    ]);
  });
});
