# Play style, a foreign ministry, and faster turns — design

Date: 2026-12-09. Status: approved by the owner in conversation ("write the design doc and implement").

## Why

The owner plays to build a strong internal economy and win through logistics. Against Pax Historia, Open Historia "gets stuffy" (душниловка) and is no fun to play, for three reasons the owner named and the server's saved games confirm:

1. **The world is narrated at length, and most of it is politics that does nothing for the player.** In the 1912 game (Russia) 36 of 59 events were about other countries (a British coal strike, American primaries, the Japanese budget), averaging 170 words each, against 5 economy events in the whole game. The scenario sets the world's share to 45% and asks for 150–550 words an event. The fantasy game has the same shape: 28 of 66 events are the rest of the world, and even the player's own events are crowded with invented names and small disputes, so the player cannot tell what is going on.
2. **Countries write to the player about everything.** The 1912 game had three long formal letters in four turns; the 1946 game eight notes from eight governments in three turns; each wants an answer from the player personally. The turn prompt says outright that an offer from another power is brought to the player's door, and idle diplomacy adds unprompted notes while the game sits open.
3. **A turn takes minutes.** A turn is one request, and what the model writes is long: about 65 000 characters per turn (event text 37%, their consequences 18%, social posts, letters, storylines and relations about 15–20%), in Russian, in one answer, in order. Reading the input is not the slow part.

Some players want the opposite, the full dense simulation. So this is a choice, kept per game, and the game master must be told which one the player chose.

## Measurements behind the decisions

Taken from the server's saved games on 2026-12-09 with `scripts/prompt-size.mjs` (the game's own code, nothing sent anywhere) and the snapshots of the 1912 game.

- A 30-day turn request: 233 811 characters (system 175 833, user 12 631, output function 45 347).
- Prompt cache: three consecutive turns match from the first character only through the static prefix, 97 562 characters (42% of the request), and diverge at `[Turns Premise]` (round number and date). The output function is identical from turn to turn.
- Ceiling of a reorder: the static system prompt plus the output function is 61% of the request; adding the blocks that did not change between two turns reaches 70%. An earlier figure of 75% in conversation counted the function and the prefix twice and is withdrawn. 99% is not reachable by reordering: a quarter to a third of the input is state that is new every turn (fronts, projects, map, events). Above 90% needs each turn to continue the last one's conversation (previous request, its answer, then what changed), a different architecture with a growing context.
- The money at stake is small: about 58 000 input tokens a turn on DeepSeek is on the order of a cent, so the cache work is for speed of prefill and for the parallel requests below, not for the bill.
- The answer's parts, characters per turn (three turns): event descriptions 24–27k, consequences 11–13k, social posts 3.6–4.2k, letters 2–5.9k, storyline updates 1.3–4.2k, relation and agreement updates 1–2k.
- All 17 orders the owner gave in the 1912 game, and the last 10 in the fantasy game, were sent from the advisor's suggestions.

## Goals

- A per-game **play style**, Classic (today's game, unchanged) or Domestic. In Domestic the game master writes about the player's own country in full, shows the rest of the world briefly but keeps it living, and does not hand the player routine foreign business.
- The game master **understands the choice**: through numbers the engine enforces where a number exists, and through a block in the turn's instructions that says what the player chose and outranks scenario guidance about length.
- **Countries still live in the background.** A world event can be short; its consequences (wars, units, borders, relations) are written in full. The timeline shows world events folded to a line and opens them on a click, and opens them by itself when they touch the player.
- **Foreign affairs by the ministry.** The advisor notices that the player is handing everything to it and offers to pass routine foreign business to the foreign ministry, along a line the player approves. The player can take it back, and can write to anyone personally at any moment; a personal letter always wins.
- **Faster turns**, by writing less, by not writing what nobody opened, and by running the player's part and the world's part as two requests at once.
- **Rostra writes when it is opened**, not inside every turn.
- Honest cache work: the prompt ordered so the longest possible stable part leads, measured, and no claim beyond the measurement.

## Non-goals and anti-goals

- No change to Classic except where this document says a part applies to both styles (Rostra on open, part 2; the two requests, part 4; the cache order, part 5). A game that does not pick Domestic gets none of part 1.
- Not a rewrite of the turn into a conversation that continues from the last one (the only way past ~70% cache), and not a new request protocol.
- Nothing decides for the player what only the player decides (the Player Agency rule stays). The ministry answers routine matters only; anything that binds the state still comes to the player.
- Failure even if it works: the world goes quiet or stops acting, events lose the consequences the map depends on, or a second request makes a turn slower or leaves a half-written world.
- No themed or animated update banners (the owner's standing wish for this fork): a plain card in the update notes.

## Constraints

- Settings kept with the game, in the feature registry (`server/gameFeatures.js`), as Player focus is: the scenario sets where a new game starts, the game overrides it.
- A turn stays atomic: it lands whole or not at all. A second request that fails must leave the turn as the first request wrote it, or hold it, never land half.
- The static prefix of the turn prompt must stay byte-identical for a campaign; a per-game constant (the play style block) goes after the shared break or into the static keys, never before text that is otherwise shared.
- New interface strings in `public/lang/catalog-en.json`, sorted; an update note in `src/Game/GameUI/updates/notes.js`; the docs under `docs/` that describe what changed.

## Parts

### 1. Play style

A feature `playStyle` (no on/off, one choice `level`: `classic` default, `domestic`). `playStyleOf(features)` beside `playerFocusOf`; `getActivePlayStyle()` beside `getActivePlayerFocus()`. Settings → AI → Generation behavior gets "Play style — for this game", like Player focus, with a line on what each does.

What Domestic changes:

- **A directive in the turn's live records**, `[Play Style — Domestic, chosen by the player]`, after the focus block and before the author's priority rules (which still outrank it). It says: the player's own country gets full events; a development that does not touch the player (not a neighbour, partner, rival of the moment, or a war on the border) is written as a short event of two or three sentences, with every consequence it has still recorded in full; name no more than a few people and say in half a sentence who a new one is; prefer what changes the player's economy, supply, transport, finances and domestic order over cabinet arithmetic; this block outranks any guidance about event length. Routine approaches from other powers are not turned into letters to the player: write what the ministry did, in one line; open a chat with the player only for what binds the state (ultimatum, treaty proposal, cession, a declaration of war or a request for the player's own word).
- **Numbers**: the period's event count is scaled by 0.75 on top of the author's pace; idle diplomacy's chance per minute is 0 (the unprompted notes stop).
- **The timeline**: events that are not the player's and not major are drawn folded to their title and one line, with the full text on a click, under a "In the world" heading; one that touches the player (playerRelated, or naming the player's polity) is drawn in full.
- The auto-jump and its prompt carry the same block.

### 2. Rostra on open

Today the skip writes `socialPosts` and its prompt carries `[Social Media]` (about 7 000 characters of input and 4 000 of output a turn). New: the skip's tool no longer offers `socialPosts` (`withSocialPosts(tool, false)` already exists for a game with the feature off); the `[Social Media]` block shrinks to the player's own posts and any open poll. When the player opens Rostra and nothing was written for the current date, one request (a new `rostraUpdate` task built on the `rostraFeed` task) writes 8 to 12 posts about what happened since the last write and about the player's own posts; they are stored in `world.socialFeed` like a skip's posts, so reopening is free. Polls stay in the skip, since the public's vote is part of the turn. The unread badge becomes a dot until the feed is written. Applies to both styles: this is a speed change, not a style one.

### 3. A foreign ministry, offered by the advisor

- **State**: `world.foreignDesk[polity] = { active, line, since, declined }`, kept per polity like `playerGoals`, renamed with it.
- **The offer**: natively detected (cheap, no model): the player has sent many orders from advisor suggestions and has letters from other powers waiting, and has not set a desk or refused recently. The advisor's next reply is told to offer it, in its own voice, with a one-tap suggestion carrying a drafted line ("neutrality, loans against security, no commitments in the Balkans"). The player edits or accepts it.
- **When active**: the turn's block `[Foreign Ministry — handles routine foreign business for the player]` carries the line. Routine approaches (a request, a probe, a note, an exchange of views) are answered by the ministry along the line and written as one-line events; nothing binding is signed, ceded or declared. Whatever binds the state still reaches the player. The standing goal's ministers already act in its spirit; this makes the same reach foreign letters.
- **Take it back**: a badge where the standing goal is, with Take back; the player's own chats are never blocked.

### 4. Two requests at once

The turn's answer splits into a **player desk** (outcomes of the orders, events about the player, the board, the agents' reports) and a **world desk** (everything else, written short in Domestic, with all consequences). Both start together from the same prompt (the world desk is told which orders exist, and that the other desk writes them), their events are merged by date and pass the same validators, and the turn lands once. Ownership rules stop duplicates: the player desk writes anything `playerRelated`; the world desk writes none and is shown the player desk's list of subjects. If one desk fails, the turn is held as a failed turn is today and retried. Only where the key has no request limit (the default for non-Gemini keys); on a limited key the turn stays one request. The first request warms the prompt cache, so the second reads the shared prefix at the cached price.

### 5. Prompt cache

Reorder so that what is constant for the game leads, then what changes slowly, then what changes every turn, and keep the round and date out of any heading that sits in front of slow-changing text. The output function stays identical turn to turn (it is today). The change is measured with `scripts/prompt-size.mjs` on three consecutive turns; the gain is reported as measured. Last in the order, because of its small payoff and the risk of changing how the model reads its rules.

## Approaches considered

- **Per part 1.** (a) Only prose guidance in each scenario: rejected, a request the model may ignore, and every scenario would need it. (b) Only engine numbers (a lower world share, Spotlight): rejected as the whole answer, since it removes the world instead of folding it, and the player asked for the world to live. (c) A per-game style that sets numbers where numbers exist and tells the model the rest in a block that outranks length guidance: chosen.
- **Per part 2.** (a) Off by default: rejected, it takes the feature away. (b) Write the feed in the background after every turn: rejected, a request nobody asked for. (c) On open: chosen, the owner's idea, and it reuses the `rostraFeed` path.
- **Per part 3.** (a) A setting the player must find: rejected, the player who never reads the replies will not. (b) The ministry may also sign minor agreements: rejected, it decides for the player. (c) Offered by the advisor, routine only: chosen.
- **Per part 4.** (a) Outline first, then expand in parallel: rejected, events lose their thread. (b) Split by who the events are about: chosen. (c) Split the consequences from the text: rejected, they depend on the text, so it cannot run at once.

## Order of work

1. Play style (part 1), with its notice and tests.
2. Rostra on open (part 2).
3. The foreign ministry (part 3).
4. Two requests at once (part 4).
5. The cache reorder (part 5), measured.

Each part ships working on its own. After 1 and 2 the owner's server games can be switched to Domestic and timed.

## Left to the builder

- Where exactly in `buildJumpLiveState` the style block goes, and the wording, checked against the scenario guidance that asks for 150–550 words an event.
- The timeline's folded view for world events, and which existing event fields decide that an event touches the player.
- The advisor's detection thresholds for the offer (the first guess: at least three of the last five orders from the advisor, and at least two letters waiting).
- How the two desks' answers merge in `runJumpSegments` and how a failure of one is held.
