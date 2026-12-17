// X14: a deliverable the prompt refuses, already has, or only asks about is set aside before routing.
import assert from "node:assert/strict";
import { test } from "node:test";
import { skillPlanCompanions } from "../src/activation-routing.ts";

const slides = (text) => skillPlanCompanions(text).includes("lit-pptx");

test("X14 must never: `lit PPT 말고 워드 보고서로 작성해줘` gets the Word skill, not slides", () => {
  assert.equal(slides("lit PPT 말고 워드 보고서로 작성해줘"), false);
  assert.ok(skillPlanCompanions("lit PPT 말고 워드 보고서로 작성해줘").includes("lit-docx"));
  assert.equal(slides("lit 슬라이드 빼고 보고서만 작성해줘"), false);
});

test("X14: English refusals set the deliverable aside", () => {
  assert.equal(slides("lit no slides, just write a summary"), false);
  assert.equal(slides("lit make a summary without a deck"), false);
  assert.equal(slides("lit write a report instead of slides"), false);
});

test("X14: a deliverable that already exists is not made again", () => {
  assert.equal(slides("lit 예전에 만든 발표자료 내용 요약해서 작성해줘"), false);
  assert.equal(slides("lit summarize the deck I made last week and write notes"), false);
});

test("X14: a question about ability starts no deliverable skill", () => {
  assert.equal(slides("lit 피피티 만들 수 있어?"), false);
  assert.equal(slides("lit can you make slides?"), false);
});

test("X14: a real request still gets the slides skill", () => {
  assert.equal(slides("lit make a 12-slide keynote deck"), true);
  assert.equal(slides("lit 발표자료 만들어줘"), true);
});
