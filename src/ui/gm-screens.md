# GM screen handoff

Import these pure functions from `src/ui/index.js`. Use only on a GM client. The
full templates include private terms, hidden choices and GM notes. Send players
only the appropriate public views. Use the existing `data-do`, `data-form` and
`data-keep` conventions. Parse numeric fields as whole numbers, check the
request against current state and confirm consequential changes. Never accept
a client-supplied preview amount, DC or claim of ownership.

## downtime({state, names})

Pass the downtime replay and names by actor id. Confirming manual work records
a settlement. No button should make a second change on an actor.

| Action | Shell responsibility |
|---|---|
| downProject | Review an optional proposal by id or copy an offer by id from the catalog. Ask for actor if missing. Edit terms, title, read, gm and days. Give the new project its own id. |
| downSchedule | Send project, start and days. Defaults suggest the first free stretch. Validate the entire span. |
| downAdvance | Advance together by at most days, then redraw at the first decision. |
| downPause / downFinish | Confirm releasing future work or finalizing the job or Craft balance, then send pause or finish for project. |
| downRoll | Resolve the waiting job or Craft skill from project and actor. Use targetDC privately. Record one resulting degree, with no result on cancellation. |
| downResult | Record the chosen degree, optional for guided activities. For guided work send read and gm separately. Never automatically describe the quality of a forgery. |
| downBill | Ask for elapsed days, living standard and period or custom cost and any coverage for actor. |
| downSettle | Confirm the GM already made the listed changes for item. Never repeat a settled item, including one needing review. |
| downHistory | Show prior events and reasons for ignored ones. Confirm any void with a warning about external settlements. |

## duel({state, names, statLabel?})

Pass the GM duel and names by duelist id. Use duelView separately for each player.
Send only the initiative choices that player may make.

- duelRoll and duelRecord supply actor and stat. Get total and training privately.
- duelFocus asks for a trained tradition for actor. duelSecond passes actor to actSecond.
- duelTie passes first to settleTie. duelNext advances after both turns.
- duelEnd supplies why and optionally winner. Confirm the judge's choice. An absent winner means a timed draw.

## reputation({groups})

Pass an array of `{id,name,points,gm?}` inside the options object. reputationAdd
creates a group. reputationChange sends group, kind, size and optionally
`ruinous="true"`. reputationCustom asks for the same choices and point value.
Preview change() again before recording the reason and the new standing.

## leadership({state, level, statLabel?})

Pass `state: {id,name,followers,base?}` with the base as a short description and
level as the party level. The organization level comes from followers. Treat
interpolated counts as estimates. leadRecruit and leadLose send positive count,
with the latter applying a negative delta through recruit(). leadBase edits the
description. For leadShare, leadCheck and leadIdea follow the journey screen
contract with the leadership catalog and event id. Only share title and read.
A windfall is granted before any optional checks.

## campaign({state, level, statLabel?})

Pass the full GM campaign replay and party level. This is a single GM window.
The group and organization sections reuse the reputation and leadership actions
above. The shell must check every request against the latest record. Pass only
the campaign engine's publicView to players. Never send the rendered GM screen.

| Action | Shell responsibility |
|---|---|
| campaignDays | Check that day still matches. Show the new day and any deadlines crossed, then confirm one days event. |
| campaignHistory | Show the GM log with private reasons. Preview the effect of voiding an event before confirming it. |
| campaignThread | Ask for title, optional deadline, read and gm text. Start hidden with a fresh id. |
| campaignClose | Ask for optional read text for thread. Show who will see the outcome before recording it. |
| campaignShow / campaignHide | Confirm target identity. Preview the public fields before showing. Send show with literal boolean true / false respectively. Hiding cannot retract a previous disclosure. |
| campaignPoints | Confirm an absolute reputation correction for group, with a private reason. |
| campaignFound | Ask for organization name, followers and optional base. Explain the fields players see. |
| campaignNote | Send only gm from the private form. |
| campaignShareNote | Open a separate blank composer and confirm read text. Never copy the private draft. |

Use favor for reputationChange and reputationCustom, including disservices.
Convert the optional ruinous flag with an explicit comparison to "true".
Use the organization from campaign state for recruiting and base changes.
Leadership prompts use party level for DCs. They do not advance the campaign.
