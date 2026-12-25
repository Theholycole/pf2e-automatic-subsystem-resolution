import { STATS, area, check, fields, input, int, pick, row, shown, whole } from "./editors.js";
import { line, panel, stat, words } from "./parts.js";
import { resolveDC } from "../engine/dc.js";

const box = (error, ...body) => `<section class="pf2e-ss standard-form ss-form ss-ritual">${shown(error ? [error] : [])}${body.join("")}</section>`;
const text = v => String(v ?? "").trim();
const peopleList = people => people.map(p=>[p.id,p.name + (p.level == null ? "" : " · Level " + p.level)]);
const targetFields = (v,t={}) => fields(input("target","Target",v.target ?? t.name),whole("targetLevel","Target level, if known",v.targetLevel ?? t.level ?? "",-1));

export function ritualPickForm({rituals,people,values:v={},error}) {
    const names = new Map(people.map(p=>[p.id,p.name]));
    const options = rituals.map(r=>{
        const known = r.known?.map(id=>names.get(id)).filter(Boolean).join(", ");
        return [r.uuid,r.name + " · Rank " + r.rank + (known ? " · " + known : "")];
    });
    return box(error,options.length ? pick("uuid","Ritual · casters who know it",v.uuid,options) : line("No rituals found. Add a ritual spell first."),
        fields(pick("actor","Primary caster",v.actor,peopleList(people)),whole("rank","Rank, blank for base rank",v.rank ?? "",1)),
        targetFields(v),line("The next page uses the rank and target to estimate DCs and costs."));
}
export const readRitualPick = f => ({uuid:f.uuid,actor:f.actor,rank:int(f.rank),target:text(f.target),targetLevel:int(f.targetLevel)});

const formatSkills = stats => stats.map(k=>k.startsWith("lore:") ? k.slice(5)+" Lore" : words(k)).join(", ");
function skills(value) {
    return [...new Set(text(value).split(/[,;]|\s+or\s+/i).map(s=>s.trim()).filter(Boolean).map(s=>{
        const key = s.toLowerCase();
        if (STATS.includes(key)) return key;
        const lore = /^lore:\s*(.+)$|^(.+)\s+lore$/i.exec(s);
        if (lore) return "lore:" + (lore[1] ?? lore[2]).trim().toLowerCase();
        throw new RangeError("Check the skill “"+s+"”. For Lore, include the subject, like Sailing Lore.");
    }))];
}
const units = ["minutes","hours","days"];
const needs = ["trained","expert","master","legendary","mythic"];
const dcField = (key,dc,v) => whole(key,"DC",v[key] ?? resolveDC(dc),0);
const knownPeople = (people,s) => {
    const map = new Map(people.map(p=>[p.id,p]));
    for (const id of [s.primary.actor,...s.checks.map(c=>c.actor),...s.helpers]) if(id && !map.has(id)) map.set(id,{id,name:"Missing caster"});
    return [...map.values()];
};

export function ritualForm({draft,ritual,people,statLabel=stat,values:v={},error}) {
    const s=draft.setup, p=s.primary, roster=knownPeople(people,s), actors=peopleList(roster);
    const options = [...new Set([p.stat,...(ritual?.primary.options ?? []).map(o=>o.stat),...STATS].filter(Boolean))];
    return box(error,shown(draft.notes),fields(input("name","Ritual",v.name ?? s.name),whole("rank","Casting rank",v.rank ?? s.rank,s.baseRank)),
        targetFields(v,s.target),line(ritual?.targetText),
        panel("Primary check",line(ritual?.primary.text)+fields(
            pick("actor","Primary caster",v.actor ?? p.actor,actors),
            pick("stat","Skill",v.stat ?? p.stat,[["","Choose a skill"],...options.map(k=>[k,statLabel(k)])]),
            input("lore","Lore subject (overrides Skill)",v.lore ?? ""),
            pick("needs","Minimum proficiency",v.needs ?? p.needs ?? "",[["","None"],...needs.map(n=>[n,words(n)])]),
            dcField("dc",p.dc,v)) + line("If you change the skill, check the proficiency and the secondary choices below.")),
        panel("Secondary casters",whole("needed","Minimum casters besides the leader",v.needed ?? s.needed) +
            line(ritual?.secondaryText) + line("Separate choices with commas. The caster chooses one when rolling. Include the Lore subject, like Sailing Lore.") +
            s.checks.map((c,i)=>`<article class="ss-approach"><strong>Check ${i+1}</strong>` +
                input("skills"+i,"Skills",v["skills"+i] ?? formatSkills(c.stats)) +
                fields(pick("caster"+i,"Caster",v["caster"+i] ?? c.actor ?? "",[["","Assign later"],...actors]),dcField("dc"+i,c.dc,v)) +
                check("remove"+i,"Remove check",v["remove"+i])+"</article>").join("") +
            area("extra","More checks, one per line at the standard DC",v.extra ?? "") +
            "<h4>Help without a check</h4>" + row(...roster.map(a=>check("help."+a.id,a.name,v["help."+a.id] ?? s.helpers.includes(a.id))))),
        panel("Time and components",fields(whole("amount","Casting time",v.amount ?? s.time.amount,1),
            pick("unit","Unit",v.unit ?? s.time.unit,units.map(k=>[k,words(k)])),
            input("cost","Components",v.cost ?? s.cost.text),
            input("gp","Value in gp",v.gp ?? (s.cost.cp == null ? "" : s.cost.cp/100),"number",' min="0" step="0.01"')) +
            line("A casting day is 8 hours. Check the cost if you changed the rank, caster or target.")),
        panel("Sharing",row(check("secret","Keep the primary result secret",v.secret ?? s.secret),check("dcs","Show DCs",v.dcs ?? s.show.dcs),
            check("showTarget","Show target",v.showTarget ?? s.show.target)) +
            area("read","For players",v.read ?? s.read) + area("gm","GM notes",v.gm ?? s.gm)));
}

function readDC(value,old,rank,previous) {
    const n=int(value);
    if (!Number.isInteger(n) || n<0) throw new RangeError("Enter a whole DC for every check.");
    if (n!==resolveDC(old)) return {type:"fixed",value:n};
    return rank!==previous && old.type==="level" ? {...old,level:rank*2} : old;
}
export function readRitual(f,draft) {
    const s=draft.setup, rank=int(f.rank), lore=text(f.lore);
    const primary = {actor:f.actor,stat:lore ? "lore:"+lore.toLowerCase() : f.stat,needs:f.needs || null,dc:readDC(f.dc,s.primary.dc,rank,s.rank)};
    const checks=s.checks.flatMap((c,i)=>{
        if (f["remove"+i]) return [];
        const raw=text(f["skills"+i]);
        return [{...c,actor:f["caster"+i] || null,stats:raw===formatSkills(c.stats) ? c.stats : skills(raw),dc:readDC(f["dc"+i],c.dc,rank,s.rank)}];
    });
    let serial=0;
    for (const raw of text(f.extra).split(/\r?\n/).filter(x=>x.trim())) {
        do { serial++; } while (s.checks.some(c=>c.id==="c"+serial));
        checks.push({id:"c"+serial,actor:null,stats:skills(raw),dc:{type:"level",level:rank*2,adjust:"standard"}});
    }
    const helpers=Object.keys(f).filter(k=>k.startsWith("help.") && f[k]).map(k=>k.slice(5));
    return {...s,name:text(f.name),rank,primary,checks,helpers,needed:int(f.needed),
        target:{name:text(f.target),level:int(f.targetLevel)},time:{amount:int(f.amount),unit:f.unit},
        cost:{text:text(f.cost),cp:int(f.gp)==null ? null : Math.round(Number(f.gp)*100)},
        secret:!!f.secret,show:{target:!!f.showTarget,dcs:!!f.dcs},read:text(f.read),gm:text(f.gm)};
}
