/*! Open Historia — portions (tests for the play style rules) © 2026 Nicholas Krol, AGPL-3.0-or-later (see LICENSE). */
// Run the tests: node --test src/Game/AI/playStyle.test.js
import test from "node:test";
import assert from "node:assert/strict";

import {
  PLAY_STYLE_DEFAULT,
  PLAY_STYLE_PACE_SCALE,
  PLAY_STYLES,
  buildPlayStyleDirective,
  effectiveEventPace,
  eventTeaser,
  isFoldedWorldEvent,
  normalizePlayStyle,
} from "./playStyle.js";

test("an unknown or missing play style reads as Classic", () => {
  assert.equal(PLAY_STYLE_DEFAULT, "classic");
  assert.deepEqual(PLAY_STYLES.map((style) => style.key), ["classic", "domestic"]);
  assert.equal(normalizePlayStyle(undefined), "classic");
  assert.equal(normalizePlayStyle(7), "classic");
  assert.equal(normalizePlayStyle("war"), "classic");
  assert.equal(normalizePlayStyle("Domestic"), "domestic");
  assert.equal(normalizePlayStyle(" domestic "), "domestic");
});

test("Domestic writes fewer events; Classic keeps the author's pace; no direction is still a pace", () => {
  assert.equal(PLAY_STYLE_PACE_SCALE.domestic, 0.75);
  assert.equal(effectiveEventPace({ eventPace: 120 }, "domestic"), 90);
  assert.equal(effectiveEventPace(null, "domestic"), 75);
  assert.equal(effectiveEventPace(null, "classic"), 100);
  assert.equal(effectiveEventPace({ eventPace: 60 }, "classic"), 60);
  assert.equal(effectiveEventPace({ eventPace: "slow" }, "domestic"), 75, "a pace that is not a number is the default");
});

test("Classic is told nothing; Domestic is told what the player chose", () => {
  assert.equal(buildPlayStyleDirective({ style: "classic", playerPolity: "Russia" }), "");
  assert.equal(buildPlayStyleDirective({ playerPolity: "Russia" }), "");
  const text = buildPlayStyleDirective({ style: "domestic", playerPolity: "Russia" });
  assert.ok(text.startsWith("[Play Style — Domestic, chosen by the player]"));
  assert.ok(text.includes("Russia"));
  assert.ok(text.includes("two or three sentences"), "world events are short");
  assert.ok(text.includes("recorded in full"), "the world still acts");
  assert.ok(text.includes("binds the state"), "letters only for what binds the state");
  assert.ok(text.includes("outranks"), "it beats guidance about length");
  assert.ok(!text.includes("${"), "no placeholder is left in it");
});

test("the player's own polity is named even when none is given", () => {
  assert.ok(buildPlayStyleDirective({ style: "domestic" }).includes("the player's polity"));
});

test("only a minor event of the wider world is folded", () => {
  assert.equal(isFoldedWorldEvent({ kind: "world", importance: "minor", playerRelated: false }), true);
  assert.equal(isFoldedWorldEvent({ kind: "politics", playerRelated: false }), true);
  assert.equal(isFoldedWorldEvent({ kind: "world", playerRelated: true }), false);
  assert.equal(isFoldedWorldEvent({ kind: "world", notable: true }), false);
  assert.equal(isFoldedWorldEvent({ kind: "world", importance: "major" }), false);
  assert.equal(isFoldedWorldEvent({ kind: "player" }), false);
  assert.equal(isFoldedWorldEvent({ kind: "world", source: "pregame" }), false, "the backstory is read whole");
  assert.equal(isFoldedWorldEvent(null), false);
});

test("a folded card shows the first sentence of the event, clipped at a word", () => {
  assert.equal(eventTeaser("The strike began on 29 February. It spread."), "The strike began on 29 February.");
  assert.equal(eventTeaser("Why now? Because the coal ran out."), "Why now?");
  assert.equal(eventTeaser("First paragraph runs on.\n\nSecond paragraph."), "First paragraph runs on.");
  assert.equal(eventTeaser("## Heading\n\n> A quote line.\n\nThe real text starts here. More."), "The real text starts here.");
  assert.equal(eventTeaser("No full stop at all in this line"), "No full stop at all in this line");
  const long = `${"word ".repeat(60)}end.`;
  const clipped = eventTeaser(long, 40);
  assert.ok(clipped.length <= 41 && clipped.endsWith("…"), clipped);
  assert.ok(!clipped.includes("wor…") || clipped.endsWith("word…"), "never cut mid-word");
  assert.equal(eventTeaser(""), "");
  assert.equal(eventTeaser(null), "");
});
