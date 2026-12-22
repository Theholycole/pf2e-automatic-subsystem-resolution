// GM-only projections. Each button is a request, never authority to change state.
import * as D from "../duel/rules.js";
import { change, reputationAt, REPUTATIONS, POINTS } from "../campaign/reputation.js";
import { organizationFor, members, lieutenantsFor, needsBase, toNextLevel } from "../campaign/leadership.js";
import { events } from "../content/leadership.js";
import { esc, words, stat, btn, badge, line, row, title, root, nameOf, form, grid,
    number, select, panel, eventCard } from "./parts.js";

function duelist(d, actor, name, statLabel) {
    const roll = d.rolls[actor], reaction = D.reaction(d,actor);
    const action = !roll ? form(select("stat","Initiative", "perception",
        D.initiativeStats(d.kind).map(id => [id,statLabel(id)]), [actor,d.round]) +
        row(btn("duelRoll","Roll privately",{actor},true),btn("duelRecord","Enter result",{actor}))) :
        row(badge(statLabel(roll.stat) + " · " + roll.total),badge(roll.trained ? "Trained or better" : "Untrained"));
    const focus = d.focus[actor];
    return panel(name, action +
        (reaction ? line(reaction.label + (reaction.stronger ? " · stronger effect" : "")) : "") +
        (focus ? row(badge(words(focus) + " focus"),btn("duelFocus","Change focus",{actor})) : ""));
}

export function duel({state:d, names = {}, statLabel = stat}) {
    const name = id => nameOf(names,id);
    const timed = d.ends.includes("turns"), last = timed && d.round >= d.turns;
    const heading = title("GM only · " + D.KINDS[d.kind].label, d.duelists.map(name).join(" vs. ")) +
        row(badge("Round " + d.round + (timed ? " / " + d.turns : "")), ...d.ends.map(id => badge(D.ENDS[id]))) + line(d.terms);
    if (d.over) return root("duel",heading + panel(d.over.winner ? name(d.over.winner) + " wins" : "Draw",
        line(d.over.why === "cheated" ? "Cheating" : D.ENDS[d.over.why])), "");
    const order = D.order(d);
    let turn = line("Waiting for both initiative rolls. Keep the choices private.");
    if (order) {
        const [first,second] = order;
        const mayWait = D.KINDS[d.kind].everyRound && d.first == null;
        turn = row(badge("First · " + name(first)),badge("Second · " + name(second))) +
            row(mayWait ? btn("duelSecond","Let " + name(first) + " act second",{actor:first}) : "",
                last ? line("After both turns, record the judge’s decision.") : btn("duelNext","Next round",{},true));
    } else if (D.ready(d)) {
        turn = line("Tied initiative. Choose who acts first.") +
            row(...d.duelists.map(first => btn("duelTie",name(first) + " first",{first})));
    }
    const endings = [...d.ends.filter(why => why !== "turns" || (last && order)), "cheated"];
    const ending = why => row(`<strong>${esc(D.ENDS[why] ?? "Cheating")}</strong>`,
        ...d.duelists.map(winner => btn("duelEnd",name(winner) + " wins",{why,winner})),
        why === "turns" ? btn("duelEnd","Draw",{why}) : "");
    return root("duel", heading + grid(...d.duelists.map(id => duelist(d,id,name(id),statLabel))) +
        panel("Turn order",turn,true) + `<details class="ss-panel"${last && order ? " open" : ""}>
        <summary>End the duel</summary>${line("Choose the winner, even when recording a surrender.")}
        ${endings.map(ending).join("")}</details>`, "");
}

const signed = n => n > 0 ? "+" + n : String(n);
function standingChoice(group, kind, size, ruinous = false) {
    const next = change(group.points,{kind,size,ruinous});
    const data = {group:group.id,kind,size,...(ruinous ? {ruinous:"true"} : {})};
    const label = ruinous ? "Ruinous" : words(size);
    if (!next.counted) return badge(label + " · too small");
    if (!next.change) return badge(label + " · at limit");
    return btn("reputationChange",label + " " + signed(next.change) + " → " + next.points,data);
}

export function reputation({groups = []} = {}) {
    return root("reputation",title("GM only · Relationships","Reputation") + groupPanels(groups), "");
}

export function groupPanels(groups, extra = () => "") {
    const cards = groups.map(g => {
        const r = reputationAt(g.points), next = REPUTATIONS[REPUTATIONS.indexOf(r)+1];
        const actions = ["favor","disservice"].map(kind =>
            row(`<strong>${words(kind)}</strong>`, ...Object.keys(POINTS).map(size => standingChoice(g,kind,size))));
        return panel(g.name, row(badge(r.label + " · " + signed(g.points)),
            next ? esc(next.label + " at " + signed(next.at)) : "Highest standing") +
            extra(g) + (g.gm ? `<div class="ss-private"><strong>GM only</strong>${line(g.gm)}</div>` : "") + actions.join("") + `<details><summary>Exceptional changes</summary>
            ${line("A ruinous major disservice wipes out positive standing, then costs 5 more points.")}
            ${row(standingChoice(g,"disservice","major",true),btn("reputationCustom","Choose point value",{group:g.id}))}</details>`);
    });
    return row(btn("reputationAdd","Add group",{},true),"Preview each change before confirming it.") +
        (cards.join("") || line("Start with a faction, community or patron the party has met."));
}

const breakdown = rows => rows.map(r => r.count + " at level " + r.level).join(" · ") || "None";
export function leadership(options) {
    const {state:s} = options;
    return root("leadership",title("GM only · Organization level " + (organizationFor(s.followers)?.level ?? 0),s.name) +
        organizationPanels(options), "");
}

export function organizationPanels({state:s, level, statLabel = stat}) {
    const org = organizationFor(s.followers), next = toNextLevel(s.followers);
    const roster = members(s.followers), scope = ["leadership",s.id,s.followers];
    const metrics = row(badge("Followers · " + s.followers), badge("Lieutenants · " + lieutenantsFor(s.followers)),
        next != null ? badge(next + " more for level " + ((org?.level ?? 0) + 1)) : badge("Highest level"));
    const change = form(row(number("count","Followers",1,1,Number.MAX_SAFE_INTEGER,scope),
        btn("leadRecruit","Recruit",{},true),s.followers ? btn("leadLose","Record losses") : ""));
    const required = org && needsBase(org.level) && !s.base?.trim();
    const base = panel("Base of operations", line(s.base?.trim() || (required ?
        "Choose a base from level 6 unless the story calls for an exception. A caravan can serve." :
        "A headquarters can be stationary or mobile.")) + btn("leadBase",s.base ? "Edit base" : "Choose base"),required);
    const people = org ? `<details><summary>Estimated membership by level</summary>
        ${line("Followers · " + breakdown(roster.followers))}${line("Lieutenants · " + breakdown(roster.lieutenants))}
        ${line("The table gives ranges. These counts are estimates.")}</details>` : line("Recruit one follower to start the organization.");
    const prompts = !org ? "" : `<h3>Organization events</h3>` + (Number.isInteger(level) && level >= 1 && level <= 20 ?
        line("Party level " + level + " sets check DCs. Announce windfalls before optional checks.") +
        events.filter(e => e.levels[0] <= org.level && org.level <= e.levels[1])
            .map(e => eventCard(e,level,statLabel,"lead")).join("") : line("Choose a party level from 1 to 20 to see checks."));
    return panel("Membership",metrics + change + people) + base + prompts;
}
