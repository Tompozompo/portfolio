import { test } from "node:test";
import assert from "node:assert/strict";
import {
  delayMs,
  speechRate,
  splitWord,
  tokenize,
  tokenBuf,
} from "./engine.js";

test("tokenize splits on whitespace", () => {
  const t = tokenize("hello  world");
  assert.deepEqual(t.map((x) => x.text), ["hello", "world"]);
});

test("tokenize flags clause/sentence/paragraph endings", () => {
  const t = tokenize("Yes, ok. New\n\npara!");
  assert.equal(t[0].endClause, true);
  assert.equal(t[1].endSentence, true);
  assert.equal(t[2].endParagraph, true);
  assert.equal(t[2].endSentence, false);
  assert.equal(t[3].endParagraph, false);
  assert.equal(t[3].endSentence, true);
});

test("delayMs scales inversely with wpm", () => {
  const tok = { text: "word", endClause: false, endSentence: false, endParagraph: false };
  const d300 = delayMs(tok, 300);
  const d600 = delayMs(tok, 600);
  assert.ok(Math.abs(d300 - 200) < 0.001);
  assert.ok(Math.abs(d600 - 100) < 0.001);
});

test("delayMs applies punctuation beats", () => {
  const base = { text: "x" };
  const comma = delayMs({ ...base, endClause: true }, 300);
  const period = delayMs({ ...base, endSentence: true }, 300);
  const para = delayMs({ ...base, endParagraph: true }, 300);
  assert.ok(comma > 200 && period > comma && para > period);
});

test("long words get extra delay", () => {
  const short = delayMs({ text: "cat", endClause: false, endSentence: false, endParagraph: false }, 300);
  const long = delayMs({ text: "extraordinarily", endClause: false, endSentence: false, endParagraph: false }, 300);
  assert.ok(long > short);
});

test("splitWord pivots near ORP", () => {
  const [a, b] = splitWord("reading");
  assert.deepEqual([a, b], ["re", "ading"]);
  const [c, d] = splitWord("to");
  assert.ok(c.length >= 1 && d.length >= 1);
});

test("tokenBuf emits words as chunks arrive", () => {
  const buf = tokenBuf();
  const a = buf.push("hello wor");
  assert.deepEqual(a.map((t) => t.text), ["hello"]);
  const b = buf.push("ld yes.");
  assert.deepEqual(b.map((t) => t.text), ["world"]);
  assert.equal(b[0].endSentence, false);
  const tail = buf.flush();
  assert.deepEqual(tail.map((t) => t.text), ["yes."]);
  assert.equal(tail[0].endSentence, true);
  assert.deepEqual(buf.flush(), []);
});

test("tokenBuf treats newline chunk separators as pauses", () => {
  const buf = tokenBuf();
  const out = buf.push("one\ntwo\n\nthree ");
  assert.deepEqual(out.map((t) => t.text), ["one", "two", "three"]);
  assert.equal(out[0].endClause, true);
  assert.equal(out[1].endParagraph, true);
  assert.equal(out[2].endClause, false);
});

test("tokenBuf flush emits the trailing word", () => {
  const buf = tokenBuf();
  assert.deepEqual(buf.push("partial"), []);
  const tail = buf.flush();
  assert.deepEqual(tail.map((t) => t.text), ["partial"]);
});

test("speechRate maps wpm into SSML bounds", () => {
  assert.ok(speechRate(200) >= 0.7 && speechRate(200) <= 1.0);
  assert.ok(speechRate(700) >= 1.0 && speechRate(700) <= 1.6);
  assert.equal(speechRate(5000), 1.6);
  assert.equal(speechRate(10), 0.7);
});
