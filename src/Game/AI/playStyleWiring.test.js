/*! Open Historia — the play style's wiring into the turn: tests © 2026 Nicholas Krol, AGPL-3.0-or-later (see LICENSE). */
// Run: node --test src/Game/AI/playStyleWiring.test.js
//
// gameplay.js cannot be imported without the whole app, so, as
// socialPostsSkip.test.js does, this reads it as source and pins where the
// play style reaches the turn: the directive in the live records, between the
// player's focus and the author's direction, and the pace at every place a
// period's event count is asked for. playStyle.test.js pins the rules.

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const source = fs.readFileSync(new URL("./gameplay.js", import.meta.url), "utf8");

test("gameplay.js reads the play style from the running game", () => {
  assert.match(source, /import \{[^}]*getActivePlayStyle[^}]*\} from "\.\.\/\.\.\/runtime\/gameFeatures\.js"/);
  assert.match(source, /import \{[^}]*buildPlayStyleDirective[^}]*effectiveEventPace[^}]*\} from "\.\/playStyle\.js"/);
});

test("the directive sits after the player's focus and before the author's direction", () => {
  const focus = source.indexOf("if (focusDirective) blocks.push(focusDirective);");
  const style = source.indexOf("buildPlayStyleDirective({");
  const direction = source.indexOf("if (directionDirective) blocks.push(directionDirective);");
  assert.ok(focus > 0 && style > focus && direction > style, "focus, then style, then the author's direction");
  assert.match(source.slice(style, direction), /style: getActivePlayStyle\(\)/);
});

test("every place that asks for a period's event count goes through the style's pace", () => {
  assert.doesNotMatch(source, /pace: (?:getActiveWorldDirection\(\)|direction)\?\.eventPace/, "no pace bypasses the style");
  const sites = source.match(/pace: effectiveEventPace\(/g) ?? [];
  assert.equal(sites.length, 3, "the ceiling and both segment ranges");
});
