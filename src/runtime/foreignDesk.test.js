/*! Open Historia — the foreign ministry: tests © 2026 Nicholas Krol, AGPL-3.0-or-later (see LICENSE). */
// Run the tests: node --test src/runtime/foreignDesk.test.js
import test from "node:test";
import assert from "node:assert/strict";

import {
  FOREIGN_DESK_LINE_MAX,
  activeForeignDesk,
  describeForeignDeskForAdvisor,
  describeForeignDeskForSimulation,
  describeForeignDeskOfferForAdvisor,
  foreignDeskOfferDue,
  foreignDeskOf,
  normalizeForeignDesks,
  personalPowers,
  recentOrders,
  waitingLetters,
  withForeignDesk,
  withForeignDeskDeclined,
  withForeignDeskOffered,
  withoutForeignDesk,
} from "./foreignDesk.js";

const LINE = "Neutrality, loans against security, no commitments in the Balkans.";

// A chat of the player with a power: the power wrote last unless `last` says otherwise.
const chat = (power, roles, extra = {}) => ({
  id: `c-${power}`,
  countries: [{ name: power, code: power.slice(0, 3).toUpperCase() }],
  messages: roles.map((role, index) => ({ id: `m${index}`, role, text: "x", speaker: role === "user" ? "Player" : power })),
  source: "manual",
  status: "open",
  ...extra,
});
const order = (source) => ({ id: `o-${Math.random()}`, source, status: "planned" });

test("a world saved before the ministry reads as having none", () => {
  assert.deepEqual(normalizeForeignDesks(undefined), {});
  assert.deepEqual(normalizeForeignDesks("garbage"), {});
  assert.equal(foreignDeskOf({}, "France"), null);
  assert.equal(activeForeignDesk({}, "France"), null);
});

test("handing business over keeps a line for the polity, and taking it back keeps the line but stops it", () => {
  let world = withForeignDesk({}, "France", `  ${LINE}  `, { round: 4, date: "1936-05-01" });
  assert.deepEqual(world.foreignDesk, { France: { active: true, line: LINE, since: { round: 4, date: "1936-05-01" }, declined: 0, offered: 0 } });
  assert.equal(activeForeignDesk(world, "france").line, LINE, "the polity is found whatever its case");
  world = withoutForeignDesk(world, "France");
  assert.equal(world.foreignDesk.France.active, false);
  assert.equal(world.foreignDesk.France.line, LINE, "the line is kept so it can be offered again");
  assert.equal(activeForeignDesk(world, "France"), null);
});

test("a line is one short paragraph: trimmed, folded to one line and cut; an empty line hands nothing over", () => {
  const long = withForeignDesk({}, "France", `${"word ".repeat(200)}`, { round: 1 });
  assert.ok(long.foreignDesk.France.line.length <= FOREIGN_DESK_LINE_MAX);
  assert.equal(withForeignDesk({}, "France", "line one\n\nline   two", { round: 1 }).foreignDesk.France.line, "line one line two");
  assert.deepEqual(withForeignDesk({}, "France", "   ", { round: 1 }), {});
  assert.deepEqual(withForeignDesk({}, "", LINE, { round: 1 }), {});
});

test("a refusal and an offer are remembered by round, and handing over clears the refusal", () => {
  let world = withForeignDeskOffered({}, "France", 6);
  assert.equal(world.foreignDesk.France.offered, 6);
  assert.equal(world.foreignDesk.France.active, false);
  world = withForeignDeskDeclined(world, "France", 6);
  assert.equal(world.foreignDesk.France.declined, 6);
  world = withForeignDesk(world, "France", LINE, { round: 9 });
  assert.equal(world.foreignDesk.France.declined, 0);
});

test("the stored shape is read back whole, and a record with nothing in it is dropped", () => {
  const read = normalizeForeignDesks({
    France: { active: true, line: LINE, since: { round: 4, date: "1936-05-01" }, declined: 2, offered: 3 },
    Spain: { active: true, line: "" },
    "": { active: true, line: LINE },
    Italy: "not an object",
  });
  assert.deepEqual(Object.keys(read), ["France"]);
  assert.deepEqual(read.France, { active: true, line: LINE, since: { round: 4, date: "1936-05-01" }, declined: 2, offered: 3 });
  // A refusal with no line is still a record: the advisor must not ask again.
  assert.deepEqual(normalizeForeignDesks({ Spain: { declined: 5 } }).Spain, { active: false, line: "", declined: 5, offered: 0 });
});

test("the recent orders are the pending ones, then the kept turns', newest first, at most the limit", () => {
  const world = { simulationHistory: [
    { plannedActions: [{ source: "advisor" }, { source: "manual" }] },
    { plannedActions: [{ source: "advisor" }] },
  ] };
  const actions = [
    { source: "manual", status: "planned", createdAt: "2026-01-01T10:00:00Z" },
    { source: "advisor", status: "planned", createdAt: "2026-01-02T10:00:00Z" },
    { source: "advisor", status: "resolved", createdAt: "2026-01-03T10:00:00Z" },
  ];
  assert.deepEqual(recentOrders(world, actions, 5).map((entry) => entry.source), ["advisor", "manual", "advisor", "manual", "advisor"]);
  assert.equal(recentOrders(world, actions, 2).length, 2);
  assert.deepEqual(recentOrders({}, [], 5), []);
});

test("a letter is waiting when the power wrote last in an open thread of the player's; advisors and institutions are not letters", () => {
  const chats = [
    chat("Germany", ["user", "leader"]),
    chat("Italy", ["leader", "user"]),
    chat("Spain", ["leader"]),
    chat("Poland", ["leader"], { status: "closed" }),
    chat("Chief of Staff", ["user", "leader"], { source: "advisor" }),
    chat("League", ["leader"], { institutionId: "league" }),
    chat("Austria", [], {}),
  ];
  assert.equal(waitingLetters(chats), 2);
  assert.equal(waitingLetters(null), 0);
});

test("the powers the player writes to themselves are those with a message of theirs among a thread's last four", () => {
  const chats = [
    chat("Germany", ["leader", "user", "leader"]),
    chat("Italy", ["leader", "leader", "leader", "leader", "leader"]),
    chat("Spain", ["user", "leader", "leader", "leader", "leader"]),
    chat("Chief of Staff", ["user", "leader"], { source: "advisor" }),
  ];
  assert.deepEqual(personalPowers(chats), ["Germany"]);
});

test("the offer is due with three advisor orders of the last five and two letters waiting, and not otherwise", () => {
  const base = {
    world: {},
    player: "France",
    actions: [order("advisor"), order("manual"), order("advisor"), order("advisor"), order("manual")],
    chats: [chat("Germany", ["leader"]), chat("Italy", ["user", "leader"])],
    round: 10,
  };
  assert.equal(foreignDeskOfferDue(base), true);
  assert.equal(foreignDeskOfferDue({ ...base, actions: [order("advisor"), order("advisor"), order("manual"), order("manual"), order("manual")] }), false, "two advisor orders are not enough");
  assert.equal(foreignDeskOfferDue({ ...base, chats: [chat("Germany", ["leader"])] }), false, "one letter is not enough");
  // Only the newest five count: these three advisor orders are older than five others.
  assert.equal(foreignDeskOfferDue({ ...base, actions: [order("advisor"), order("advisor"), order("advisor"), order("manual"), order("manual"), order("manual"), order("manual"), order("manual")] }), false);
});

test("the advisor does not offer while a desk is on, after a refusal, or soon after the last offer", () => {
  const base = {
    player: "France",
    actions: [order("advisor"), order("advisor"), order("advisor")],
    chats: [chat("Germany", ["leader"]), chat("Italy", ["leader"])],
    round: 20,
  };
  const due = (world, round = 20) => foreignDeskOfferDue({ ...base, world, round });
  assert.equal(due({}), true);
  assert.equal(due(withForeignDesk({}, "France", LINE, { round: 3 })), false, "a desk is on");
  assert.equal(due(withoutForeignDesk(withForeignDesk({}, "France", LINE, { round: 3 }), "France")), true, "taken back, it may be offered again");
  assert.equal(due(withForeignDeskDeclined({}, "France", 15)), false, "refused five rounds ago");
  assert.equal(due(withForeignDeskDeclined({}, "France", 12)), true, "refused eight rounds ago");
  assert.equal(due(withForeignDeskOffered({}, "France", 18)), false, "offered two rounds ago");
  assert.equal(due(withForeignDeskOffered({}, "France", 17)), true);
  assert.equal(due({ foreignDesk: { Spain: { active: true, line: LINE } } }), true, "another polity's desk is not ours");
});

test("the turn is told the line, what the ministry may and may not do, and who the player writes to themselves", () => {
  const entry = withForeignDesk({}, "France", LINE, { round: 4 }).foreignDesk.France;
  const text = describeForeignDeskForSimulation(entry, "France", { personally: ["Germany", "Italy"] });
  assert.ok(text.startsWith("[Foreign Ministry — handles routine foreign business for the player]"));
  assert.ok(text.includes(LINE));
  assert.ok(text.includes("France"));
  assert.match(text, /a request, a probe, a note, an exchange of views/);
  assert.match(text, /one short event|one line/);
  assert.match(text, /signs, cedes and declares nothing/);
  assert.match(text, /an ultimatum, a treaty proposal, a cession, a declaration of war/);
  assert.match(text, /outranks any guidance above/);
  assert.match(text, /handling these powers personally[^.]*Germany, Italy/);
  assert.equal(describeForeignDeskForSimulation(null, "France"), "");
  assert.equal(describeForeignDeskForSimulation({ active: false, line: LINE }, "France"), "");
  assert.equal(describeForeignDeskForSimulation({ active: true, line: "" }, "France"), "");
  assert.doesNotMatch(describeForeignDeskForSimulation(entry, "France"), /handling these powers personally/, "no list without powers");
});

test("the advisor is told to offer once, with a drafted line in a fenced block, and is told when the ministry is on", () => {
  const offer = describeForeignDeskOfferForAdvisor();
  assert.ok(offer.startsWith("[Foreign Ministry — to offer]"));
  assert.match(offer, /```foreigndesk/);
  assert.match(offer, /"line"/);
  assert.match(offer, /your own voice/);
  assert.match(offer, /binds the state/);
  assert.match(offer, /write to any power personally/);
  const on = describeForeignDeskForAdvisor({ active: true, line: LINE });
  assert.ok(on.startsWith("[Our Foreign Ministry]"));
  assert.ok(on.includes(LINE));
  assert.match(on, /Actions/);
  assert.equal(describeForeignDeskForAdvisor({ active: false, line: LINE }), "");
  assert.equal(describeForeignDeskForAdvisor(null), "");
});
