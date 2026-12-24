import { resolveDC } from "../engine/dc.js";
import { DEGREES } from "../engine/degree.js";
import { count } from "../ritual/replay.js";
import { badge, btn, coins, esc, form, line, nameOf, number, panel, replayFeedback, root, row, select, stat, title, words } from "./parts.js";

const signed = n => n > 0 ? "+" + n : String(n);
const dcLabel = dc => dc == null ? "" : badge("DC " + (typeof dc === "number" ? dc : resolveDC(dc)));
const finished = s => ["done","ended"].includes(s.status);
const messages = s => s.told.length ? panel("Shared notes",s.told.map(line).join("")) : "";
const label = s => title("Ritual · Rank " + s.rank, s.name);

function progress(s, gm) {
    const {amount,unit} = s.time, left = amount - s.elapsed;
    const cost = s.cost ?? {}, ready = gm ? s.costReady : cost.ready;
    return panel(finished(s) ? "Casting record" : left ? count(left,unit) + " left" : "Casting time complete",
        `<progress value="${esc(s.elapsed)}" max="${esc(amount)}" aria-label="Casting time"></progress>` +
        row(esc(count(s.elapsed,unit) + " of " + count(amount,unit)), unit === "days" ? badge("8 hours per day") : "") +
        (gm && !finished(s) && left ? form(row(number("amount",words(unit),1,1,left,"casting"),btn("ritualTime","Advance time",{unit}))) : "") +
        (cost.text || cost.cp ? row(esc(cost.text),cost.cp ? badge(coins(cost.cp)) : "",badge(s.status === "done" ? "Components used" : ready ? "Components ready" : "Components needed"),
            gm && !ready && !finished(s) ? btn("ritualCost","Mark ready") : "") : ""));
}

function controls(c, gm, statLabel) {
    const data = c.id ? {check:c.id} : {}, scope = ["ritual",c.id,c.actor,c.stats];
    const choice = c.stats.length > 1;
    if (!choice) data.stat = c.stats[0];
    return form(row(choice ? select("stat","Skill",c.stats[0],c.stats.map(k=>[k,statLabel(k)]),scope) : "",
        btn("ritualRoll",choice ? "Roll check" : "Roll " + statLabel(c.stats[0]),data,true)) +
        (gm ? `<details><summary>Enter a result by hand</summary>${row(
            select("degree","Rolled degree","success",DEGREES.map(k=>[k,words(k)]),scope),
            btn("ritualResult","Record",{...data,actor:c.actor}))}</details>` : ""));
}

function secondary(s, names, statLabel, people, mine) {
    const gm = !!people;
    const taken = new Set([s.primary.actor,...s.checks.map(c=>c.actor)]);
    const rows = s.checks.map((c,i)=>{
        const result = gm ? c.result : c.done ? c : null;
        const open = !finished(s) && !result && !c.waived;
        const skills = result?.stat ? statLabel(result.stat) : c.stats.map(statLabel).join(" or ");
        const status = c.waived ? "Waived" : result ? result.degree ? words(result.degree) : "Rolled" : open ? "Open" : "Unrolled";
        const assign = () => form(row(select("actor","Caster",c.actor ?? "",[["","Unassigned"],...people.filter(p=>p.id===c.actor || !taken.has(p.id)).map(p=>[p.id,p.name])],["assign",c.id,c.actor]),
            btn("ritualAssign","Assign",{check:c.id}),btn("ritualWaive","Waive",{check:c.id})));
        return `<article class="ss-approach">${row(badge(i+1),`<strong>${esc(c.actor ? nameOf(names,c.actor) : "Unassigned")}</strong>`,badge(status))}
            ${row(esc(skills),dcLabel(c.dc))}
            ${open && c.actor && (gm || mine.includes(c.actor)) ? controls(c,gm,statLabel) : ""}
            ${gm && open ? c.actor ? `<details><summary>Change caster or waive</summary>${assign()}</details>` : assign() : ""}</article>`;
    });
    const total = s.helpers.length + s.checks.filter(c=>c.actor).length;
    const heading = gm ? `Secondary casters · ${total} assigned · ${s.needed} needed` : "Secondary casters";
    return rows.length || s.helpers.length || s.needed ? panel(heading,
        (gm && total<s.needed ? line("Below the minimum. The GM can allow fewer casters.") : "") +
        rows.join("") + (s.helpers.length ? line("Helping without a check — " + s.helpers.map(a=>nameOf(names,a)).join(", ")) : "")) : "";
}

// send: where the result stands with the Spell module, or null when that module can't take it. who: the GM applying it, or the one who can.
const SENDING = {
    ready: (s) => line(s.mode === "note" ? "The Spell module can keep the ritual's rules as a note. Target any creatures it affects first." : "The Spell module can apply this result. Target any creatures it affects first.") + row(btn("ritualSend",s.mode === "note" ? "Add note" : "Apply result",{},true)),
    other: (s) => line(`${s.who} can ${s.mode === "note" ? "add the ritual's note" : "apply this result"} with the Spell module.`),
    busy: (s) => line(s.who ? `${s.who} is applying this result with the Spell module.` : "The Spell module is applying this result."),
    check: (s) => line("The Spell module didn't confirm this result. Check the characters, then choose.") + row(btn("ritualSent","It was applied",{key:s.key},true),btn("ritualUnsent","Clear and try again",{event:s.id})),
    sent: (s) => line(s.hand ? "You marked this result as applied." : s.mode === "note" ? "The Spell module has added the ritual's note." : "The Spell module has applied this result.")
};
const sending = send => send ? SENDING[send.step](send) : "";
function outcomeText(s,html,send) {
    if (s.ended) return panel("Ritual stopped","");
    if (!s.result) return "";
    const {rolled,final} = s.result;
    const n = s.checks.filter(c=>(c.result?.degree ?? c.degree)==="criticalFailure").length;
    const drop = DEGREES.indexOf(rolled) - DEGREES.indexOf(final);
    const reason = drop ? " lowered the result by " + count(drop,"steps") + "." : ". The roll was already a critical failure.";
    return panel("Final result · " + words(final),line("Rolled " + words(rolled).toLowerCase() + ".") +
        (n ? line(count(n,"secondary critical failures") + reason) : "") +
        (html ?? "") + sending(send),true);
}

function leader(s,names,statLabel,gm,canRoll) {
    const p = s.primary, m = s.modifier;
    return panel("Primary check · " + nameOf(names,p.actor),
        row(esc(statLabel(p.stat)),p.needs ? badge(words(p.needs)) : "",dcLabel(p.dc),s.secret ? badge("Secret result") : "") +
        (gm ? row(badge("Circumstance modifier " + signed(m.bonus+m.penalty)),m.bonus && m.penalty ? "+2 and −4" : "",
            m.steps ? badge(count(-m.steps,"steps") + " lower after rolling") : "") +
            (s.waits.length ? "<ul>" + s.waits.map(t=>`<li>${esc(t)}</li>`).join("") + "</ul>" : "") : "") +
        (canRoll ? controls({...p,stats:[p.stat]},gm,statLabel) : !gm && !finished(s) ? line(p.ready ? "Ready to roll." : "The primary check is still pending.") : ""),canRoll);
}

export function ritual({state:s,names={},people=[],statLabel=stat,outcome,saveDC,onSheet,send = null}) {
    return root("ritual",label(s) + row(btn("ritualTell","Tell players"),
        onSheet ? btn("ritualCard","Post spell card") : "",finished(s) ? "" : btn("ritualEnd","Stop ritual")) +
        replayFeedback(s.ignored) + line(s.read) + row(esc(s.target.name),s.target.level!=null ? badge("Level "+s.target.level) : "",
            saveDC!=null ? badge("Effect save DC "+saveDC) : "") +
        outcomeText(s,outcome?.html,send) + progress(s,true) + leader(s,names,statLabel,true,s.ready) +
        secondary(s,names,statLabel,people,[]) + messages(s) + (s.gm ? panel("GM notes",line(s.gm)) : ""),"");
}

export function ritualPlayer({view:v,names={},myActors=[],statLabel=stat}) {
    if (v.secret && v.status==="done") return root("ritual",label(v)+panel("Ritual finished","")+messages(v),"");
    return root("ritual",label(v) + line(v.target) + line(v.read) + outcomeText(v) + progress(v,false) +
        leader(v,names,statLabel,false,v.primary.ready && myActors.includes(v.primary.actor)) +
        secondary(v,names,statLabel,null,myActors) + messages(v),"");
}
