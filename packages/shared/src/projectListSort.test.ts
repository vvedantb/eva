import { describe, expect, test } from "bun:test";
import { sortProjectsForList } from "./projectView";

const edited = { title: "Edited", repoId: "app-a", _creationTime: 100, updatedAt: 500 };
const messaged = { title: "Messaged", repoId: "app-b", _creationTime: 50, updatedAt: 60, lastPersonMessageAt: 900 };
const replied = { title: "Replied", repoId: "app-c", _creationTime: 40, lastTurnFinishedAt: 700 };

describe("Recently updated", () => {
  test("a chat message or a finished turn moves a project up", () => {
    const sorted = sortProjectsForList([edited, replied, messaged], "updated_at");
    expect(sorted.map((project) => project.title)).toEqual(["Messaged", "Replied", "Edited"]);
  });
});
