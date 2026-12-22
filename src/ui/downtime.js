import { offers } from "../content/downtime.js";
import { DEGREES } from "../engine/degree.js";
import { esc, words, btn, badge, line, row, title, root, nameOf, form, grid, text,
    number, select, panel, replayFeedback } from "./parts.js";

const cp = amount => amount + " cp";
const span = b => b.start === b.end ? "Day " + b.start : "Days " + b.start + "–" + b.end;
const worked = p => p.worked + (p.length == null ? "" : " / " + p.length) + " days worked";

function settlement(s, item) {
    const paid = s.settlements.find(x => x.item === item.id);
    if (paid) return badge(paid.review ? "Check previous settlement" : "Confirmed");
    return btn("downSettle","Confirm manual changes",{item:item.id});
}

function decision(p) {
    const check = ["earn-income","craft"].includes(p.kind);
    const choices = DEGREES.map(d => [d,words(d)]);
    const scope = ["result",p.id];
    const fields = check ? "" : grid(text(scope,"gm","Private result"),text(scope,"read","Result to share"));
    const option = select("degree","Degree","",[["",check ? "Choose a result" : "No degree"], ...choices],scope);
    const roll = check ? btn("downRoll","Roll " + words(p.kind === "craft" ? "crafting" : p.terms.skill),{project:p.id},true) : "";
    return form(fields + row(roll,option,btn("downResult","Record result",{project:p.id},!check)));
}

// Find the first gap without walking every day in a long campaign.
function firstGap(s,projects) {
    let start = s.day;
    const blocks = projects.flatMap(p => p.blocks).sort((a,b) => a.start - b.start);
    for (const b of blocks) {
        if (b.start > start) return {start, days:b.start - start};
        start = Math.max(start,b.end + 1);
    }
    return {start, days:s.spanDays - start + 1};
}

function projectCard(s,p,gap) {
    const data = {project:p.id};
    const future = p.blocks.some(b => b.end >= s.day);
    const booked = p.blocks.reduce((n,b) => n + b.end - b.start + 1,0);
    const remaining = Math.min(s.spanDays-gap.start+1,p.length == null ? Infinity : p.length-booked);
    const time = [...p.blocks].sort((a,b)=>a.start-b.start).map(span).join(" · ");
    const details = row(badge(words(p.kind)),badge(worked(p)),p.secret ? badge("Secret") : "",
        p.terms.skill ? badge(words(p.terms.skill)) : "", p.targetDC != null ? badge("DC " + p.targetDC) : "",
        p.degree ? badge(words(p.degree)) : "");
    const money = [];
    if (p.kind === "craft") {
        if (!p.degree) money.push("Setup " + p.worked + " / " + p.setupDays + " days", "Materials " + cp(p.terms.suppliedCp));
        if (p.balanceCp != null) money.push("Balance " + cp(p.balanceCp));
        if (p.salvageCp != null) money.push("Salvaged " + cp(p.salvageCp));
    }
    if (p.dailyCp != null) money.push(cp(p.dailyCp) + " per day");
    if (p.amountCp || (p.status === "complete" && p.kind === "earn-income")) {
        money.push((p.amountCp < 0 ? "Cost " : "Earned ") + cp(Math.abs(p.amountCp)));
    }
    if (p.kind === "rest" && p.status === "complete") money.push("Recover " + p.hp + " HP");
    let controls;
    if (p.status === "waiting") controls = decision(p);
    else if (p.status === "complete") controls = row(badge("Complete"),settlement(s,p));
    else {
        const scope = ["schedule",p.id,s.day,booked,gap.start,gap.days];
        controls = row(future ? btn("downPause","Free remaining days",data) : "",
            p.degree ? btn("downFinish",p.kind === "craft" ? "Pay balance · " + cp(p.balanceCp) : "End job",data) : "");
        const craftDays = p.kind !== "craft" ? remaining : p.degree ? Math.ceil(p.balanceCp / p.dailyCp) : p.setupDays - p.worked;
        const suggested = Math.min(gap.days,remaining,craftDays);
        if (remaining > 0) controls += form(row(
            number("start","Start day",gap.start,s.day,s.spanDays,scope),
            number("days","Days",suggested,1,remaining,scope),btn("downSchedule","Schedule",data)));
    }
    const notes = [p.read,p.gm,p.result?.gm,p.result?.degree && words(p.result.degree)].filter(Boolean);
    return `<article class="ss-approach"><strong>${esc(p.title)}</strong>${details}
        ${line(time || "Unscheduled")}${line(money.join(" · "))}
        ${notes.length ? `<details class="ss-private"><summary>GM notes and brief</summary>${notes.map(line).join("")}</details>` : ""}
        ${p.result?.read ? line("Shared · " + p.result.read) : ""}${controls}</article>`;
}

function character(s,actor,names) {
    const projects = s.projects.filter(p => p.actor === actor);
    const waiting = projects.some(p => p.status === "waiting");
    const ideas = s.proposals.filter(i => s.day <= s.spanDays && i.actor === actor && !i.project)
        .map(i => row(esc(i.read),btn("downProject","Review proposal",{actor,proposal:i.id})));
    const booked = projects.some(p => p.blocks.some(b => b.start <= s.day && b.end >= s.day));
    const open = s.day <= s.spanDays;
    const actions = row(waiting ? badge("Result due") : open ? badge(booked ? "Booked today" : "Free today") : "",
        open ? btn("downProject","New project",{actor}) : "",s.day > 1 ? btn("downBill","Living costs",{actor}) : "");
    const bills = s.bills.filter(b => b.actor === actor).map(b =>
        row(esc(span(b) + " · " + words(b.standard) + " · " + cp(Math.abs(b.amountCp))),settlement(s,b)));
    const gap = firstGap(s,projects);
    const cards = projects.map(p=>projectCard(s,p,gap)).join("");
    return panel(nameOf(names,actor),actions + ideas.join("") + cards + bills.join(""),waiting);
}

export function downtime({state:s,names = {}}) {
    const left = s.spanDays - s.day + 1;
    const due = s.projects.filter(p => p.status === "waiting");
    const clock = due.length ? line("Resolve before advancing · " + due.map(p=>nameOf(names,p.actor) + " — " + p.title).join(", ")) :
        left ? form(row(number("days","Advance up to (days)",left,1,left,["clock",s.day]),
            btn("downAdvance","Advance together",{},true)) + line("Stops at the first check or completion.")) :
            line("All days elapsed. Check manual changes and living costs.");
    const review = s.settlements.filter(x => x.review).map(x =>
        panel("Check previous settlement",line(nameOf(names,x.actor) + " · " + x.item + " · " + cp(x.amountCp) +
            " · " + x.hp + " HP") + line("Compare the confirmed changes with the sheet before making corrections."),true));
    const catalog = offers.map(o => `<details class="ss-approach"><summary>${esc(o.title)} · ${esc(words(o.kind))}</summary>
        ${line(o.read)}<div class="ss-private">${line(o.gm)}</div>
        ${btn("downProject","Choose character and terms",{offer:o.id})}</details>`).join("");
    return root("downtime",title("GM only · Downtime",left ? "Day " + s.day + " of " + s.spanDays : "Downtime complete") +
        clock + replayFeedback(s.ignored) + review.join("") +
        (left ? `<details class="ss-panel"><summary>Browse opportunities · ${offers.length}</summary>${catalog}</details>` : "") +
        s.party.map(m=>character(s,m.id,names)).join("") +
        line("Amounts are previews. Confirm only after updating the character sheet by hand.") +
        btn("downHistory","Review history"), "");
}
