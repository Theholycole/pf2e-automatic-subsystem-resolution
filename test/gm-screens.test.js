import test from "node:test";
import assert from "node:assert/strict";
import { downtime, duel, leadership, reputation } from "../src/ui/index.js";
import { replay } from "../src/downtime/replay.js";
import * as D from "../src/duel/rules.js";
import { events } from "../src/content/leadership.js";

const untrusted = '"><img src=x onerror=oops>';
const names = {a:untrusted,b:"Yara"};
const party = [{id:"a",level:4,con:1,missingHp:8}];
const goal = {id:"seal",title:untrusted,actor:"a",kind:"forgery",days:2,gm:untrusted};
const draw = (...events) => downtime({names,state:replay({party,spanDays:7,projects:[goal]},
    events.map((e,i)=>({...e,id:String(i)})))});
const booked = {type:"schedule",project:"seal",days:2};
const elapsed = {type:"advance",days:2};
const result = {type:"result",project:"seal",read:untrusted,gm:untrusted,degree:"success"};
const paid = {type:"settle",item:"seal"};
const fresh = () => D.newDuel({kind:"mixed",duelists:["a","b"],ends:["turns","yield"],turns:1,terms:untrusted});
const rolled = n => D.rollInitiative(D.rollInitiative(fresh(),"a",{stat:"intimidation",trained:true,total:18}),
    "b",{stat:"perception",trained:true,total:n});
const show = state => duel({state,names});

test("GM templates escape typed text and keep unique draft keys",()=>{
    for(const html of [draw(booked,elapsed),draw(booked,elapsed,result),show(fresh()),show(rolled(16)),
        leadership({state:{name:untrusted,base:untrusted,followers:15},level:4,statLabel:()=>untrusted}),
        reputation({groups:[{id:untrusted,name:untrusted,points:14,gm:untrusted}]})]){
        assert.match(html,/&lt;img/);
        assert.doesNotMatch(html,/<img|undefined|NaN|data-action=/);
        const keys = [...html.matchAll(/data-keep="([^"]+)"/g)].map(m=>m[1]);
        assert.equal(keys.length,new Set(keys).size);
    }
});

test("Downtime pauses at results and never offers a confirmed payment twice",()=>{
    assert.match(draw(),/downAdvance/);
    const wait = draw(booked,elapsed);
    assert.match(wait,/downResult/);
    assert.match(wait,/Private result/);
    assert.doesNotMatch(wait,/downAdvance|downSettle/);
    assert.match(draw(booked,elapsed,result),/downSettle/);
    assert.doesNotMatch(draw(booked,elapsed,result,paid),/downSettle/);
    const review = draw(booked,elapsed,result,paid,{type:"void",target:"3"});
    assert.match(review,/Check previous settlement/);
    assert.doesNotMatch(review,/downSettle/);
});

test("Schedule defaults to a gap and respects a booking later in the week",()=>{
    const other = {type:"project",data:{...goal,id:"second"}};
    const html = draw(other,{...booked,start:2});
    assert.match(html,/name="days"[^>]*value="1"/);
    assert.match(draw(other,booked),/name="start"[^>]*value="3"/);
    assert.match(draw(other,booked,{...booked,project:"second"}),/commitment/);
});

test("Craft balance and manual cost confirmation follow the replay",()=>{
    const forge = {id:"shield",title:"Shield",actor:"a",kind:"craft",
        terms:{rank:"trained",priceCp:1000,suppliedCp:500,formula:true}};
    const events = [{type:"project",data:forge},{...booked,project:"shield",days:1},
        {type:"advance",days:1},{type:"result",project:"shield",degree:"success"}];
    assert.match(draw(...events.slice(0,3)),/Roll Crafting/);
    assert.match(draw(...events),/Pay balance · 5 gp/);
    const final = draw(...events,{type:"finish",project:"shield"});
    assert.match(final,/Cost 10 gp/);
    assert.doesNotMatch(final,/downFinish/);
});

test("Duel asks the judge only after a tie is settled and closes on a verdict",()=>{
    const tie = rolled(18);
    assert.match(show(tie),/duelTie/);
    assert.doesNotMatch(show(tie),/Draw|duelNext|duelSecond/);
    const settled = D.settleTie(tie,"b");
    assert.match(show(settled),/First · Yara/);
    assert.match(show(settled),/Draw/);
    assert.doesNotMatch(show(settled),/duelTie|duelSecond/);
    const over = show(D.end(settled,{why:"turns"}));
    assert.match(over,/Draw/);
    assert.doesNotMatch(over,/data-do/);
    assert.match(show(rolled(12)),/stronger effect/);
    assert.match(show(D.actSecond(rolled(12),"a")),/First · Yara/);
    assert.match(show({...rolled(12),turns:3}),/duelNext/);
});

test("Reputation shows the actual change, including ignored favors, caps and ruin",()=>{
    const html = reputation({groups:[{id:"g",name:"Guild",points:14},{id:"c",name:"Council",points:49}]});
    assert.match(html,/Minor · too small/);
    assert.match(html,/Moderate \+2 → 16/);
    assert.match(html,/Major \+1 → 50/);
    assert.match(html,/Ruinous -19 → -5/);
    assert.match(html,/data-group="g"/);
});

test("Leadership uses organization level for eligibility and party level for checks",()=>{
    const state = {id:"g",name:"Troupe",followers:14};
    const html = leadership({state,level:2});
    assert.match(html,/Organization level 6/);
    assert.match(html,/Choose a base from level 6/);
    assert.match(html,/Diplomacy · DC 14/);
    for (const e of events) assert.equal(html.includes('data-event="'+e.id+'"'),e.levels[0]<=6 && e.levels[1]>=6);
    assert.doesNotMatch(leadership({state:{...state,followers:0},level:5}),/leadLose|leadCheck/);
    assert.doesNotMatch(leadership({state:{...state,base:"Ship"},level:2}),/Choose a base from/);
});

test("money shows as coins, and Lore jobs by name", async () => {
    const { coins } = await import("../src/ui/parts.js");
    assert.deepEqual([0,7,80,1234,-105].map(coins),["0 cp","7 cp","8 sp","12 gp, 3 sp, 4 cp","−1 gp, 5 cp"]);
    const state = (await import("../src/downtime/replay.js")).replay({spanDays:7,party:[{id:"a",level:3,con:1}],projects:[{id:"tally",actor:"a",kind:"earn-income",title:"Tally",days:7,terms:{taskLevel:1,skill:"lore:accounting",rank:"trained"}}]});
    assert.match((await import("../src/ui/index.js")).downtime({state,names:{a:"Yara"}}),/Accounting Lore/);
});
