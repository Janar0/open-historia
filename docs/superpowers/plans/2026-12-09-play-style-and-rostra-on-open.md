# Play style and Rostra on open — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A per-game Domestic play style (the world kept alive but written short, no routine letters, fewer events, no idle diplomacy), and Rostra's posts written when the player opens it instead of inside every turn.

**Architecture:** `playStyle` is a feature in the registry like `playerFocus`; a small pure module (`src/Game/AI/playStyle.js`) holds the rules and the directive text; `gameplay.js` adds the directive to the turn's live records and scales the pace; the Events panel folds world cards; Rostra reuses `generateRostraPosts` on open and the skip's tool drops `socialPosts`.

**Tech Stack:** plain JS/JSX, node:test (`node --test`), the feature registry in `server/gameFeatures.js`.

**Spec:** `docs/superpowers/specs/2026-12-09-play-style-and-faster-turns-design.md` (parts 1 and 2). Parts 3–5 (foreign ministry, two requests at once, cache) get their own plans.

## Global Constraints

- Classic plays exactly as before: with `playStyle` absent or `classic`, a turn's prompt and the pace are byte-identical to today's. The one exception is part 2, which applies to both styles.
- Settings are kept with the game in the feature registry; the scenario sets where a new game starts; the game overrides it (as `playerFocus`).
- The style block never outranks the author's priority rules; it does outrank scenario guidance about event length.
- Pace under Domestic is multiplied by 0.75 (`PLAY_STYLE_PACE_SCALE.domestic`); idle diplomacy's chance per minute is 0.
- New interface strings go in `public/lang/catalog-en.json`, sorted. An update note goes at the top of `NEW_UPDATES` in `src/Game/GameUI/updates/notes.js`: a plain minor card of 3 to 6 lines, no themed banners (the owner's standing wish for this fork).
- No gradients anywhere (`src/noGradients.test.js`).
- A turn lands whole or not at all; nothing here adds a request to a turn.

## Review Focus

- A game saved before this feature has no `playStyle`: it must read as Classic (`playStyleOf(undefined)` and `playStyleOf({})` → `"classic"`).
- A scenario that turns World direction off still gets the Domestic pace scale (the pace helper must not depend on a direction existing).
- A world event that is `playerRelated`, `notable` or `major` must never be folded in the Events panel; a folded card must open on a click and by keyboard.
- With Social media off for the game, Rostra on open asks for nothing and the skip's tool is unchanged.
- A poll the player opened must still be answered by the skip even though the skip no longer writes posts.

---

### Task 1: The play style rules

**Files:**
- Create: `src/Game/AI/playStyle.js`
- Test: `src/Game/AI/playStyle.test.js`

**Interfaces:**
- Produces: `PLAY_STYLES` (frozen array of `{ key, label }`: `classic`, `domestic`), `PLAY_STYLE_DEFAULT = "classic"`, `normalizePlayStyle(value) -> "classic" | "domestic"`, `PLAY_STYLE_PACE_SCALE` (`{ classic: 1, domestic: 0.75 }`), `effectiveEventPace(direction, style) -> number` (percent, the author's pace or 100, times the scale, rounded), `buildPlayStyleDirective({ style, playerPolity }) -> string` (`""` for Classic), `isFoldedWorldEvent(event) -> boolean`.

- [ ] **Step 1: Write the failing tests** in `playStyle.test.js`: `normalizePlayStyle("Domestic")` and `("domestic ")` → `"domestic"`, anything else (`undefined`, `"war"`, `7`) → `"classic"`; `effectiveEventPace({ eventPace: 120 }, "domestic")` → `90`; `effectiveEventPace(null, "domestic")` → `75`; `effectiveEventPace(null, "classic")` → `100`; `buildPlayStyleDirective({ style: "classic", playerPolity: "Russia" })` → `""`; the Domestic text starts with `[Play Style — Domestic, chosen by the player]`, names `Russia`, contains `two or three sentences`, `outranks`, and `binds the state`; `isFoldedWorldEvent` is false for `{ playerRelated: true }`, `{ notable: true }`, `{ importance: "major" }` and for an event whose `kind` is `"player"`, true for `{ kind: "world", importance: "minor", playerRelated: false }`.
- [ ] **Step 2:** Run `node --test src/Game/AI/playStyle.test.js`; expect FAIL (module missing).
- [ ] **Step 3:** Implement the module. The directive text (English, it is the model's instructions; mark it `// i18n-ignore`) says, in order: the heading; the player's country gets full events; a development that does not touch `${playerPolity}` (not a neighbour, partner, rival of the moment, or a war on its border) is a short event of two or three sentences whose consequences (units, borders, relations, agreements) are still recorded in full, so the world keeps living; name few people and say in half a sentence who a new one is; prefer what changes the player's economy, supply, transport, finances and domestic order over cabinet arithmetic and parliamentary detail; do not turn routine approaches from other powers into letters to the player, write what the ministry did in one line, and open a chat only for what binds the state (an ultimatum, a treaty proposal, a cession, a declaration of war, a request for the player's own word); this block outranks any guidance above about the length of events.
- [ ] **Step 4:** Run the test; expect PASS.
- [ ] **Step 5: Commit** `feat: the Domestic play style's rules and directive`.

### Task 2: The feature in the registry

**Files:**
- Modify: `server/gameFeatures.js` (new definition after `playerFocus`; `playStyleOf`; `idleDiplomacyChancePerMinute`)
- Modify: `src/runtime/gameFeatures.js` (`getActivePlayStyle`)
- Test: `server/gameFeatures.test.js`

**Interfaces:**
- Consumes: Task 1's `normalizePlayStyle` is not imported by the server file (it stays import-free); the registry validates the choice itself.
- Produces: feature key `playStyle` (`toggleable: false`, setting `level` of type `choice`, options `classic` and `domestic`, default `classic`); `playStyleOf(features) -> string` (`"classic"` unless `features.playStyle.level === "domestic"`); `getActivePlayStyle() -> string`; `idleDiplomacyChancePerMinute(features)` returns `0` under Domestic.

- [ ] **Step 1: Write the failing tests** mirroring the `playerFocus` ones already in `gameFeatures.test.js`: `playStyleOf(undefined)`, `playStyleOf({})`, `playStyleOf({ playStyle: { level: "nonsense" } })` → `"classic"`; `playStyleOf({ playStyle: { level: "domestic" } })` → `"domestic"`; `resolveFeatures(scenario, { playStyle: { level: "domestic" } })` keeps a game's override over the scenario's; `idleDiplomacyChancePerMinute({ playStyle: { level: "domestic" }, idleDiplomacy: { enabled: true, averageMinutes: 8 } })` → `0`; Classic with the same idle settings → `1/8`; `FEATURE_KEYS` includes `playStyle`.
- [ ] **Step 2:** Run `node --test server/gameFeatures.test.js`; expect the new tests FAIL.
- [ ] **Step 3:** Add the definition (label "Play style", description saying what Domestic does in plain words, `level` choice with the two options and their descriptions), `playStyleOf`, the idle-diplomacy guard, and `getActivePlayStyle` next to `getActivePlayerFocus`.
- [ ] **Step 4:** Run `node --test server/gameFeatures.test.js server/gameFeaturesPersistence.test.js`; expect PASS.
- [ ] **Step 5: Commit** `feat: play style as a game feature`.

### Task 3: The engine tells the model and scales the pace

**Files:**
- Modify: `src/Game/AI/gameplay.js` (import; the live-records builder near the `playerFocusDirective` push; the three `eventPace` sites)
- Test: `src/Game/AI/playStyleWiring.test.js`

**Interfaces:**
- Consumes: `effectiveEventPace`, `buildPlayStyleDirective` (Task 1), `getActivePlayStyle` (Task 2).

- [ ] **Step 1: Write the failing test** `playStyleWiring.test.js`, in the style of the existing `*Architecture.test.js` files (read the source as text): `gameplay.js` imports `buildPlayStyleDirective` and `effectiveEventPace`; the pace appears as `pace: effectiveEventPace(` at all three former `eventPace` sites and `direction?.eventPace` no longer passes straight to `segmentEventRange`; the directive is pushed to `blocks` after `focusDirective` and before `directionDirective`.
- [ ] **Step 2:** Run it; expect FAIL.
- [ ] **Step 3:** In `buildJumpLiveState`, after the `focusDirective` push and before the world-direction block, push `buildPlayStyleDirective({ style: getActivePlayStyle(), playerPolity })` when non-empty. Replace `pace: direction?.eventPace` (two sites, ~16936) and `pace: getActiveWorldDirection()?.eventPace` (~1255) with `pace: effectiveEventPace(<direction>, getActivePlayStyle())`.
- [ ] **Step 4:** Run the test and `node --test src/Game/AI/jumpSegments.test.js src/Game/AI/worldDirection.test.js src/Game/AI/promptGuidance.test.js`; expect PASS.
- [ ] **Step 5: Commit** `feat: the turn knows the play style`.

### Task 4: The setting in Settings

**Files:**
- Modify: `src/Game/GameUI/settings.jsx` (a `PlayStyleSetting` beside `PlayerFocusSetting`, rendered next to it)
- Modify: `public/lang/catalog-en.json` (the new strings, sorted)

**Interfaces:**
- Consumes: `playStyleOf` through `useActiveFeatures`, `withFeatureOverride(library.activeGame?.features, "playStyle", …)` and `saveGame` exactly as `PlayerFocusSetting` does.

- [ ] **Step 1:** Copy `PlayerFocusSetting`'s pattern: a select "Play style — for this game" with `Scenario default (…)`, Classic, Domestic; one hint line per style ("Classic — the full world, as the game has always been." / "Domestic — your country in full, the rest of the world kept short, and foreign business not pressed on you.").
- [ ] **Step 2:** Add every new string to `public/lang/catalog-en.json`, keeping it sorted.
- [ ] **Step 3:** Run `node --test src/runtime/i18nCatalog.test.js src/noGradients.test.js`; expect PASS.
- [ ] **Step 4: Commit** `feat: choose the play style in Settings`.

### Task 5: World events folded in the Events panel

**Files:**
- Modify: `src/Game/GameUI/time.jsx` (`EventCard`, and its call at the Events panel)
- Test: `src/Game/GameUI/eventFolding.test.js`

**Interfaces:**
- Consumes: `isFoldedWorldEvent` (Task 1), `getActivePlayStyle`.

- [ ] **Step 1: Write the failing test** `eventFolding.test.js` (source-text style): `time.jsx` imports `isFoldedWorldEvent`, `EventCard` takes a `folded` prop and renders a `button` with `aria-expanded`, the description is not rendered while folded and closed.
- [ ] **Step 2:** Run it; expect FAIL.
- [ ] **Step 3:** `EventCard` gets `folded = false`; it keeps `const [open, setOpen] = useState(false)`; when `folded && !open` it shows the date pill, the title and one line (the first sentence of the description, clipped to 140 characters) with a "Read more" button (`aria-expanded={open}`); a click or Enter opens the full card. The panel passes `folded={getActivePlayStyle() === "domestic" && isFoldedWorldEvent(event)}`. The staged reveal is unchanged.
- [ ] **Step 4:** Run the test and `node --test src/Game/GameUI/turnReveal.test.js src/noGradients.test.js`; expect PASS. Add "Read more" to the catalog.
- [ ] **Step 5: Commit** `feat: fold the world's events in Domestic play`.

### Task 6: Rostra on open

**Files:**
- Modify: `src/Game/AI/gameplaySchemas.js` (`withSocialPosts` option `posts`)
- Modify: `src/Game/AI/gameplay.js` (the `withSocialPosts` call, `generateRostraPosts` rules)
- Modify: `src/runtime/socialFeed.js` (`socialFeedPromptBlock` without the writing rules; `rostraUpdateRules`)
- Modify: `src/Game/GameUI/social.jsx` (ask on open)
- Test: `src/AI/…` the existing `src/Game/AI/socialPostsSkip.test.js`, `src/runtime/socialFeed.test.js`, a new `src/Game/GameUI/rostraOnOpen.test.js`

**Interfaces:**
- Produces: `withSocialPosts(tool, on, { polls, posts = true })`: with `posts: false` the posts field is dropped and `pollResults` stays when `polls`; `socialFeedPromptBlock({ …, writePosts: false })` lists the player's own recent posts and open polls and drops the instructions to write posts (keeps the poll instruction); `rostraUpdateRules({ players, date, since }) -> string` (the refresh rules, worded for "since `since`", with answers to the player's posts).
- Consumes: `generateRostraPosts({ signal, update })`: `update: true` uses `rostraUpdateRules` and the user message "Write the posts since the last time skip."

- [ ] **Step 1: Write the failing tests:** `withSocialPosts(tool, true, { polls: true, posts: false })` has `pollResults` and no `socialPosts`; with `polls: false` neither; `on = false` unchanged from today. `socialFeedPromptBlock({ feed, players, round, writePosts: false })` has no `Write socialPosts` line, still shows a post by the player, still has `Write pollResults` when a poll is open. `rostraUpdateRules` mentions the date and answering the player's posts. `rostraOnOpen.test.js` (source-text): `social.jsx` calls `generateRostraPosts({ update: true })` once on open when no post is newer than the last turn and does nothing when `socialMedia` is off.
- [ ] **Step 2:** Run them; expect FAIL.
- [ ] **Step 3:** Implement. In `gameplay.js` the skip's tool is `withSocialPosts(advisedTool, isActiveFeatureEnabled("socialMedia"), { polls: true, posts: false })` and the prompt block is built with `writePosts: false`. `social.jsx` on open (and on a new round) calls `generateRostraPosts({ update: true })` when the newest post's round is older than the game's round and no skip runs; while it runs the panel shows "Writing the day's posts…"; a failure shows the existing Refresh button. The unread badge reads a dot until written.
- [ ] **Step 4:** Run `node --test src/Game/AI/socialPostsSkip.test.js src/runtime/socialFeed.test.js src/runtime/rostraPolls.test.js src/Game/GameUI/rostraOnOpen.test.js src/Game/GameUI/rostraSearch.test.js`; expect PASS (update the existing assertions that pinned the skip writing posts).
- [ ] **Step 5: Commit** `feat: Rostra writes its posts when it is opened`.

### Task 7: Notice, docs, whole-branch check

**Files:**
- Modify: `src/Game/GameUI/updates/notes.js`, `docs/ai-overview.md` (World direction section: the style), `docs/game-ui.md` (Settings, §6.3 folded cards, §10-ter Rostra), `docs/ai-prompts.md` if it lists the live records

- [ ] **Step 1:** Add a minor entry at the top of `NEW_UPDATES` (id `2026-12-play-style`, 3 to 6 plain lines for a player: a Domestic play style in Settings, the world shown short, fewer letters from other countries, Rostra written when opened). No internal names.
- [ ] **Step 2:** Update the three docs.
- [ ] **Step 3:** Run `node --test src/Game/GameUI/updates/updateNotices.test.js src/noGradients.test.js src/runtime/i18nCatalog.test.js` and the touched suites; expect PASS.
- [ ] **Step 4:** Run the whole `node --test` for `src/Game/AI src/runtime server` and report what fails against `main`.
- [ ] **Step 5: Commit** `docs: play style and Rostra on open`.
