# Journey screen handoff

Import `journey({ state, names, assignments, level, statLabel })` from `src/ui/index.js`. Render only in the GM window. Pass the replay state, names keyed by party member id, current interval assignments as `[{ actor, activityId }]`, integer party level and the optional statistic label function. Supply the current assignments from the last valid interval, excluding voids. Clear finished tasks on the next interval.

| data-do | Shell action |
| --- | --- |
| journeyMarch | Confirm and send march. Show the fatigue risk. |
| journeyRest / journeyDay | Send day with rest true / false. |
| journeyEnter | Ask for the next terrain and route, then send enter. |
| journeyHex | Send hex with activity travel, reconnoiter or individual. For individual, collect activity.&lt;actor id&gt; fields and resolve the chosen tasks. Map only after a successful check. |
| journeyInterval | Parse minutes as a positive whole number. Collect the same fields. Omit blank assignments and advance time once. |
| journeyShare | Resolve event by catalog id. Share just the title and read text. |
| journeyCheck | Resolve event and zero-based index against the catalog. Use the party level and adjust for the DC. Ask who rolls. |
| journeyIdea | Allow the GM to choose a different approach for this event. |

All commands need engine validation on current state. Do not serialize this GM template or the full event to player clients. The event buttons send an id and optionally an index. The player copy should exclude the GM notes, outcomes and hidden DCs.
