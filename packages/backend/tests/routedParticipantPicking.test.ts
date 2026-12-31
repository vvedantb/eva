import { describe, expect, test } from "bun:test";
import {
  candidateQuestionId,
  MAX_PICKED,
  PARTICIPANT_THRESHOLD,
  selectByProbability,
} from "../convex/_routedThreads/participantPicking";

describe("candidateQuestionId", () => {
  test("stays inside the id charset Jev accepts", () => {
    for (let index = 0; index < 32; index += 1) {
      expect(candidateQuestionId(index)).toMatch(/^[A-Za-z0-9_-]+$/);
    }
  });

  test("gives every candidate a distinct id", () => {
    const ids = [0, 1, 2, 10].map(candidateQuestionId);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("selectByProbability", () => {
  test("treats the threshold itself as included", () => {
    expect(selectByProbability([PARTICIPANT_THRESHOLD])).toEqual([0]);
    expect(selectByProbability([PARTICIPANT_THRESHOLD - 0.000_001])).toEqual([]);
  });

  test("orders the picks by confidence, not by directory position", () => {
    expect(selectByProbability([0.7, 0.95, 0.61])).toEqual([1, 0, 2]);
  });

  test("ignores a candidate Jev did not answer for", () => {
    expect(selectByProbability([null, 0.9, null])).toEqual([1]);
  });

  test("keeps directory order when confidence ties", () => {
    expect(selectByProbability([0.8, 0.8, 0.8])).toEqual([0, 1, 2]);
  });

  test("caps the group so a question does not reach everyone", () => {
    const all = selectByProbability([0.9, 0.91, 0.92, 0.93, 0.94]);
    expect(all).toHaveLength(MAX_PICKED);
    expect(all).toEqual([4, 3, 2]);
  });

  test("returns nothing when nobody clears the bar", () => {
    expect(selectByProbability([0.1, 0.2, null])).toEqual([]);
  });
});
