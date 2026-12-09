/*! Open Historia — Rostra written when it is opened: tests © 2026 Nicholas Krol, AGPL-3.0-or-later (see LICENSE). */
// Run: node --test src/Game/GameUI/rostraOnOpen.test.js
//
// A time skip no longer writes Rostra's posts; opening Rostra does, once for
// each round. social.jsx and rostraRefresh.jsx cannot be imported without the
// whole app, so, as the other UI tests here do, they are read as source.
// runtime/socialFeed.test.js pins what is written and when it is due.

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read = (file) => fs.readFileSync(new URL(file, import.meta.url), "utf8");
const social = read("./social.jsx");
const refresh = read("./rostraRefresh.jsx");

test("the panel asks for the write through the hook, and imports no AI itself", () => {
  assert.match(social, /import EmptyFeedRefresh, \{[^}]*useRostraOnOpen[^}]*\} from "\.\/rostraRefresh\.jsx";/);
  assert.match(social, /useRostraOnOpen\(\{ isOpen, feed, round: game\.round, gameKey: activeGameId\(\), turnRunning \}\)/);
  assert.doesNotMatch(social, /from "[^"]*(?:gameplayLazy|gameplay|main)\.jsx?"/);
});

test("it writes once, when Rostra is open, due, not mid-skip and the game has social media", () => {
  const hook = refresh.slice(refresh.indexOf("export const useRostraOnOpen"));
  assert.match(hook, /isFeatureEnabled\(useActiveFeatures\(\), "socialMedia"\)/);
  assert.match(hook, /rostraNeedsUpdate\(feed, round\)/);
  assert.match(hook, /if \(!isOpen \|\| !due \|\| turnRunning \|\| tried\.current === key\) return;/);
  assert.match(hook, /tried\.current = key;/);
  assert.match(hook, /generateRostraPosts\(\)/);
  // A failure is shown with the way to try again, and does not loop.
  assert.match(hook, /setError\(/);
  assert.match(hook, /retry/);
});

test("while it writes the panel says so, and the empty feed is not offered a Refresh that would run twice", () => {
  assert.match(social, /Writing the day's posts…/);
  assert.match(social, /<EmptyFeedRefresh canPost=\{canPost\} writing=\{writing\} \/>/);
  assert.match(refresh, /const EmptyFeedRefresh = \(\{ canPost = true, writing = false \}\)/);
});

test("the dock shows a dot, not a count, while the feed has not been written", () => {
  const dock = social.slice(social.indexOf("const Social = ("));
  assert.match(dock, /rostraNeedsUpdate\(feed, round\)/);
  assert.match(dock, /aria-label=\{[^}]*Rostra, new posts to write|stale/);
});
