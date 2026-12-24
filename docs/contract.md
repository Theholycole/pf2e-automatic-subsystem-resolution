# Working contract

One module that helps a GM **build, prepare, run and resolve** subsystems. This page is what both builders code against. Change it in the same commit as the code that needs the change.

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
| `src/vehicles/` | Piloting, momentum, steering, reading vehicle text | No |
| `src/journey/` | Clock, travel, hexploration day, random encounters | No |
| `src/downtime/` | Shared days, work, rest, expenses, manual settlements and owner views | No |
| `src/siege/` | Siege weapon statistics, loading, aiming, launching, misfires | No |
| `src/duel/` | Combat and spellcasting duels | No |
| `src/campaign/` | Reputation, leadership, and the campaign's own record | No |
| `src/ritual/` | Reading a ritual's checks, time and cost, the casting itself, the players' copy | No |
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

`system` is one of `custom`, `diminishing`, `influence`, `research`, `chase`, `infiltration`. `read` is safe for players. `gm` stays out of player views. See the journal delivery limits below.

### Node (an obstacle, NPC, research source, complication or opportunity)

```js
{ id, kind: "obstacle|npc|source|complication|opportunity", title, read, gm,
  mode: "group|individual", need: 3, max: null, optional: false, locked: false, hidden: false, dcShift: 0,
  approaches: [Approach], points: { criticalFailure: -1 }, thresholds: [],
  facts: [{ id, category: "skill|bias|resistance|weakness|trigger", text, falseText }], discover: [Approach] }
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
- GM actions: `live round roll result discoverResult works pass undo adjust open show reveal dismiss fact answer status restart`. Player actions: `roll propose pass`.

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

## Builder and window adapter

`src/builder/index.js` exports `generate(options, library?, random?)` and `reroll(setup, nodeId, options?, library?, random?)`. Options include system, level (1–20), party (actor IDs), partySize (when a roster isn't available), place, length (short, medium, long), count, difficulty (easy, standard, hard), chaseKind and title. Omit count for a recommended length. Convert numeric form fields before calling. Assign a real roster before starting a size-only draft. Regenerate if the party size changes.

Generated scenes have a `builder` property for draft options and the last assigned serial. Use `entryId` for the original library reference. Nodes and facts have separate scene IDs. Complications carry a trigger fact. NPCs have Discover choices and two thresholds. A template can provide `reveal` as suggested text for GM review. GM notes are never used as a fallback for this field. The default flee start is party index 0 and pursuer index −1, preserving the first playable obstacle. Generated point targets, durations and tier scaling are editable GM suggestions.

Pass `{record}` to reroll for saved drafts. Reject replacement in the shell and GM edit handler when live or events are present. A bare setup is a preparation draft. A replacement preserves other nodes, the slot's numeric constraints, and edited research clue text. Verify that the replacement's new clue fits the story. A missing alternative throws RangeError. The built-in set allows 10 obstacles or 4 contacts/sources with at least one replacement available.

### Builder shell

Use the named export `builder({ options, roster, setup, notes, preparing, statLabel })` in `src/ui/index.js`. Start with options, roster and statLabel. The roster is an array of { id, name, level } for party characters. With a nonempty roster every character starts selected unless options.party or an existing draft roster specifies a subset. The form supplies one boolean field named `party.<id>` per character. On checkbox change redraw with the updated fields in options. Pass the roster to generate via `generate({ ...fields, roster })` after parsing count and dropping blanks. It derives party IDs, size and the rounded mean character level, matching PF2e 8.6.1. The same computation is exported as rosterOptions(roster, fields). Empty selection is refused. Without roster data, supply the party explicitly and use the numeric fields. Keep options and the last generated preview in window state. Set preparing to false once a record has ever started. Pass statLabel to all three screens.

| data-do | Data and action |
|---|---|
| generate | The nearest data-form supplies title, system, place, level, partySize, length, difficulty, count and chaseKind for a chase. Supply roster separately. Parse numbers and omit blank count. Call generate, stash the resulting setup and notes, and redraw. Confirm before replacing hand edits. |
| library | Same fields. Browse local library entries filtered by system and place. Leave the preview untouched. |
| editNode | Use data-node to open that challenge in a draft editor. Keep IDs when editing. |
| replaceNode | Use data-node with reroll on the current setup. Reopen that panel after redraw. |
| editSetup | Edit participants, timing, visibility, thresholds and subsystem rules on the draft. |
| saveDraft | Validate and save the preview with create or edit. Keep it private. |
| start | Require the roster and a valid preview. Save once, then send live and open the dashboard. |

On system change, read the form and refresh chase-specific fields. Preview actions use the generated setup. Warn before saving or starting if the generation fields have changed without regenerating. Preserve edits to fields while unrelated work is pending.

### Live screens

The GM dashboard exposes groupCheck, editSetup and history for the host dialogs. The builder uses editNode for Edit and library for Browse challenges. Each eligible character has direct roll and degree buttons for each approach. Manual Discover uses discoverResult, which routes to discover without awarding progress. Manual result routes to attempt. Actor, node and approach are button data, as is degree when entering a result. Fact sharing is labelled for everyone because the current reveal action is public to the scene. Keep the participants' eligible choices, text and DC labels escaped at any subsequent insertion. Undo operates on recorded events and cannot retract a reveal.

## Journey

Travel, camping and hexploration use their own record, not a scene. `replay(setup, events)` in `src/journey/replay.js` rebuilds it. `setup` is `{ party: [{ id, speed, con }], hex: { terrain, travel?, road, river } }`, and `travel` is `open`, `difficult` or `greater`. A river lowers the encounter DC like a road, but the GM sets its `travel`, since going upriver is harder than down.

Events: `interval { minutes, assignments: [{ actor, activityId }], eventId? }`, `hex { activity: "travel|reconnoiter|individual" }` (one of the day's activities for the whole party), `march`, `enter { hex, force? }`, `map`, `day { rest? }`, `share { title, read }` (players see it until the day ends), `void { target }`.

`src/content/exploration.js` exports `activities` and `events`. In both, `gm` is private text, and an event's approaches use the library's `{ stat, label, adjust }`.

## Downtime

Use `replay(setup, events)` from `src/downtime/replay.js`. The GM keeps the record.
No actor, clock, chat or journal writes happen here. GM Core pp. 44–51 covers planning.
The original `offers` in `src/content/downtime.js` are prompts. Copy one, give it a
fresh project id and actor, and fill in missing terms such as rank or price before use.

```js
const setup = {
    spanDays: 7,
    party: [{ id: "PC1", level: 2, con: 1, missingHp: 6 }],
    projects: [{
        id: "mill", actor: "PC1", kind: "earn-income", title: "Repair the wheel",
        read: "The mill reopens on Friday.", gm: "The owner wants a silent partner.",
        days: 4, terms: { taskLevel: 1, rank: "trained", skill: "crafting" }
    }]
};
const events = [
    { id: "a", type: "schedule", project: "mill", days: 4 },
    { id: "b", type: "advance", days: 4 }, // pauses after one day
    { id: "c", type: "result", project: "mill", degree: "success" },
    { id: "d", type: "advance", days: 3 }, // now day 5, 80 cp earned
    { id: "e", type: "settle", item: "mill", by: "GM1" }
];
```

Days are whole and start at 1. `day` is the next day available, ending at
`spanDays + 1`. A party member has a unique id, level 1–20, Constitution modifier
`con` and optional `missingHp` required for rest. Initial `projects` are optional.
Invalid setup throws. Each event needs a unique string id and type. A refusal
adds `{id, why}` to `ignored`. Authorize callers in the shell before replay.

| Type | Other fields | Meaning |
|---|---|---|
| propose | actor, read | Owner suggests work. No time committed. |
| project | data, proposal? | GM adds a project in the setup shape, optionally accepting that actor's open idea by event id. |
| schedule | project, start?, days | Book consecutive days from start (default today). One commitment per character per day. |
| pause | project | Release unworked days. Schedule again to resume the same terms. |
| advance | days | Spend up to this many calendar days together, stopping at the first check or completion. Resolve all waiting projects before continuing. |
| result | project, degree?, gm?, read? | Record the GM's result at a waiting milestone. Use the engine's four degree names. |
| finish | project | End a rolled job early or pay a successful Craft project's outstanding balance. |
| bill | actor, start, end, standard, period?, count?, creditCp?, priceCp? | The event id is the bill id. Cover elapsed days once per character. |
| settle | item, by? | Confirm manual changes once, by completed project or bill id. |
| void | target | Remove an earlier non-void event by id and replay its dependents. |

### Work and costs

All amounts are integer copper. `amountCp` is a signed net change. Positive means
income. Projects carry `blocks: [{start,end}]` inclusive, `worked`, `length`
(null for Craft), `status` (active, waiting or complete), `hp` and, when complete,
`completed` (day). Project and bill ids share a namespace. `terms.dc` uses the
engine DC shape. The resolved `targetDC` stays private.

- **earn-income** (Player Core pp. 228–229). Set days and terms
  `{skill, taskLevel, rank, dc?}`. Rank is trained, expert, master or legendary.
  Default DC uses task level 0–20. Record a degree after day one. The same
  `dailyCp` applies to every worked day including the first. Critical failure ends the job.
- **craft** (pp. 236–237). Terms are `{rank, itemLevel?, priceCp, suppliedCp, formula?, dc?}`
  for the whole batch. The GM verifies access, feats and equipment. Default item
  level is 0 and sets the DC. Supply at least half, rounded up. Roll after two
  working days, one with a formula. Additional work reduces `balanceCp` by the
  crafter's income rate, one level higher on critical success. Stop at zero.
  Failure returns `salvageCp`, losing 10% of materials on critical failure
  rounded down to copper. Start a new project to retry.
- **rest** (p. 440). One full day and night restores up to twice level times
  Constitution modifier (minimum multiplier 1). Pause before advancing if interrupted.
- **Guided work** uses days and optional `terms: {skill?, dc?, secret?}`.
  Kinds are retrain, forgery, subsist, treat-disease, shopping, learn-a-spell and
  personal-goal. At completion enter gm or read text, optionally a degree. Forgery
  is always secret. Use guided work for secret checks. The GM handles shorter
  activities within the day and any sheet effects.
- **Living costs** (p. 295) are opt-in. Use subsistence, comfortable, fine or
  extravagant with week, month or year and a count (default 1). Allow seven days
  per week. The GM maps months and years to elapsed days. For partial periods use
  custom with total priceCp. Deduct creditCp once for costs already covered.

`settlements` keeps the original confirmed amounts and effects. Voiding the
confirmation or changing its basis sets `review: true` for manual reconciliation.
It never pays again. No automatic refunds or actor writes.

### Owner copy

Send only `publicView(state, ownedActorIds)` from `src/downtime/view.js` to a
player. Resolve ownership on the GM side. With no ids it shares only the day and
span. Owners see their proposals, schedule, titles, read text, shared result text,
bills and non-secret amounts. Keep titles and read text player-safe. GM notes,
terms, DCs, degrees, settlements, refusals and other characters stay private.

## Campaign

`replay(setup, events)` in `src/campaign/replay.js`. `setup` is `{ title, day, groups: [{ id, name, read, gm, points, shown }], threads: [{ id, title, read, gm, due, shown }], organization: { name, base, followers } }`, all optional.

Events: `days { days }`, `group { data }`, `favor { group, kind, size, points?, ruinous? }`, `reputation { group, points }`, `organization { data }`, `recruit { delta }`, `base { base }`, `thread { data }`, `close { thread, read? }`, `show { target, on }`, `note { read?, gm? }`, `void { target }`. Any event can carry a private `reason`. When a journey or downtime ends, the GM adds its days with one `days` event.

Send players only `publicView(state)`. It has a shown group's standing but not its points.

## Long records

Journeys, downtime, duels and campaigns share `src/records/index.js`. A record is `{ schema, id, kind, title, setup, events, live }`, stored like a scene under the `record` flag. `addEvent` refuses a step the rules would ignore, so a record holds only steps that did something. A reroll replaces its roll in place.

A duel's events are in `src/duel/replay.js`: `initiative { actor, stat, total, trained }`, `focus { actor, tradition, trained }`, `second { actor }`, `tie { actor }`, `next`, `end { why, winner }`, `void { target }`. Each is stamped with its `round`. Its setup is what `newDuel` takes.

Commands through `ask`: the GM's `recordCreate { kind, title, setup }`, `recordEvent { record, event }` and `recordShare { record, on }`, and the players' `recordPropose { record, actor, text }`. A player's copy is `publicRecord(record, ownedIds)`, sent by socket to that player alone.

## Rituals

A ritual is a record of kind `ritual` (Player Core p. 389). It starts from any PF2e spell that has ritual data. The GM can change everything read from it.

`src/ritual/read.js` turns PF2e's text into a draft: `readRitual(source)`, then `draftSetup(ritual, { rank, casterLevel, targetLevel, stat })`. What it can't read stays as text for the GM, with a sentence in `draft.notes`.

### Setup

```js
{ uuid, name, baseRank: 2, rank: 3, needed: 1,
  primary: { actor, stat: "religion", needs: "expert", dc: DC },
  checks: [{ id: "c1", actor: "PC2", stats: ["arcana", "occultism"], dc: DC }],
  helpers: [actorId],
  target: { name: "", level: null },
  time: { amount: 1, unit: "days" },
  cost: { text: "rare oils worth 60 gp", cp: 6000 },
  secret: false, show: { dcs: false, target: true }, read: "", gm: "" }
```

- `checks` are the secondary checks, each by a different secondary caster. `actor` is null until someone takes it. `stats` are the ones that caster can choose from. `helpers` are secondary casters with no check.
- `needed` is the ritual's own minimum of secondary casters. Fewer is a warning, never a refusal: the GM can waive it.
- The usual DCs are for a level of twice the rank: `very-hard` for the primary check, `standard` for the others.
- `time.unit` is `minutes`, `hours` or `days` (8 hours of casting each).
- `secret` hides the primary check's result from players.

### Events

`time { amount }`, `assign { check, actor }`, `waive { check }` (nobody attempts it), `check { check, stat, degree, actor? }`, `cost` (the components are ready), `primary { degree }`, `end { read? }` (stopped before the primary check), `tell { read }` (words for the players), `send { key, primary, degree, mode, by }` (the Spell module is about to apply this primary check's result), `sent { key, hand }` (it has, or the GM says so), `void { target }`.

The primary check waits for the casting time, every secondary check (rolled or waived) and the components. PF2e's fortune and misfortune effects can't change a ritual's checks, so a reroll never replaces a result. The GM can undo it and enter another.

`addEvent` stamps each step with what it was for: `time` its `unit`, `cost` its `{ text, cp }`, `check` its `actor`, `primary` its `actor` and `stat`. A step whose stamp no longer fits doesn't count. Undoing a step also adds a `void` for everything that depended on it, so a later edit can't bring those back.

`currentSetup(record)` is the setup with everyone in the part they have now, and `changeSetup(record, setup)` saves an edit. It folds earlier assignments into the setup, renames the record, and refuses an edit that would make any step stop counting, or any edit once the ritual is over. The `recordSetup` command also takes `opened`, the setup the editor started from. If `sameSetup(record, opened)` no longer holds, nothing is saved and the editor reopens with the current values. Steps like time passing don't count as a change.

A roll starts with a one-use plan from the active GM's client (`ritualRoll`). The finished card counts only when its author, actor, statistic, DC and single d20 match the plan, and the check would still get the same plan now. Otherwise the GM is asked for a new roll. Settling a check drops every other plan for it. Plans are kept in memory, so a roll left open while the GM reloads has to be made again.

### State

`{ ...setup, status, elapsed, left, checks: [{ ...check, waived, result: { stat, degree } | null }], ready, waits: [sentence], modifier: { bonus, penalty, steps }, costReady, costUsed, result: { rolled, final } | null, primaryId, send: { id, key, mode, by, done, hand } | null, ended, told: [text], ignored }`

- `status` is `casting`, `culmination` (the time is done), `done` or `ended`. `waits` says what the primary check still waits for, and `ready` is true when it's empty.
- One critical success gives +2 and one failure or critical failure gives -4. Circumstance modifiers of the same kind don't add up. Every critical failure lowers the primary check's result one step.

### Player's copy

`publicView(state)` has `{ name, rank, target, status, elapsed, time, read, told, helpers, cost: { text, ready }, checks: [{ id, actor, stats, dc, waived, done, stat, degree }], primary: { actor, stat, dc, ready }, result, secret, ended }`. `dc` is null unless the GM shows DCs. In a secret ritual `result` is null, and `status` is `done` once it's rolled.

### Screens and forms

- `ritual({ state, names, people, statLabel, outcome, saveDC, onSheet, send })` for the GM. `send` is `{ mode: "result" | "note", step, who, hand }` (`check` adds the sending's `id` and `key`), or null when the Spell module can't take the result. `step`: `ready`, `other` (another GM can), `busy`, `check` (unconfirmed, so the GM checks by hand) or `sent`. While a sending is unsettled, undoing the result is refused; `void { clear: true }` clears the sending itself. `people` is `[{ id, name }]`, everyone who could take a check. `outcome` is `{ html }`, PF2e's own text for the final degree, already made safe by Foundry, so it's the one string that isn't escaped. It's null until there's a result. `onSheet` says whether the ritual's card can be posted from the caster's sheet.
- `ritualPlayer({ view, names, myActors, statLabel })`.
- `ritualPickForm({ rituals, people, values, error })` and `readRitualPick(fields)` give `{ uuid, actor, rank, target, targetLevel }`. `rituals` is `[{ uuid, name, rank, known: [actorId] }]`, `people` is `[{ id, name, level }]`. A blank rank means the ritual's own.
- `ritualForm({ draft, ritual, people, statLabel, values, error })` and `readRitual(fields, draft)` give the setup. `draft.notes` are shown first.

| data-do | Data |
|---|---|
| ritualTime | amount |
| ritualAssign | check, actor |
| ritualWaive | check |
| ritualRoll | check, stat. With no check it's the primary one. Both screens use it. |
| ritualResult | check, stat, degree. With no check it's the primary one. |
| ritualCost, ritualEnd, ritualTell, ritualCard, ritualSend, ritualHistory | none |
| ritualSent | key |
| ritualUnsent | event |

## On the map

Vehicles and siege weapons keep their state in a flag on their own token (`vehicle`, `siege`), so each map has its own. Geometry is pure code in feet (`src/vehicles/map.js`, `src/siege/map.js`); `scripts/mappick.js` turns it into pixels and shows the preview.

- A player's client only asks. The active GM's client checks who is asking, plans the move again from the token's real position, and moves everything. What the vehicle did is saved and read back before anything moves, so one check never moves it twice.
- A piloting check leaves a pending move: how far, whether it can turn, and whether it must go. Reckless failures and runaways are placed by the GM.
- Anyone aboard, and a siege weapon marked as aboard, keeps their place on the deck. A weapon's aim moves and turns with it, and its minimum distance is checked again when it launches.
- In combat, `pf2e.startTurn` and `pf2e.endTurn` for the pilot start a new round or let the vehicle run on. `combatTurnChange` isn't used: in PF2e it reports the new turn as the previous one.
- Chat cards name only what players can see. Hidden targets, and anything a hidden vehicle or weapon does, are whispered to the GM.
- Every save raises `rev`. A roll carries the `rev` it was asked for and is refused if anything has happened since. `took` holds the state before the last roll, for a reroll.
- During an encounter `at` holds the fight and round last started, so a new pilot or an earlier turn can't start the same round twice. A turn that starts while a move is waiting is held in `owed`. Only the GM can start a round by hand.
- Only crew next to a weapon and able to act can work it or be moved with it. Players seat only their own characters.
- Walls, closed doors and the map's edges stop a vehicle on its own level. The GM can turn that off for one vehicle.
