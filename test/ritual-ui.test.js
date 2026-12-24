import test from "node:test";
import assert from "node:assert/strict";
import { ritual, ritualPlayer } from "../src/ui/index.js";
import { ritualForm, readRitual, ritualPickForm, readRitualPick, describe } from "../src/ui/forms.js";
import { draftSetup, readRitual as readSpell } from "../src/ritual/read.js";
import { replay } from "../src/ritual/replay.js";
import { publicView } from "../src/ritual/view.js";
const un = (t) => t.replace(/&(amp|lt|gt|quot|#39);/g, (_, c) => ({ amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'" })[c]);
// What a browser would read back from a form nobody touched.
function fieldsOf(html) {
    const f = {};
    for (const [, tag] of html.matchAll(/<input ([^>]*)>/g)) { const name = un(tag.match(/name="([^"]*)"/)[1]); f[name] = tag.includes('type="checkbox"') ? / checked/.test(tag) : un(tag.match(/value="([^"]*)"/)[1]); }
    for (const [, name, text] of html.matchAll(/<textarea name="([^"]*)"[^>]*>([^<]*)</g)) f[un(name)] = un(text);
    for (const [, name, body] of html.matchAll(/<select name="([^"]*)">(.*?)<\/select>/g)) f[un(name)] = un((body.match(/value="([^"]*)" selected/) ?? body.match(/value="([^"]*)"/))[1]);
    return f;
}

const names = {a:"Al", b:"Bea <b>", c:"Cal", d:"Dwight"};
const people = Object.entries(names).map(([id,name])=>({id,name,level:7}));
const spell = readSpell({uuid:"U", name:"<Rite>", system:{
    level:{value:2}, time:{value:"1 day"}, target:{value:"1 creature"}, cost:{value:"oils worth 10 gp"},
    description:{value:""}, ritual:{primary:{check:"Arcana (expert) or Religion (master)"},secondary:{casters:2,checks:"Crafting or Medicine, Society"}}
}});
const draft = draftSetup(spell,{actor:"a",casterLevel:7});
const fields = fieldsOf(ritualForm({draft, ritual:spell, people}));
const setup = readRitual({...fields,caster0:"b",caster1:"c",target:"Private target",showTarget:false,gm:"Private <note>"},draft);
const events = [
    {id:"1",type:"time",amount:1}, {id:"2",type:"cost"},
    {id:"3",type:"check",check:"c1",actor:"b",stat:"medicine",degree:"criticalFailure"},
    {id:"4",type:"check",check:"c2",actor:"c",stat:"society",degree:"criticalFailure"},
    {id:"5",type:"primary",degree:"criticalSuccess"}
];
const player = (state,...myActors) => ritualPlayer({view:publicView(state),names,myActors});

test("ritual picker identifies known casters, escapes labels and leaves the rank optional",()=>{
    const html = ritualPickForm({rituals:[{...spell, known:["b"]}],people});
    assert.match(html,/&lt;Rite&gt;.*Bea &lt;b&gt;/);
    assert.deepEqual(readRitualPick(fieldsOf(html)),{uuid:"U",actor:"a",rank:null,target:"",targetLevel:null});
    assert.equal(readRitualPick({...fieldsOf(html),targetLevel:"0"}).targetLevel,0);
});

test("ritual editor round-trips the draft, corrections, Lore, and checked helpers",()=>{
    assert.deepEqual(readRitual(fields,draft),draft.setup);
    const values = {...fields, rank:"3", needs:"master", stat:"religion", dc:"31", gp:"12.03",
        skills0:"Performance, Sailing Lore", remove1:true, extra:"Crafting or Medicine", "help.d":true, gm:"<mark>", secret:true};
    const html = ritualForm({draft,ritual:spell,people,values,error:"<error>"});
    assert.doesNotMatch(html,/<mark>|<error>|<b>/);
    const edited = readRitual(fieldsOf(html),draft);
    assert.deepEqual(edited.primary,{actor:"a",stat:"religion",needs:"master",dc:{type:"fixed",value:31}});
    assert.deepEqual(edited.checks.map(c=>[c.id,c.stats,c.dc.level]),[["c1",["performance","lore:sailing"],6],["c3",["crafting","medicine"],6]]);
    assert.equal(edited.cost.cp,1203);
    assert.deepEqual(edited.helpers,["d"]);
    assert.ok(edited.secret);
    const again = {setup:edited,notes:[]};
    assert.deepEqual(readRitual(fieldsOf(ritualForm({draft:again, ritual:null, people})),again),edited);
    assert.throws(()=>readRitual({...fields,skills0:"Lore"},draft),/subject/);
});

test("GM sees outstanding steps, caster assignments, modifier and the final PF2e outcome",()=>{
    const draw = state=>ritual({state,names,people,saveDC:23,onSheet:true,outcome:{html:"<em>Final text</em>"}});
    const first = draw(replay(draft.setup));
    for (const text of ["ritualTime","ritualAssign","ritualWaive","ritualCost","ritualCard","2 secondary checks to go","1 day of casting left","Effect save DC 23"]) assert.ok(first.includes(text),text);
    assert.doesNotMatch(first,/ritualRoll|Final text/);
    const ready = draw(replay(setup,events.slice(0,4)));
    assert.match(ready,/Circumstance modifier -4/);
    assert.match(ready,/2 steps lower/);
    assert.match(ready,/data-do="ritualRoll" data-stat="arcana"/);
    assert.match(ready,/ritualResult/);
    const done = draw(replay(setup,events));
    assert.match(done,/Final result · Failure/);
    assert.match(done,/Rolled critical success/);
    assert.match(done,/2 secondary critical failures lowered the result by 2 steps/);
    assert.match(done,/<em>Final text<\/em>/);
    assert.doesNotMatch(done,/ritualRoll|ritualEnd|<note>/);
});

test("only an open owned check offers a roll, with a choice or a single statistic",()=>{
    const state = replay(setup);
    const html = player(state,"b");
    assert.match(html,/name="stat".*Crafting.*Medicine/s);
    assert.match(html,/data-do="ritualRoll" data-check="c1"/);
    assert.doesNotMatch(html,/Private|DC |<b>|ritualResult|data-check="c2"/);
    assert.doesNotMatch(player(state,"a"),/ritualRoll/);
    assert.match(player(state,"c"),/data-check="c2" data-stat="society"/);
    assert.doesNotMatch(player(replay(setup,events.slice(0,3)),"b"),/ritualRoll/);
    assert.match(player(replay(setup,events.slice(0,4)),"a"),/ritualRoll/);
    assert.match(player(replay({...setup,show:{dcs:true}}),"b"),/DC [0-9]/);
});

test("finished secret rituals withhold results, stopped ones have no controls",()=>{
    const done = player(replay({...setup,secret:true},events),"a");
    assert.match(done,/Ritual finished/);
    assert.doesNotMatch(done,/success|failure|rolled|DC |data-do/i);
    assert.match(player(replay(setup,events),"a"),/Final result · Failure/);
    const stopped = player(replay(setup,[{id:"1",type:"end",read:"<stop>"}]),"b");
    assert.match(stopped,/Ritual stopped/);
    assert.match(stopped,/&lt;stop&gt;/);
    assert.doesNotMatch(stopped,/data-do/);
});

test("ritual history identifies corrections and distinguishes a duel ending",()=>{
    assert.match(describe(events[2],names).what,/Secondary check · c1 · Bea <b> · Medicine · Critical failure/);
    assert.equal(describe({type:"end"}).what,"Ritual stopped");
    assert.equal(describe({type:"end",why:"yield"}).what,"Duel ended");
    assert.equal(describe({type:"tell",read:"Done"}).note,"Done");
});

test("the shell owns Edit and History, and Assign offers available people outside the ritual",()=>{
    const state = replay(setup,[{id:"unassign",type:"assign",check:"c1",actor:null}]);
    const html = ritual({state,names,people});
    assert.doesNotMatch(html,/data-do="(?:ritualEdit|ritualHistory|history)"/);
    const roster = html.match(/<select[^>]*name="actor"[^>]*>(.*?)<\/select>/s)[1];
    assert.match(roster,/value="d"[^>]*>Dwight/);
    assert.match(roster,/value="b"[^>]*>Bea &lt;b&gt;/);
    assert.doesNotMatch(roster,/value="[ac]"/);
    assert.match(html,/data-do="ritualAssign" data-check="c1"/);
});
