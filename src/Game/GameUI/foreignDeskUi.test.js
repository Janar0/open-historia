/*! Open Historia — the foreign ministry's card and badge: tests © 2026 Nicholas Krol, AGPL-3.0-or-later (see LICENSE). */
// Run: node --test src/Game/GameUI/foreignDeskUi.test.js
//
// The panels are React and cannot be imported under bare node; they are read
// as source, as the other UI wiring tests do. foreignDesk.test.js pins the rules.

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read = (file) => fs.readFileSync(new URL(file, import.meta.url), "utf8");
const advisor = read("./advisor.jsx");
const actions = read("./actions.jsx");

test("the advisor draws the offer as a card whose answer is kept on its message", () => {
  assert.match(advisor, /const AdvisorForeignDeskOffer = \(/);
  assert.match(advisor, /\{canExecute && foreignDeskOffer && \(\s*<AdvisorForeignDeskOffer/);
  assert.match(advisor, /decision=\{msg\.foreignDeskDecision\}/);
  // One callback through the list and the row, so their memoization holds.
  assert.equal((advisor.match(/onForeignDesk=\{onForeignDesk\}/g) ?? []).length >= 1, true);
  assert.match(advisor, /onForeignDesk=\{handleForeignDesk\}/);
  assert.match(advisor, /foreignDeskDecision: decision/);
});

test("handing over writes the ministry to the world, refusing remembers the round, neither while it would change a running turn", () => {
  const handler = advisor.slice(advisor.indexOf("const handleForeignDesk = React.useCallback"));
  const end = handler.indexOf("}, [updateMessages]);");
  const body = handler.slice(0, end);
  assert.match(body, /decision === "accepted" && isSimulationBusy\(\)/);
  assert.match(body, /withForeignDesk\(world, player, line, \{ round, date/);
  assert.match(body, /withForeignDeskDeclined\(world, player, round\)/);
  assert.match(body, /normalizeForeignDeskLine\(line\)/);
});

test("the offer is marked as made when the advisor's reply arrives, so it is not repeated at once", () => {
  assert.match(advisor, /withForeignDeskOffered\(world, askerCountry, Number\(gameRound\) \|\| 0\)/);
  assert.match(advisor, /foreignDeskOffer && threadId === CHIEF_ADVISOR_THREAD && !recipient/);
});

test("the Actions panel shows the ministry with its line, and takes it back", () => {
  assert.match(actions, /const ForeignMinistry = \(\{ country, isOpen \}\) =>/);
  assert.match(actions, /<ForeignMinistry country=\{game\.country\} isOpen=\{isOpen\} \/>/);
  const badge = actions.slice(actions.indexOf("const ForeignMinistry = ("), actions.indexOf("// The panel's two tabs"));
  assert.match(badge, /activeForeignDesk\(world, country\)/);
  assert.match(badge, /mutateWorldState\(\(world\) => withoutForeignDesk\(world, country\)\)/, "read and written inside the queue");
  assert.match(badge, /Take back/);
  assert.match(badge, /isSimulationBusy\(\)/);
  assert.match(badge, /if \(!country \|\| !line\) return null;/, "nothing is drawn while no ministry is in charge");
});
