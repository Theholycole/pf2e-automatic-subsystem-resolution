import { activities, events as journeyEvents } from "../content/exploration.js";
import { safeMarchDays } from "../journey/rules.js";
import { SYSTEMS, CHASE_KINDS } from "../engine/systems.js";
import { approachDC, blockedBy } from "../engine/scene.js";
import { ADJUST, SIMPLE_DC, resolveDC } from "../engine/dc.js";
import { DEGREES } from "../engine/degree.js";
import { rosterOptions } from "../builder/roster.js";
import { spent } from "../engine/project.js";
import { places } from "../content/index.js";

const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
})[c]);
const words = value => String(value).replace(/([a-z])([A-Z])/g,"$1 $2").replaceAll("-", " ").replace(/^./, s=>s.toUpperCase());
const stat = s => s.startsWith("lore:") ? words(s.slice(5)) + " Lore" : words(s);
const attrs = data => Object.entries(data).map(([k,v]) => ` data-${k}="${esc(v)}"`).join("");
const btn = (action, label, data = {}, primary = false) =>
    `<button type="button" data-do="${action}"${attrs(data)}${primary ? ' class="ss-primary"' : ""}>${esc(label)}</button>`;
const guidance = n => line(n.gm) + (n.creative?.length ? line("Alternative — " + n.creative[0]) : "") + (n.fail ? line("Setback — " + n.fail) : "");
const line = text => text ? `<p>${esc(text)}</p>` : "";
const badge = text => `<span class="ss-badge">${esc(text)}</span>`;
const row = (...items) => `<div class="ss-row">${items.join("")}</div>`;
const title = (kicker, name) => `<header class="ss-heading"><span>${esc(kicker)}</span><h2>${esc(name)}</h2></header>`;
const root = (view, body, scene) => `<section class="pf2e-ss ss-${view}" data-scene="${esc(scene)}">${body}</section>`;
const nameOf = (names, actor) => Object.hasOwn(names,actor) ? names[actor] : "Character";
const round = (s, rounds) => s.round == null ? "" : badge("Round " + s.round + (rounds ? " / " + rounds : ""));
const metrics = (s, system, rounds) => row(round(s,rounds), badge(words(s.status)),
    s.points != null && ["research","custom","diminishing"].includes(system) ? badge(SYSTEMS[system].unit + "s " + s.points) : "",
    s.awareness != null && system === "infiltration" ? badge("Awareness " + s.awareness) : "",
    s.chase?.pursuers != null ? badge(s.chase.party < s.chase.pursuers ? "Behind by " + (s.chase.pursuers - s.chase.party) : "Party lead " + (s.chase.party - s.chase.pursuers)) : "");
const keep = (scope, key) => `name="${esc(key)}" data-keep="${esc(JSON.stringify([scope,key]))}"`;
const form = body => `<div data-form>${body}</div>`;
const grid = (...fields) => `<div class="ss-fields">${fields.join("")}</div>`;
const text = (scope, name, label) => `<label>${esc(label)}<input ${keep(scope,name)} maxlength="500"></label>`;
const select = (key, label, value, entries, scope = "builder") => `<label>${esc(label)}<select ${keep(scope,key)}>${entries.map(([id,v]) =>
    `<option value="${esc(id)}"${value === id ? " selected" : ""}>${esc(v)}</option>`).join("")}</select></label>`;
const list = keys => keys.map(k => [k, words(k)]);
const labels = map => Object.entries(map).map(([k,v]) => [k,v.label]);
const number = (key,label,value,min,max,scope="builder") => `<label>${esc(label)}<input type="number" step="1" min="${esc(min)}" max="${esc(max)}" ${keep(scope,key)} value="${esc(value)}"></label>`;

function actions(node, dc, statLabel) {
    return `<ul class="ss-ways">${[...(node.approaches ?? []),...(node.discover ?? [])].map(w =>
        `<li><b>${node.discover?.includes(w) ? "Discover · " : ""}${esc(statLabel(w.stat))}</b> ${esc(w.label)} ${badge("DC " + dc(w))}</li>`).join("")}</ul>`;
}
function goal(n) {
    if (n.need) return n.need + (n.mode === "individual" ? " each" : " points");
    if (n.max) return "Limit " + n.max;
    return words(n.kind ?? "obstacle");
}

function rosterFields(roster, selection) {
    return `<fieldset class="ss-wide ss-roster"><legend>Participants</legend>
        ${grid(...roster.map(m => `<label class="ss-check">
            <input type="checkbox" ${keep("builder","party." + m.id)}${selection.party.includes(m.id) ? " checked" : ""}>
            <span>${esc(m.name)} · Level ${esc(m.level)}</span></label>`))}
        <output aria-live="polite">${selection.partySize ? esc(selection.partySize + (selection.partySize === 1 ? " character" : " characters") + " · Party level " + selection.level) : "Select at least one character."}</output>
    </fieldset>`;
}

export function builder({ options = {}, roster = [], setup, notes = [], preparing = true, statLabel = stat } = {}) {
    const o = { system:"chase", level:1, partySize:4, place:"urban", length:"medium", difficulty:"standard", chaseKind:"flee", ...setup?.builder, ...options };
    const selected = roster.length ? rosterOptions(roster, {party: setup?.party?.length ? setup.party : undefined, ...options}) : null;
    const fields = [
        select("system","Subsystem",o.system,labels(SYSTEMS)),
        select("place","Setting",o.place,list(places)),
        ...(selected ? [rosterFields(roster,selected)] : [
            number("level","Party level",o.level,1,20),
            number("partySize","Party size",options.party?.length || o.partySize,1,100)]),
        select("length","Length",o.length,list(["short","medium","long"])),
        select("difficulty","DC adjustment",o.difficulty,[["easy","Easy (−2)"],["standard","Standard"],["hard","Hard (+2)"]]),
        o.system === "chase" ? select("chaseKind","Chase type",o.chaseKind,labels(CHASE_KINDS)) : "",
        number("count","Count (blank for auto)",options.count ?? "",o.chaseKind === "pursue" && o.system === "chase" ? 3 : 1,
            ["influence","research"].includes(o.system) ? 5 : 11)
    ];
    const preview = setup ? setup.nodes.map((n,i) =>
        `<details class="ss-panel"${i ? "" : " open"}><summary>${esc(i+1)}. ${esc(n.title)} ${badge(goal(n))}</summary>
        ${line(n.read)}${actions(n,w => resolveDC(w.dc,{level:setup.level,shift:n.dcShift ?? 0}),statLabel)}
        ${guidance(n)}
        ${row(btn("editNode","Edit",{node:n.id}),btn("replaceNode","Replace only this",{node:n.id}))}</details>`).join("") : "";
    if (!preparing) return root("builder",line("This scene has started. Duplicate it to prepare another version."));
    return root("builder", title("GM preparation","Build an encounter") +
        form(`<div class="ss-fields"><label class="ss-wide">Scene title<input ${keep("builder","title")} placeholder="Use suggested title" value="${esc(options.title ?? setup?.builder?.customTitle)}"></label>${fields.join("")}</div>` +
        row(btn("generate",setup ? "Generate again" : "Generate scene",{},true),btn("library","Browse challenges"))) +
        notes.map(line).join("") + (setup ? `<h3>${esc(setup.title)}</h3>${line(setup.read)}` +
        row(btn("editSetup","Scene rules"),btn("saveDraft","Save draft"),btn("start","Start scene",{},true)) + preview : ""));
}

function decisions(record, waiting, names, statLabel) {
    const {setup} = record;
    const prompts = waiting.crossed.map(c => {
        const source = c.node ? setup.nodes.find(n=>n.id===c.node) : setup;
        const reward = source?.thresholds?.find(t=>(t.id ?? t.at)===c.threshold);
        const label = c.awareness != null ? "Awareness " + c.awareness + (c.complication ? " · Complication" : "") : words(c.key.replaceAll(":"," "));
        return `<article class="ss-panel ss-prompt"><b>${esc(reward?.title ?? label)}</b>${line(reward?.text)}${line(reward?.gm)}
            ${row(reward ? btn("reveal","Share with players",{key:c.key}) : "",btn("dismiss","Acknowledge",{key:c.key}))}</article>`;
    });
    for (const p of waiting.proposals) prompts.push(`<article class="ss-panel ss-prompt"><b>${esc(nameOf(names,p.actor))} proposes</b>
        ${line(setup.nodes.find(n=>n.id===p.node)?.title)}${line(p.text)}${proposalForm(p,statLabel)}</article>`);
    return prompts.length ? "<h3>Decisions</h3>" + prompts.join("") : "";
}

export function dashboard({record, state, waiting, names = {}, statLabel = stat}) {
    const {setup} = record, active = state.status === "running";
    const used = spent(record);
    const nodes = setup.nodes.map((n,i) => {
        const at = state.nodes[n.id], current = state.chase ? state.chase.party === i : at.open && !at.done;
        const progress = n.max ? at.earned + " / " + n.max : n.need ? at.points + " / " + n.need * (n.mode === "individual" ? setup.party.length : 1) : String(at.points);
        const tag = at.done ? "Complete" : !at.open ? "Closed" : current ? "Active" : "Waiting";
        const hidden = n.hidden && !record.shown.nodes.includes(n.id);
        return `<div class="ss-challenge">${btn("editNode","Edit",{node:n.id})}<details class="ss-panel"${current && active ? " open" : ""}><summary>${esc(n.title)} ${badge(tag)} ${badge(progress)} ${hidden ? badge("GM only") : ""}</summary>
            ${line(n.read)}${current && at.open && active && !at.done ? resolvePanel(n,setup,state,names,statLabel,used) : actions(n,w=>approachDC(setup,state,n,w),statLabel)}
            <div class="ss-private"><b>GM notes</b>${guidance(n)}
            ${(n.facts ?? []).map(f=>fact(n,f)).join("")}</div>
            ${n.mode === "individual" ? row(...setup.party.map(a=>badge(nameOf(names,a) + " " + (at.by[a] ?? 0) + " / " + n.need))) : ""}
            ${row(active && !at.done ? btn("open", at.open ? "Close" : "Open",{node:n.id,on:!at.open}) : "",
                n.hidden ? btn("show",hidden ? "Show" : "Hide",{node:n.id,on:hidden}) : "",
                ...[...(n.approaches ?? []),...(n.discover ?? [])].filter(w=>w.hidden).map(w=>{
                    const show = !record.shown.approaches.includes(n.id+":"+w.id);
                    return btn("show",(show?"Share ":"Hide ")+w.label,{node:n.id,approach:w.id,on:show});
                }))}
            ${adjustPanel(n,setup,names)}</details></div>`;
    });
    return root("dashboard",title(record.live ? "GM · Shared" : "GM · Private",setup.title) + metrics(state,setup.system,setup.rounds) +
        row(...setup.party.map(id=>badge(nameOf(names,id) + (state.acted[id] ? " ✓" : " · ready")))) +
        row(btn("groupCheck","Group check"),btn("editSetup","Scene rules"),btn("history","History"),
            btn("live",record.live ? "Stop sharing" : "Share with players",{on:!record.live}),
            active ? btn("status","End scene",{status:"ended"}) : btn("restart","Reopen scene")) +
        decisions(record,waiting,names,statLabel) + "<h3>Challenges</h3>" + nodes.join("") +
        (active ? roundControls(setup,state,names) : "") + history(record,names),record.id);
}

export function playerCard({ view, names = {}, myActors = [], statLabel = stat }) {
    const active = view.status === "running";
    const mine = view.party.filter(id=>myActors.includes(id));
    const ready = id => active && !(SYSTEMS[view.system].onePerRound && view.acted.includes(id));
    const panels = view.nodes.filter(n=>n.current && !n.done).map(n => {
        const buttons = mine.filter(actor=>ready(actor) && !(n.mode === "individual" && n.by?.[actor] >= n.need)).map(actor => {
            const ways = [...n.approaches,...(n.discovery ?? [])].filter(w=>!w.for || w.for === actor);
            const choices = ways.map(w=>`<button type="button" data-do="roll"${attrs({actor,node:n.id,approach:w.id})}>
                <strong>${n.discovery?.includes(w) ? "Discover · " : ""}${esc(statLabel(w.stat))}${w.dc == null ? "" : " · DC " + esc(w.dc)}</strong>
                <span>${esc(w.label)}</span></button>`).join("");
            return `<h4>${esc(nameOf(names,actor))}</h4><div class="ss-choices">${choices}</div>` +
                (view.propose ? form(`<label>Propose another approach<textarea ${keep(["proposal",actor,n.id],"text")} rows="2" maxlength="500" placeholder="Describe what you try"></textarea></label>` + btn("propose","Send idea to GM",{actor,node:n.id})) : "");
        }).join("");
        return `<article class="ss-panel"><h3>${esc(n.title)}</h3>${line(n.read)}
            ${n.need != null ? badge(n.points + " / " + n.need * (n.mode === "individual" ? view.party.length : 1)) : ""}${buttons}</article>`;
    });
    const proposals = view.proposals.map(p=>line(words(p.status) + " — " + p.text) + line(p.answer)).join("");
    const reveals = view.reveals.map(r=>`<article class="ss-panel"><b>${esc(r.title)}</b>${line(r.text)}</article>`).join("");
    const passes = panels.length && SYSTEMS[view.system].onePerRound ? mine.filter(ready).map(actor=>btn("pass","Pass · " + nameOf(names,actor) + (view.system==="chase" ? " (−1 point)" : ""),{actor})) : [];
    return root("player",title(SYSTEMS[view.system].label,view.title) + metrics(view,view.system,view.rounds) + line(view.intro) +
        (active && !panels.length ? line("Waiting for the next challenge.") : "") +
        (active && mine.length && !mine.some(ready) ? line("You’ve acted this round.") : "") +
        panels.join("") + proposals + reveals + row(...passes),view.id);
}

const skills = "acrobatics arcana athletics crafting deception diplomacy intimidation medicine nature occultism performance religion society stealth survival thievery perception fortitude reflex will".split(" ");

function proposalForm(p,statLabel) {
    const scope = ["answer",p.id];
    const answer = (verdict,label) => btn("answer",label,{proposal:p.id,verdict},verdict==="roll");
    return form(grid(
        select("stat","Statistic","athletics",[...skills.map(s=>[s,statLabel(s)]),["lore","Lore"]],scope),
        text(scope,"lore","Lore subject (Lore only)"),
        select("dcType","DC method","level",[["level","Scene level"],["simple","Simple DC"],["fixed","Fixed DC"]],scope),
        select("adjust","Level or simple adjustment","standard",list(Object.keys(ADJUST)),scope),
        select("rank","Simple proficiency","trained",list(Object.keys(SIMPLE_DC)),scope),
        number("dcValue","Fixed DC","",0,100,scope),
        number("points","Points if automatic",1,-100,100,scope),
        text(scope,"answer","Reply to player")) +
        `<label class="ss-check"><input type="checkbox" ${keep(scope,"save")}> Keep the roll option for everyone</label>` +
        row(answer("roll","Allow roll"),answer("points","Award points"),answer("decline","Decline")));
}

function fact(node,f) {
    const data = {node:node.id,fact:f.id};
    return line(f.text) + (f.falseText ? line("False lead — " + f.falseText) : "") +
        (node.kind === "npc" && f.id ? row(btn("fact","Share fact with all",data),
            f.falseText ? btn("fact","Share false lead with all",{...data,wrong:true}) : "") : "");
}

function resolvePanel(node,setup,state,names,statLabel,used) {
    const actors = setup.party.filter(id => (!node.affects || node.affects.includes(id)) && (!SYSTEMS[setup.system].onePerRound || !state.acted[id] || node.free)
        && !blockedBy(setup,state,id,node.id) && (node.mode !== "individual" || (state.nodes[node.id].by[id] ?? 0) < node.need));
    if (!actors.length) return line("No participant is ready for this challenge.");
    const scope = ["resolve",node.id], args = {node:node.id};
    const edges = Object.values(state.edge).filter(e=>!e.spent);
    const choices = [...(node.approaches ?? []), ...(node.discover ?? [])].map(way => {
        if (way.for && used.has(way.id)) return "";
        const eligible = actors.filter(actor => !way.for || actor === way.for);
        if (!eligible.length) return "";
        const discover = node.discover?.includes(way);
        const label = (discover ? "Discover · " : "") + statLabel(way.stat);
        const controls = eligible.map(actor => {
            const data = {node:node.id, approach:way.id, actor};
            const name = nameOf(names,actor);
            const results = DEGREES.map((degree,i) => {
                const full = name + " · " + label + " · " + words(degree);
                return `<button type="button" data-do="${discover ? "discoverResult" : "result"}"${attrs({...data, degree})}
                    title="${esc(full)}" aria-label="${esc(full)}">${["Crit fail","Fail","Success","Crit success"][i]}</button>`;
            }).join("");
            return `<div class="ss-turn"><span>${esc(name)}</span>
                <button type="button" class="ss-primary" data-do="roll"${attrs(data)}
                    aria-label="${esc("Roll " + label + " for " + name)}">Roll</button>${results}</div>`;
        }).join("");
        return `<div class="ss-approach"><b>${esc(label)}</b> ${badge("DC " + approachDC(setup,state,node,way))}
            ${esc(way.label)}${controls}</div>`;
    }).join("");
    const edge = edges.length ? select("edge","Use Edge on manual failure","",[["","None"],...edges.map(e=>[e.id,e.title])],scope) : "";
    return form(edge + choices) +
        form(grid(select("actor","Automatic award to",actors[0],actors.map(a=>[a,nameOf(names,a)]),[...scope,actors]),
            number("points","Points",1,-100,100,scope)) + row(btn("works","Award points",args)));
}

function adjustPanel(node,setup,names,track="points") {
    const scope = ["adjust",node?.id ?? null,track];
    return form(grid(
        node?.mode==="individual" ? select("actor","Character",setup.party[0],setup.party.map(a=>[a,nameOf(names,a)]),scope) : "",
        number("delta","Change " + (node ? "points" : track),"",-100,100,scope),
        text(scope,"reason","Reason")) + row(btn("adjust","Apply adjustment",node ? {node:node.id} : {track})));
}

function roundControls(setup,state,names) {
    const perRound = SYSTEMS[setup.system].onePerRound;
    const passes = perRound ? setup.party.filter(a=>!state.acted[a]).map(a=>btn("pass","Pass · " + nameOf(names,a),{actor:a})) : [];
    const track = state.chase?.pursuers != null ? "pursuers" : setup.system === "infiltration" ? "awareness" : "points";
    return (perRound && passes.length ? line(setup.system === "chase" ? "Passing costs 1 Chase Point." : "Still to act") + row(...passes) : "") +
        form(row(track==="pursuers" ? number("pace","Opponent pace",setup.chase.pace ?? 1,0,100,"round") : "",btn("round","Next round",{},true))) +
        (["chase","influence"].includes(setup.system) && track==="points" ? "" : adjustPanel(null,setup,names,track));
}

function history(record,names) {
    const voided = new Set(record.events.filter(e=>e.type==="void").map(e=>e.target));
    const entries = record.events.filter(e=>e.type!=="void" && !voided.has(e.id)).reverse();
    return `<h3 data-history>History &amp; corrections</h3>` + (entries.length ? entries.map(e=>row(
        badge(words(e.type)), esc(e.actor ? nameOf(names,e.actor) : ""),
        esc(record.setup.nodes.find(n=>n.id===e.node)?.title), esc(e.degree ? words(e.degree) : e.reason ?? e.status ?? ""),
        btn("undo","Undo",{event:e.id}))).join("") : line("No actions recorded yet."));
}

// GM only. The shell sends only the chosen read-aloud or check to players.
const journeyProgress = (label, count, total) =>
    `<div><strong>${esc(label)}</strong> · ${esc(count)} / ${esc(total)}
    <progress aria-label="${esc(label)}" max="${esc(total)}" value="${esc(count)}"></progress></div>`;

function journeyEvent(e, level, statLabel) {
    const data = { event: e.id };
    const ways = e.approaches.map((way, index) => {
        const dc = resolveDC({ type: "level", adjust: way.adjust }, { level });
        return `<li>${row(btn("journeyCheck", statLabel(way.stat) + " · DC " + dc, { ...data, index }), esc(way.label))}</li>`;
    });
    return `<details class="ss-panel"><summary>${badge(words(e.kind))} ${esc(e.title)}</summary>
        ${line(e.read)}${row(btn("journeyShare","Share introduction",data),btn("journeyIdea","Other approach",data))}
        <div class="ss-private"><strong>GM only</strong>${line(e.gm)}
        <ul class="ss-ways">${ways.join("")}</ul>
        ${[...DEGREES].reverse().map(d => `<p><strong>${words(d)}</strong> · ${esc(e.outcomes[d])}</p>`).join("")}</div></details>`;
}

function assignments(s, names, current, mode) {
    const hex = mode === "hex";
    const choices = activities.filter(a => !a.group && (hex ? a.hex && (a.id !== "map-the-area" || s.scouted >= s.scoutCost)
        : a.id !== "map-the-area" && a.id !== "fortify-camp"));
    const options = [["", hex ? "Other activity" : "No assignment"], ...choices.map(a =>
        [a.id, a.label + (a.minutes && !hex ? " · " + a.minutes + " min" : "") + (a.check?.secret ? " · secret" : "")])];
    const scope = JSON.stringify([mode,s.day,s.hexes]);
    const rows = s.party.map(m => {
        const id = current.find(a => a.actor === m.id)?.activityId;
        const days = Math.max(0,safeMarchDays(m.con)-m.marched);
        const note = m.fatigued ? "Fatigued" : `${days} safe march ${days === 1 ? "day" : "days"} left`;
        return `<div>${select("activity."+m.id, nameOf(names,m.id), id, options, scope)}
            <small>${esc(m.speed)} ft · ${esc(note)}</small></div>`;
    });
    const controls = hex ? btn("journeyHex","Spend 1 activity",{activity:"individual"},true)
        : row(number("minutes","Minutes together",10,1,1440,scope),btn("journeyInterval","Advance time",{},true));
    const help = choices.map(a => `<li><strong>${esc(a.label)}</strong> · ${esc(a.reminder)}</li>`).join("");
    return form(grid(...rows) + controls) + `<details><summary>Activity reminders</summary><ul class="ss-ways">${help}</ul></details>`;
}

function journeyFeedback(ignored) {
    if (!ignored?.length) return "";
    const earlier = ignored.slice(0, -1).reverse();
    return `<aside class="ss-panel ss-prompt" role="status"><strong>Last action skipped during replay</strong>
        ${line(ignored.at(-1).why)}
        ${earlier.length ? `<details><summary>Earlier skipped actions (${earlier.length})</summary>
            <ul>${earlier.map(e => `<li>${esc(e.why)}</li>`).join("")}</ul></details>` : ""}</aside>`;
}

export function journey({ state: s, names = {}, assignments: current = [], level, statLabel = stat }) {
    const fresh = !s.acted && !s.minutes && !s.marching;
    const available = s.left >= 1 && s.party.length > 0 && s.perDay > 0;
    const scouted = s.scouted >= s.scoutCost;
    const march = fresh && s.perDay > 0 && !s.party.some(m => m.fatigued);
    const terrain = words(s.hex.terrain) + (s.hex.road ? " · Road" : "") + (s.hex.river ? " · River" : "");
    const clock = Math.floor(s.minutes / 60) + " h " + (s.minutes % 60) + " min elapsed";
    const eligible = journeyEvents.filter(e => (!e.terrains.length || e.terrains.includes(s.hex.terrain))
        && e.levels[0] <= level && level <= e.levels[1]);
    const events = eligible.sort((a,b) => b.terrains.length - a.terrains.length).map(e => journeyEvent(e,level,statLabel));
    const day = row(badge(s.left === 0.5 ? "½ activity left" : s.left + (s.left === 1 ? " activity left" : " activities left")), badge(clock),
        s.marching ? badge("Forced march · Travel only") : "", s.mapped ? badge("Mapped · navigation DC −2") : "");
    const buttons = row(s.arrived ? btn("journeyEnter","Choose next hex",{},true)
        : available ? btn("journeyHex","Travel",{activity:"travel"},true) : "",
        available && !s.marching && !scouted ? btn("journeyHex","Reconnoiter",{activity:"reconnoiter"}) : "",
        march ? btn("journeyMarch","Force march") : "",
        fresh ? btn("journeyRest","Rest all day") : "", btn("journeyDay","End day"));
    const individual = available && !s.marching ? `<details><summary>Spend an activity separately</summary>
        <p>Each character chooses a task. Spend one hexploration activity for the whole group.</p>
        ${assignments(s,names,[],"hex")}</details>` : "";
    return root("journey", title("Day " + s.day + " · Hex " + (s.hexes + 1), terrain) + day + journeyFeedback(s.ignored) +
        `<div class="ss-panel">${grid(journeyProgress("Travel",s.progress,s.cost),journeyProgress("Reconnoiter",s.scouted,s.scoutCost))}
        ${s.left === 0.5 ? line("Half an activity is available. A full activity takes two ordinary travel days.") : ""}
        ${s.arrived ? line("Crossing complete. Choose the next hex before travelling farther.") : ""}
        ${buttons}${individual}</div>
        <div class="ss-panel"><h3>Exploration clock</h3>
        ${s.marching ? line("Only Travel is available today.") + row(...s.party.map(m => badge(nameOf(names,m.id) + " · Travel")))
            : line("Advance everyone’s clock once. This leaves the hex activity count unchanged.") + assignments(s,names,current,"interval")}</div>
        <h3>Event ideas · GM only</h3>${events.join("") || line("Set the party level from 1 to 20 to see events.")}`, "");
}
