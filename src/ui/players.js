// Player copies only. Build controls from the recipient's actor IDs and public fields.
import { activities } from "../content/exploration.js";
import { ENDS, KINDS, initiativeStats } from "../duel/rules.js";
import { badge, btn, coins, esc, form, keep, line, nameOf, panel, root, row, select, stat, title, words } from "./parts.js";

const card = (heading, body) => root("player", heading + body, "");
const span = b => b.start === b.end ? "Day " + b.start : "Days " + b.start + "–" + b.end;
const entry = (heading, body) => `<article class="ss-approach"><strong>${esc(heading)}</strong>${body}</article>`;

export function journeyPlayer({view:v, names = {}, myActors = []}) {
    const route = [words(v.terrain), v.road && "Road", v.river && "River"].filter(Boolean).join(" · ");
    const time = Math.floor(v.minutes / 60) + " h " + (v.minutes % 60) + " min elapsed";
    const left = v.left === 0.5 ? "½ activity left" : v.left + (v.left === 1 ? " activity left" : " activities left");
    const summary = row(badge(time), badge(left), v.marching ? badge("Forced march") : "",
        v.arrived ? badge("Hex crossed") : "", v.mapped ? badge("Mapped") : "");
    const assignments = v.assignments.map(({actor,activityId}) => {
        const activity = activities.find(a => a.id === activityId);
        const mine = myActors.includes(actor);
        return entry(nameOf(names,actor), row(mine ? badge("You") : "", esc(activity?.label ?? "Other activity")) +
            (mine ? line(activity?.reminder) : ""));
    });
    return card(title("Journey · Day " + v.day, v.title || "On the road"),
        panel(route,summary) + panel("Current activities", assignments.join("") ||
            line(v.marching ? "The party is travelling." : "No activities assigned.")) +
        v.shared.map(e => panel(e.title,line(e.read))).join(""));
}

function work(p) {
    const dates = [...p.blocks].sort((a,b) => a.start - b.start).map(span).join(" · ");
    const progress = p.length == null ? p.worked + (p.worked === 1 ? " day worked" : " days worked") :
        p.worked + " / " + p.length + " days worked";
    const status = p.status === "waiting" ? "Awaiting result" : words(p.status);
    const results = [];
    if (p.amountCp != null && p.amountCp !== 0)
        results.push((p.amountCp < 0 ? "Cost " : "Earned ") + coins(Math.abs(p.amountCp)));
    if (p.balanceCp > 0) results.push("Remaining cost " + coins(p.balanceCp));
    if (p.hp > 0) results.push("Recovery " + p.hp + " HP");
    return entry(p.title,row(badge(status),badge(progress)) + line(p.read) + line(dates || "Unscheduled") +
        line(results.join(" · ")) + line(p.result));
}

export function downtimePlayer({view:v, names = {}, myActors = []}) {
    const heading = v.day > v.spanDays ? "Downtime complete" : "Day " + v.day + " of " + v.spanDays;
    const people = [...new Set(myActors)].map(actor => {
        const mine = item => item.actor === actor;
        const workList = v.projects.filter(mine).map(work);
        const proposals = v.proposals.filter(mine).map(p =>
            row(badge(p.accepted ? "Accepted" : "Proposed"),esc(p.read)));
        const bills = v.bills.filter(mine).map(b => line(span(b) + " · Living costs " + coins(Math.abs(b.amountCp))));
        const propose = form(`<label>Propose a project<textarea ${keep(["downtime",actor],"text")}
            rows="2" maxlength="500" placeholder="What would you like to do?"></textarea></label>` +
            btn("downPropose","Send idea to GM",{actor},true));
        return panel(nameOf(names,actor), (workList.join("") || line("No projects yet.")) +
            bills.join("") + proposals.join("") + propose);
    });
    return card(title("Downtime",heading),people.length ?
        people.join("") + line("Check with the GM before changing money or HP on your sheet.") :
        line("No characters assigned to you."));
}

export function duelPlayer({view:v, names = {}, myActors = [], statLabel = stat}) {
    const name = id => nameOf(names,id);
    const mine = v.duelists.filter(id => myActors.includes(id));
    const round = "Round " + v.round + (v.ends.includes("turns") ? " / " + v.turns : "");
    const heading = title(KINDS[v.kind].label,v.duelists.map(name).join(" vs. "));
    const terms = row(badge(round),...v.ends.map(key=>badge(ENDS[key]))) + line(v.terms);
    if (v.over) return card(heading,terms + panel(v.over.winner ? name(v.over.winner) + " wins" : "Draw",
        line(v.over.why === "cheated" ? "Cheating" : ENDS[v.over.why])));
    const order = v.order ? row(badge("First · " + name(v.order[0])),badge("Second · " + name(v.order[1]))) :
        line(v.rolled.length === v.duelists.length ? "The judge will settle the tie." :
            "Waiting for " + v.duelists.filter(id=>!v.rolled.includes(id)).map(name).join(" and ") + ".");
    const rolls = mine.filter(id => !v.rolled.includes(id)).map(actor =>
        form(select("stat",name(actor) + " · Initiative","perception",
            initiativeStats(v.kind).map(id=>[id,statLabel(id)]),["duel",actor,v.round]) +
            btn("duelRoll","Roll initiative",{actor},true)));
    const own = mine.length && v.own ? row(badge(statLabel(v.own.stat) + " · " + v.own.total),
        v.own.reaction ? badge(v.own.reaction.label) : "") : "";
    const focus = mine.length && v.focus ? badge(words(v.focus) + " focus") : "";
    return card(heading,terms + panel("Turn order",order) +
        (mine.length ? panel("Your initiative",rolls.join("") + own + focus) : ""));
}

export function campaignPlayer({view:v}) {
    const org = v.organization;
    const groups = v.groups.map(g=>entry(g.name,row(badge(words(g.reputation))) + line(g.read)));
    const threads = v.threads.map(t=>entry(t.title,
        row(badge(t.closed == null ? "Open since day " + t.opened : "Closed on day " + t.closed)) +
        line(t.read) + line(t.outcome)));
    const notes = [...v.log].reverse().map(n => entry("Day " + n.day,line(n.read)));
    const sections = [
        org && panel(org.name,row(badge("Level " + org.level),badge("Followers · " + org.followers)) +
            (org.base ? line("Base · " + org.base) : "")),
        threads.length && panel("Threads",threads.join("")),
        groups.length && panel("Reputation",groups.join("")),
        notes.length && panel("Updates",notes.join(""))
    ].filter(Boolean);
    return card(title("Campaign · Day " + v.day,v.title || "Campaign record"),
        sections.join("") || line("No updates shared yet."));
}
