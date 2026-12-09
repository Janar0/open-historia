/*! Open Historia — the foreign ministry: routine foreign business, handed over © 2026 Nicholas Krol, AGPL-3.0-or-later (see LICENSE). */
// Run the tests: node --test src/runtime/foreignDesk.test.js
//
// A player who came to build their own country does not want a letter for every
// request, probe and note another power sends. When they hand everything to
// the advisor and letters are waiting, the advisor offers to put the foreign
// ministry in charge of the routine: it answers such approaches along a
// standing line the player sets (or accepts as drafted), written as a line of
// an event, and whatever binds the state — an ultimatum, a treaty, a cession,
// a declaration of war, a request for the player's own word — still reaches
// the player. The player's own letters are never blocked, and the ministry can
// be taken back at any time.
//
// Kept in the world (`world.foreignDesk`, keyed by the polity's name like
// `world.playerGoals`, so a rename carries it), outside the turn: undoing a
// skip does not undo who handles the foreign business.
//
//   { active, line, since?: { round, date }, declined, offered }
//
// `declined` and `offered` are the rounds the player last refused, and the
// advisor last drew its offer, so it is not repeated in every reply.
//
// Import-free: the rules on plain data, tested under bare node.

export const FOREIGN_DESK_LINE_MAX = 400;

// The offer is due with this many of the newest orders sent from the advisor's
// suggestions, and this many letters waiting (the design's first guess).
export const FOREIGN_DESK_ORDERS_WINDOW = 5;
export const FOREIGN_DESK_ORDERS_FROM_ADVISOR = 3;
export const FOREIGN_DESK_LETTERS_WAITING = 2;
// Rounds before the advisor asks again after a refusal, and after an offer.
export const FOREIGN_DESK_REASK_AFTER_REFUSAL = 8;
export const FOREIGN_DESK_REASK_AFTER_OFFER = 3;

const asText = (value) => String(value ?? "").replace(/\s+/g, " ").trim();
const fold = (value) => asText(value).toLowerCase();
const rounds = (value) => (Number.isFinite(Number(value)) && Number(value) > 0 ? Math.trunc(Number(value)) : 0);
const wording = (line) => asText(line).slice(0, FOREIGN_DESK_LINE_MAX).trim();

// A standing line as it is kept: one short paragraph. Empty when there is none.
export const normalizeForeignDeskLine = (line) => (typeof line === "string" ? wording(line) : "");

const normalizeEntry = (entry) => {
  if (!entry || typeof entry !== "object" || Array.isArray(entry)) return null;
  const line = wording(entry.line);
  const declined = rounds(entry.declined);
  const offered = rounds(entry.offered);
  if (!line && !declined && !offered) return null;
  const round = rounds(entry.since?.round);
  const date = asText(entry.since?.date);
  return {
    active: entry.active === true && Boolean(line),
    line,
    ...(round || date ? { since: { ...(round ? { round } : {}), ...(date ? { date } : {}) } } : {}),
    declined,
    offered,
  };
};

export const normalizeForeignDesks = (value) => {
  const out = {};
  if (!value || typeof value !== "object" || Array.isArray(value)) return out;
  for (const [polity, entry] of Object.entries(value)) {
    const name = asText(polity);
    const read = name ? normalizeEntry(entry) : null;
    if (read) out[name] = read;
  }
  return out;
};

const keyOf = (desks, player) => Object.keys(desks).find((name) => fold(name) === fold(player));

// The player's polity's record, or null.
export const foreignDeskOf = (world, player) => {
  const desks = normalizeForeignDesks(world?.foreignDesk);
  const key = keyOf(desks, player);
  return key ? desks[key] : null;
};

// The record while the ministry is in charge (it has a line), else null.
export const activeForeignDesk = (world, player) => {
  const entry = foreignDeskOf(world, player);
  return entry?.active && entry.line ? entry : null;
};

const changed = (world, player, change) => {
  const name = asText(player);
  if (!name) return world;
  const desks = normalizeForeignDesks(world?.foreignDesk);
  const key = keyOf(desks, name) ?? name;
  const next = normalizeEntry({ ...(desks[key] ?? {}), ...change(desks[key] ?? {}) });
  const rest = { ...desks };
  if (next) rest[key] = next;
  else delete rest[key];
  return { ...world, foreignDesk: rest };
};

// The world with the ministry put in charge on this line. An empty line hands
// nothing over.
export const withForeignDesk = (world, player, line, { round = 0, date = "" } = {}) => {
  const text = wording(line);
  if (!text || !asText(player)) return world;
  return changed(world, player, () => ({ active: true, line: text, since: { round, date }, declined: 0 }));
};

// The ministry taken back: it stops, and its line is kept to be offered again.
export const withoutForeignDesk = (world, player) => changed(world, player, () => ({ active: false }));

// The round the advisor's offer was drawn, and the round the player refused it.
export const withForeignDeskOffered = (world, player, round) => changed(world, player, () => ({ offered: rounds(round) }));
export const withForeignDeskDeclined = (world, player, round) => changed(world, player, () => ({ declined: rounds(round) }));

// The player's newest orders, newest first: the pending ones (the list is
// appended to, so the last is the newest, or the dated one), then those the kept
// turns carried out, newest turn first.
export const recentOrders = (world, actions, limit = FOREIGN_DESK_ORDERS_WINDOW) => {
  const pending = (Array.isArray(actions) ? actions : [])
    .map((entry, index) => ({ entry, index }))
    .filter(({ entry }) => entry && typeof entry === "object" && (entry.status ?? "planned") === "planned")
    .sort((a, b) => String(b.entry.createdAt ?? "").localeCompare(String(a.entry.createdAt ?? "")) || b.index - a.index)
    .map(({ entry }) => entry);
  const kept = (Array.isArray(world?.simulationHistory) ? world.simulationHistory : [])
    .flatMap((turn) => (Array.isArray(turn?.plannedActions) ? turn.plannedActions : []))
    .filter((entry) => entry && typeof entry === "object");
  return [...pending, ...kept].slice(0, Math.max(0, limit));
};

const foreignThreads = (chats) => (Array.isArray(chats) ? chats : []).filter((chat) =>
  chat && typeof chat === "object" && chat.source !== "advisor" && !chat.institutionId && (chat.status ?? "open") === "open");

// How many letters from other powers wait for the player: an open thread of
// theirs where the other side wrote last.
export const waitingLetters = (chats) => foreignThreads(chats).filter((chat) => {
  const last = Array.isArray(chat.messages) ? chat.messages.at(-1) : null;
  return last && last.role !== "user" && last.role !== "system";
}).length;

// The powers the player writes to themselves: a message of theirs among a
// thread's last four. The ministry does not answer for them.
export const personalPowers = (chats) => {
  const names = [];
  for (const chat of foreignThreads(chats)) {
    const recent = Array.isArray(chat.messages) ? chat.messages.slice(-4) : [];
    if (!recent.some((message) => message?.role === "user")) continue;
    for (const country of Array.isArray(chat.countries) ? chat.countries : []) {
      const name = asText(typeof country === "string" ? country : country?.name);
      if (name && !names.includes(name)) names.push(name);
    }
  }
  return names;
};

// Whether the advisor is to offer the ministry in its next reply (native, no
// request): the player sends the advisor's suggestions as their orders and has
// letters waiting, and has neither a ministry in charge nor a refusal or an
// offer too recent to ask again.
export const foreignDeskOfferDue = ({ world = {}, player = "", actions = [], chats = [], round = 0 } = {}) => {
  const entry = foreignDeskOf(world, player);
  const now = rounds(round);
  if (entry?.active) return false;
  if (entry?.declined && now - entry.declined < FOREIGN_DESK_REASK_AFTER_REFUSAL) return false;
  if (entry?.offered && now - entry.offered < FOREIGN_DESK_REASK_AFTER_OFFER) return false;
  const fromAdvisor = recentOrders(world, actions, FOREIGN_DESK_ORDERS_WINDOW).filter((order) => order.source === "advisor").length;
  return fromAdvisor >= FOREIGN_DESK_ORDERS_FROM_ADVISOR && waitingLetters(chats) >= FOREIGN_DESK_LETTERS_WAITING;
};

// The time skip's block: the ministry's line, what it may and may not do, and
// the powers the player deals with themselves.
// i18n-ignore: the model's instructions, never shown.
export const describeForeignDeskForSimulation = (entry, player, { personally = [] } = {}) => {
  const line = wording(entry?.line);
  if (!entry?.active || !line) return "";
  const who = asText(player) || "The player";
  const own = (Array.isArray(personally) ? personally : []).map(asText).filter(Boolean);
  return [
    "[Foreign Ministry — handles routine foreign business for the player]",
    `${who} has put the foreign ministry in charge of routine business with other powers, on this standing line: "${line}". This outranks any guidance above about bringing every offer to the player's door.`,
    `  • A routine approach from another power (a request, a probe, a note, an exchange of views) is answered by the ministry along that line, and written as one short event or one line inside an event: what the ministry said and did. Do not turn it into a chat with the player, and do not make the player answer it.`,
    "  • The ministry signs, cedes and declares nothing. Whatever binds the state still reaches the player, as a chat or an event they decide: an ultimatum, a treaty proposal, a cession, a declaration of war, or a request that needs the player's own word.",
    "  • The player may write to any power at any time and is always answered as usual.",
    ...(own.length ? [`  • The player is handling these powers personally, so their approaches reach the player as letters and the ministry does not answer for them: ${own.join(", ")}.`] : []),
  ].join("\n");
};

// The advisor's note while the ministry is on: what the leader has set.
// i18n-ignore: the model's instructions, never shown.
export const describeForeignDeskForAdvisor = (entry) => {
  const line = wording(entry?.line);
  if (!entry?.active || !line) return "";
  return [
    "[Our Foreign Ministry]",
    `The leader has put the foreign ministry in charge of routine foreign business, on this standing line: "${line}". Routine approaches from other powers are answered by it and reach the leader as a line in the events; whatever binds the state still comes to the leader. Do not offer this again. If the leader asks about a foreign approach, say what the ministry did. The leader can take the ministry back in the Actions panel.`,
  ].join("\n");
};

// The advisor's instruction when the offer is due: offer it, once, in its own
// voice, with the line drafted in a fenced block the panel turns into a card the
// leader can edit and accept.
// i18n-ignore: the model's instructions, never shown.
export const describeForeignDeskOfferForAdvisor = () => [
  "[Foreign Ministry — to offer]",
  "The leader has been sending your suggestions on as orders, and letters from other powers are waiting. In this reply, as part of your advice and in your own voice, offer to put the foreign ministry in charge of the routine business with other powers: it would answer requests, probes, notes and exchanges of views along a standing line, so they stop reaching the leader as letters. Whatever binds the state (an ultimatum, a treaty, a cession, a declaration of war, a request that needs the leader's own word) would still come to the leader, who can write to any power personally at any time and take the ministry back whenever they like.",
  "Draft the line in one sentence, from the leader's standing goal and the state of affairs (for example \"Neutrality, loans against security, no commitments in the Balkans.\") and put it in a fenced block after your advice, exactly like this:",
  "```foreigndesk",
  "{\"line\": \"The line, one sentence.\"}",
  "```",
  "Offer it once, briefly. The leader will edit or accept the line on a card; do not ask them to type it.",
].join("\n");
