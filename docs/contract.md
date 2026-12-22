# Working contract

Cole asked for one module that helps a GM **build, prepare, run and resolve** subsystems (2026-12-22). This page is what both builders code against. Change it in the same commit as the code that needs the change.

## Rules for the whole module

- A GM can make a playable scene in under a minute and edit every part of it.
- It works alone, offline, with only the PF2e system. Other suite modules add to it and are never needed.
- Printed rules are the defaults. A table tool that isn't a printed rule is marked `gm: true` and says so in the builder.
- Players see only what the GM shared. Players never need to compare a DC.
- A player can always propose another approach.
- Nothing changes an actor, the world clock or a journal without a GM click.
- Library text is original. Don't copy the books' wording or stat blocks.

## Layers

| Folder | What | Foundry? |
|---|---|---|
| `src/engine/` | DCs, degrees, group verdicts, scene replay, the players' copy | No |
| `src/content/` | Challenge library | No |
| `src/builder/` | Turns a GM's choices plus the library into a setup | No |
| `scripts/` | Storage, sockets, rolls, chat cards, windows | Yes |

`src/` stays free of Foundry globals, so node tests cover it.

## Scene record

`{ schema: 1, id, setup, events: [], shown: { nodes: [], approaches: [], reveals: [] } }`

State is never stored. `replay(setup, events)` rebuilds it, and a `void` event corrects a wrong roll and everything after it. `shown` is kept apart because players can't unread a clue.

### Setup

```js
{ schema: 1, system: "chase", title, read, gm, level: 7, party: [actorId],
  rounds: null, roundLength: "1 minute", start: 0, floor: 0, unit: null,
  show: { dcs, progress, awareness, pursuers, round, rounds }, propose: true,
  nodes: [Node], thresholds: [{ id, at, title, text, gm }],
  chase: { kind: "flee|pursue|clock|race", pace: 1, escapeLead: 3 },
  awareness: { start: 0, perRound: 1, tiers: [{ at, dcShift, complication, fails }] },
  edge: [{ id, title, dud }] }
```

`system` is one of `custom`, `diminishing`, `influence`, `research`, `chase`, `infiltration`. `read` is safe for players. `gm` never leaves the GM's client.

### Node (an obstacle, NPC, research source, complication or opportunity)

```js
{ id, kind: "obstacle|npc|source|complication|opportunity", title, read, gm,
  mode: "group|individual", need: 3, max: null, optional: false, locked: false, hidden: false, dcShift: 0,
  approaches: [Approach], points: { criticalFailure: -1 }, thresholds: [],
  facts: [{ id, category: "skill|bias|resistance|weakness", text, falseText }], discover: [Approach] }
```

- `need`: points that finish it. `max`: the most a research source can give.
- `points` and `awareness` replace the subsystem's numbers for the degrees they name.
- A complication starts closed. Opening it stops the characters it `affects` (actor ids, or everyone) from doing anything else until it's dealt with. With no `need` it's over after one try.
- `facts` and `discover` are for influence. Players see the `discover` options as `discovery` in their copy, without DCs. `falseText` is the wrong lead for a critical failure.

### Approach

`{ id, stat: "athletics", label: "Swing across on the rigging", dc: DC, hidden: false }`

`stat` is a PF2e skill slug, `perception`, `fortitude`, `reflex`, `will`, or `lore:sailing`.

### DC

`{ type: "level", level?, adjust }`, `{ type: "simple", rank, adjust }` or `{ type: "fixed", value }`. `adjust` runs from `incredibly-easy` to `incredibly-hard`. With no `level`, it uses the scene's.

### Events

`attempt { actor, node, approach, degree, points?, edge?, messageId }`, `discover`, `pass`, `round`, `adjust { track|node, delta, reason }`, `open`, `edge`, `status`, `note`, `void { target }`. Each has an `id`, and replay ignores one it can't use and lists it in `state.ignored`.

## Library entry

```js
{ id: "urban-funeral-procession", kind: "obstacle",
  title: "Funeral procession", read: "Mourners fill the street from wall to wall.", gm: "Pushing through angers the family.",
  systems: ["chase", "infiltration"], places: ["urban"], themes: ["religion", "crowd"], levels: [1, 20],
  approaches: [{ stat: "diplomacy", label: "Ask to pass", adjust: "standard" },
               { stat: "religion", label: "Join the rite and move with it", adjust: "easy" },
               { stat: "acrobatics", label: "Slip between the mourners", adjust: "hard" }],
  creative: ["A quiet spell that parts the crowd"], fail: "The family blocks the way and shouts for the watch." }
```

At least three approaches, using abilities different kinds of characters are good at. At least one is easy.

## Builder

`generate(options, library, random) -> { setup, notes }` and `reroll(setup, nodeId, options, library, random) -> setup`. `random` is a function like `Math.random`, so a test can fix the result. The setup must pass `validateSetup`.

## Commands

Every change goes through `run(record, name, args, by)` in `src/engine/commands.js`, on the active GM's client. It returns a new record or throws `Refused` with a sentence for the person who clicked.

- GM: `live`, `edit`, `attempt`, `reroll`, `discover`, `void`, `round`, `adjust`, `open`, `edge`, `status`, `show`, `reveal`, `dismiss`, `answer`.
- Players: `propose { actor, node, text }` and `pass { actor }`.
- `waiting(record)` gives the thresholds and ideas the GM hasn't dealt with. A threshold never shows itself to players: the GM reveals or dismisses it.

The record also holds `live` (players can see it), `handled` and `proposals`. An accepted idea becomes an approach with `for: actorId`, which only that character's player sees, or an approach for everyone when the GM saves it.

## Screens

`src/ui/index.js` exports pure functions that return HTML:

- `dashboard({ record, state, waiting, names, statLabel })` for the GM
- `playerCard({ view, names, myActors, statLabel })` for a player

`names` maps actor id to name. Escape every string. `scripts/windows.js` runs the buttons:

- A button has `data-do="<action>"` and its arguments as data attributes. Inside a `data-form` box, the named fields join them.
- Give a field a unique `data-keep` so a redraw keeps what's typed.
- GM actions: `live round roll result works pass undo adjust open show reveal dismiss fact answer status restart`. Player actions: `roll propose pass`.

## Hidden information

Tested on Foundry 14.367 with a GM, a second GM and a player (2026-12-22):

| Stored in | A player's browser gets it |
|---|---|
| A world journal nobody else owns | Yes |
| A compendium only GMs can open | Yes, on every change and on request |
| A per-user setting | Yes |
| A whispered chat message | Yes |
| A module socket message with `recipients` | Only the recipients |

So Foundry has no private storage. A scene is kept as a journal entry only GMs own, which makes it as private as every other GM journal: no player sees it in Foundry, but someone reading their browser's data could. The README says so. Encrypting it was rejected, because a lost browser key would lose the GM's prep.

Windows and cards for players are built only from `publicView`, sent to each player with `recipients`. A window for players must never read the journal.

A roll gets its DC when the player clicks, passed to PF2e with `visible: false` unless the GM shows DCs. PF2e then applies feats, rerolls and secret checks itself.
