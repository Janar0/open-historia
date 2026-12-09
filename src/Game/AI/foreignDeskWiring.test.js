/*! Open Historia — the foreign ministry's wiring into the turn and the advisor: tests © 2026 Nicholas Krol, AGPL-3.0-or-later (see LICENSE). */
// Run: node --test src/Game/AI/foreignDeskWiring.test.js
//
// gameplay.js and main.jsx cannot be imported without the whole app, so, as
// playStyleWiring.test.js does, they are read as source. foreignDesk.test.js
// pins the rules and the texts.

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read = (file) => fs.readFileSync(new URL(file, import.meta.url), "utf8");
const gameplay = read("./gameplay.js");
const main = read("./main.jsx");

test("the turn is told what the ministry handles, right after the standing goal and before the focus", () => {
  assert.match(gameplay, /import \{[^}]*activeForeignDesk[^}]*describeForeignDeskForSimulation[^}]*personalPowers[^}]*\} from "\.\.\/\.\.\/runtime\/foreignDesk\.js"/);
  const goal = gameplay.indexOf("const goal = await playerGoalBlock(");
  const ministry = gameplay.indexOf("const ministry = await foreignDeskBlock(");
  const focus = gameplay.indexOf("const focusDirective = normalizeString(variables?.playerFocusDirective);");
  assert.ok(goal > 0 && ministry > goal && focus > ministry, "goal, then ministry, then focus");
  assert.match(gameplay.slice(ministry, focus), /if \(ministry\) blocks\.push\(ministry\);/);
});

test("the block names the powers the player writes to themselves, from the chats as they are", () => {
  const block = gameplay.slice(gameplay.indexOf("const foreignDeskBlock = async"), gameplay.indexOf("const runJsonTask = async"));
  assert.match(block, /readJson\(JSON_URLS\.world/);
  assert.match(block, /readJson\(JSON_URLS\.chat/);
  assert.match(block, /activeForeignDesk\(raw, player\)/);
  assert.match(block, /personally: personalPowers\(chats\)/);
});

test("while the ministry is on, the unprompted notes between turns stop", () => {
  const idle = gameplay.slice(gameplay.indexOf("export const maybeSendIdleDiplomacy = async"));
  const gate = idle.indexOf("if (!(pulseChance > 0)) return null;");
  const desk = idle.indexOf("activeForeignDesk(");
  const roll = idle.indexOf("const roll = Math.random();");
  assert.ok(gate > 0 && desk > gate && roll > desk, "checked before the pulse rolls");
});

test("the advisor is told to offer the ministry when it is due, and that it is on when it is", () => {
  assert.match(main, /import \{[^}]*describeForeignDeskForAdvisor[^}]*describeForeignDeskOfferForAdvisor[^}]*foreignDeskOfferDue[^}]*\} from "\.\.\/\.\.\/runtime\/foreignDesk\.js"/);
  assert.match(main, /describeForeignDeskForAdvisor\(activeForeignDesk\(worldData, gameData\?\.country\)\)/);
  assert.match(main, /foreignDeskOfferDue\(\{ world: worldData, player: gameData\?\.country, actions: actionData, chats: chatData, round: Number\(gameData\?\.round\) \|\| 0 \}\)/);
  assert.match(main, /describeForeignDeskOfferForAdvisor\(\)/);
});
