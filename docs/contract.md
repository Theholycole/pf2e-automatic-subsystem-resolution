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
- `points` replaces the subsystem's points for the degrees it names.
- `facts` and `discover` are for influence. `falseText` is the wrong lead for a critical failure.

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

## Hidden information

World journals, settings and flags reach every player's browser. The record goes in a world compendium only GMs can open, and players get `publicView(record)`, an allow-list copy. This still needs a live test with a player login.

A player's client rolls the statistic with no DC. The GM's client reads the total and the die, works out the degree and writes the event.
