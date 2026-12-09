/*! Open Historia — Play style: how much of the world is written at length © 2026 Nicholas Krol, AGPL-3.0-or-later (see LICENSE). */
// Run the tests: node --test src/Game/AI/playStyle.test.js
//
// A player chooses, per game, how the world is told to them. Classic is the
// game as it has always been: the whole world, written at length. Domestic is
// for a player who came to build their own country: their country is written in
// full, the rest of the world keeps living but is told in a few lines, and the
// routine business with other powers is not pressed on them as letters.
//
// The choice is kept in the feature registry (server/gameFeatures.js
// `playStyle`), as Player focus is, and reaches the model two ways: numbers the
// engine applies (the pace here, idle diplomacy's chance in the registry) and
// one block in the turn's live records (gameplay.js buildJumpLiveState), which
// says what was chosen and outranks the scenario's guidance about the length of
// an event. The author's priority rules still outrank it.
//
// Import-free: the rules on plain data, tested under bare node.

const asText = (value) => String(value ?? "").trim();

export const PLAY_STYLES = Object.freeze([
  Object.freeze({ key: "classic", label: "Classic" }),
  Object.freeze({ key: "domestic", label: "Domestic" }),
]);

export const PLAY_STYLE_DEFAULT = "classic";

export const normalizePlayStyle = (value) => {
  const key = asText(value).toLowerCase();
  return PLAY_STYLES.some((style) => style.key === key) ? key : PLAY_STYLE_DEFAULT;
};

// What a style does to the number of events a period is asked for, on top of
// the author's pace (worldDirection.js scaleEventRange).
export const PLAY_STYLE_PACE_SCALE = Object.freeze({ classic: 1, domestic: 0.75 });

// The pace, in percent, a period is asked for: the author's pace (100 when the
// scenario has no world direction, or its pace is not a number) under the
// style's scale. It does not depend on a direction existing: a scenario that
// switched World direction off still plays the style it was given.
export const effectiveEventPace = (direction, style) => {
  const author = Number(direction?.eventPace);
  const base = Number.isFinite(author) ? author : 100;
  return Math.round(base * (PLAY_STYLE_PACE_SCALE[normalizePlayStyle(style)] ?? 1));
};

// i18n-ignore: the model's instructions, never shown.
export const buildPlayStyleDirective = ({ style, playerPolity = "" } = {}) => {
  if (normalizePlayStyle(style) !== "domestic") return "";
  const player = asText(playerPolity) || "the player's polity";
  return [
    "[Play Style — Domestic, chosen by the player]",
    `The player chose to play ${player}'s own affairs: its economy, supply, transport, finances, institutions and domestic order. This choice outranks any guidance above about how long an event should be, and about how much of the period belongs to the wider world.`,
    `  • ${player}: its orders, its country and what is done to it are written in full, as usual.`,
    `  • The rest of the world keeps living: wars, coups, treaties, elections and crises happen as they would, and every consequence is recorded in full in the event's impacts (units, borders, relations, agreements). A development that does not touch ${player} (not a neighbour, a partner, a rival of the moment, or a war on its border) is written as a short event of two or three sentences, not an article. One that does touch ${player} is written in full.`,
    "  • Name few people. When a new person appears, say in half a sentence who they are, and leave out the small disputes of officials that change nothing the player does.",
    `  • Prefer what changes ${player}'s economy, supply, transport, finances and domestic order over cabinet arithmetic, parliamentary detail and the politics of other countries.`,
    `  • Do not turn routine approaches from other powers (a request, a probe, a note, an exchange of views) into letters or chats with the player: write what ${player}'s foreign ministry did, in one line. Open a chat with the player only for what binds the state: an ultimatum, a treaty proposal, a cession, a declaration of war, or a request that needs the player's own word.`,
  ].join("\n");
};

// Whether the Events panel folds this event to its title and a line. Only an
// event that is neither the player's nor a turning point: the player's own
// (playerRelated, or the kind the simulator writes for them), a notable or major
// one, and the game's backstory are always shown whole.
export const isFoldedWorldEvent = (event) => {
  if (!event || typeof event !== "object") return false;
  if (event.playerRelated === true || event.notable === true) return false;
  if (asText(event.importance).toLowerCase() === "major") return false;
  if (asText(event.kind).toLowerCase() === "player") return false;
  if (asText(event.source).toLowerCase() === "pregame") return false;
  return true;
};

// The line a folded card shows: the first sentence of the event's first
// paragraph (headings and quotation lines skipped, emphasis marks dropped),
// clipped at a word to `max` characters with an ellipsis. "" for no text.
export const eventTeaser = (description, max = 160) => {
  const lines = String(description ?? "").split(/\r?\n/);
  const paragraph = [];
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) {
      if (paragraph.length) break;
      continue;
    }
    if (/^(#|>)/.test(line)) continue;
    paragraph.push(line.replace(/^[-*+]\s+/, "").replace(/[*_`]/g, ""));
  }
  const text = paragraph.join(" ").replace(/\s+/g, " ").trim();
  if (!text) return "";
  const sentence = /^.*?[.!?…](?=\s|$)/.exec(text)?.[0] ?? text;
  if (sentence.length <= max) return sentence;
  let cut = sentence.slice(0, max);
  if (!/\s/.test(sentence[max]) && cut.lastIndexOf(" ") > max / 2) cut = cut.slice(0, cut.lastIndexOf(" "));
  return `${cut.trimEnd()}…`;
};
