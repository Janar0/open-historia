/*! Open Historia — folded world events in the Events panel: tests © 2026 Nicholas Krol, AGPL-3.0-or-later (see LICENSE). */
// Run: node --test src/Game/GameUI/eventFolding.test.js
//
// time.jsx cannot be imported without the whole app, so, as other UI tests here
// do, this reads it as source. playStyle.test.js pins which events fold and
// what the teaser says; this pins that the card folds only for Domestic play,
// opens by a real button, and never folds what carries a document or an offer.

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const source = fs.readFileSync(new URL("./time.jsx", import.meta.url), "utf8");
const card = source.slice(source.indexOf("const EventCard = ("), source.indexOf("// Opens the interactive event panel"));

test("the card imports the folding rules and the play style", () => {
  assert.match(source, /import \{[^}]*eventTeaser[^}]*isFoldedWorldEvent[^}]*\} from "\.\.\/AI\/playStyle\.js"/);
  assert.match(source, /getActivePlayStyle/);
});

test("a card folds only for Domestic play, and not when it holds a document, a strike or an offer", () => {
  assert.match(card, /getActivePlayStyle\(\) === "domestic"/);
  assert.match(card, /isFoldedWorldEvent\(event\)/);
  assert.match(card, /documents\.length === 0/);
  assert.match(card, /!footer/);
  assert.match(card, /!struck/);
});

test("a folded card opens by a button that says whether it is open", () => {
  assert.match(card, /<button[\s\S]*aria-expanded=\{open\}/);
  assert.match(card, /Read more/);
  assert.match(card, /eventTeaser\(event\.description/);
});

test("the panel does not fold anything for Classic: the unfolded card is the one it always drew", () => {
  assert.match(card, /\{event\.description && !folded && \(\s*<Markdown bare className="timeline-markdown"/);
});
