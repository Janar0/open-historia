# Foreign Ministry Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (this plan was executed in one session). Steps use checkbox (`- [ ]`) syntax.

**Goal:** When a player hands everything to the advisor and has letters from other powers waiting, the advisor offers to put the foreign ministry in charge of routine foreign business; while it is, the turn does not turn routine approaches into letters, and whatever binds the state still reaches the player.

**Architecture:** One import-free rules module (`src/runtime/foreignDesk.js`) holds the state (`world.foreignDesk[polity]`), the native offer detection, and the three texts (the turn's block, the advisor's offer, the advisor's note when it is on). The state mirrors `world.playerGoals` (kept outside the turn, renamed with the polity). The advisor offers in a fenced ```foreigndesk block the panel draws as a card with an editable line. The Actions panel shows a badge with Take back.

**Tech Stack:** plain JS rules under `node --test`; React for the card and the badge.

**Spec:** `docs/superpowers/specs/2026-12-09-play-style-and-faster-turns-design.md`, Part 3 and "Left to the builder".

## Global Constraints

- State: `world.foreignDesk[polity] = { active, line, since, declined }`, plus `offered` (my addition: the round the card was last drawn, so the advisor does not offer in every reply).
- Offer detection is native and costs no request: at least 3 of the last 5 orders came from the advisor (`source: "advisor"`) and at least 2 letters from other powers are waiting; not when a desk is active, not within 8 rounds of a refusal, not within 3 rounds of the last offer.
- The turn's block heading is exactly `[Foreign Ministry — handles routine foreign business for the player]`.
- Nothing binding is signed, ceded or declared by the ministry; the player's own chats are never blocked.
- Works in Classic and Domestic alike.
- No AI attribution in commits (`docs/conventions.md` §4); a plain minor notice only (the owner does not want themed notices); new interface strings sorted into `public/lang/catalog-en.json`.

## Review Focus

- A game saved before this has no `foreignDesk`: it reads as no desk and nothing changes.
- A reworded or cleared line, a polity renamed mid-game: the entry follows the rename (`server/polityRename.js`).
- Undoing a skip does not undo the delegation (kept outside the turn, like the goal).
- A power the player writes to personally is named as outside the ministry's reach, so the player's own correspondence is never intercepted.
- The advisor is not told to offer when a desk is active, was refused lately or was offered lately; a malformed ```foreigndesk block draws nothing and does not break the reply.

---

### Task 1: The rules module

**Files:** Create `src/runtime/foreignDesk.js`, `src/runtime/foreignDesk.test.js`.

**Interfaces — Produces:** `FOREIGN_DESK_LINE_MAX`, `normalizeForeignDesks(value)`, `foreignDeskOf(world, player)`, `activeForeignDesk(world, player)`, `withForeignDesk(world, player, line, { round, date })`, `withoutForeignDesk(world, player)`, `withForeignDeskOffered(world, player, round)`, `withForeignDeskDeclined(world, player, round)`, `recentOrders(world, actions, limit)`, `waitingLetters(chats)`, `personalPowers(chats, player)`, `foreignDeskOfferDue({ world, player, actions, chats, round })`, `describeForeignDeskForSimulation(entry, player, { personally })`, `describeForeignDeskForAdvisor(entry)`, `describeForeignDeskOfferForAdvisor()`.

- [ ] Write the tests (state, thresholds, texts), run, see them fail.
- [ ] Implement; run, see them pass.

### Task 2: The world carries it

**Files:** Modify `src/runtime/gameState.js` (default, normalizer, `STATE_OUTSIDE_THE_TURN`), `server/polityRename.js`, `src/Game/AI/gameplay.js` (restore keeps it). Test: `src/runtime/foreignDesk.test.js`, `server/polityRename.test.js`.

- [ ] Tests: a world round-trips the field; rename carries it; a restore keeps the live desk.
- [ ] Implement.

### Task 3: The turn is told, and idle notes stop

**Files:** Modify `src/Game/AI/gameplay.js` (a `foreignDeskBlock` beside `playerGoalBlock`, pushed after the standing goal; idle diplomacy skips an active desk). Test: `src/Game/AI/foreignDeskWiring.test.js` (source-text).

- [ ] Test, implement.

### Task 4: The advisor offers

**Files:** Modify `src/Game/AI/main.jsx` (directives: the offer when due, the note when on), `src/Game/GameUI/advisorReply.js` (`foreigndesk` fence → `foreignDeskOffer: { line }`), `src/Game/GameUI/advisor.jsx` (card: editable line, hand over, not now; marks `offered`), `src/Game/GameUI/actions.jsx` (badge with Take back). Tests: `src/Game/GameUI/advisorReply.test.js`, `src/Game/GameUI/foreignDeskUi.test.js` (source-text).

- [ ] Tests, implement.

### Task 5: Notice, docs, whole check

**Files:** `src/Game/GameUI/updates/notes.js`, `public/lang/catalog-en.json`, `docs/ai-overview.md`, `docs/ai-prompts.md`, `docs/game-ui.md`.

- [ ] Add the notice and the strings, update the docs, run the whole suite, build, look at it in the browser.
