import test from "node:test";
import assert from "node:assert/strict";
import { journeyPlayer, downtimePlayer, duelPlayer, campaignPlayer } from "../src/ui/index.js";
import { replay as downtime } from "../src/downtime/replay.js";
import { publicView as personal } from "../src/downtime/view.js";
import { replay as campaign, publicView } from "../src/campaign/replay.js";
import * as D from "../src/duel/rules.js";

const names = {a:"Yara", b:"Finn"};
const party = Object.keys(names).map(id=>({id,level:5,con:1}));
const journey = {title:"Crossing",day:3,minutes:75,left:0.5,terrain:"forest",road:true,river:true,
    arrived:false,mapped:true,marching:false,assignments:[{actor:"a",activityId:"follow-the-expert"}],
    shared:[{title:"At the mill",read:"A bell rings."}]};
const fresh = kind => D.newDuel({kind,duelists:["a","b"]});
const roll = (d,id,stat,total) => D.rollInitiative(d,id,{stat,total,trained:true});
const draw = (d,id) => duelPlayer({view:D.duelView(d,id),names,myActors:id?[id]:[]});

test("Journey shows the elapsed clock, route, assigned task and shared introduction only",()=>{
    const html = journeyPlayer({view:journey,names,myActors:["a"]});
    for (const part of ["1 h 15 min","½ activity left","Forest · Road · River","Follow the Expert","A bell rings."]) assert.ok(html.includes(part));
    assert.doesNotMatch(html,/<button|data-do|undefined|NaN|Hex crossed/);
    assert.match(journeyPlayer({view:{...journey,left:0,assignments:[],marching:true,arrived:true}}),/Forced march[\s\S]*Hex crossed/);
});

test("Downtime has one independent proposal per owned PC, even with no scheduled work",()=>{
    const view=personal(downtime({party,spanDays:4},[{id:"offer",type:"propose",actor:"b",read:"Hire a boat"}]),["a","b"]);
    const html=downtimePlayer({view,names,myActors:["a","b","a"]});
    assert.deepEqual([...html.matchAll(/data-do="downPropose" data-actor="(.)"/g)].map(m=>m[1]),["a","b"]);
    assert.equal(new Set([...html.matchAll(/name="text" data-keep="([^"]+)"/g)].map(m=>m[1])).size,2);
    assert.equal((html.match(/data-form/g)??[]).length,2);
    assert.doesNotMatch(downtimePlayer({view,names,myActors:["a"]}),/Finn|Hire a boat/);
    assert.doesNotMatch(downtimePlayer({view,names}),/<button|Hire a boat/);
});

test("A secret forgery has identical markup on success and failure",()=>{
    const project={id:"seal",actor:"a",kind:"forgery",days:1,title:"Permit",terms:{dc:{type:"fixed",value:20}},gm:"HIDDEN"};
    const html=degree=>downtimePlayer({names,myActors:["a"],view:personal(downtime({party,spanDays:2,projects:[project]},[
        {id:"a",type:"schedule",project:"seal",days:1},{id:"b",type:"advance",days:1},
        {id:"c",type:"result",project:"seal",read:"One permit",degree,gm:"HIDDEN"}
    ]),["a"])});
    assert.equal(html("success"),html("failure"));
    assert.match(html("failure"),/One permit/);
    assert.doesNotMatch(html("success"),/HIDDEN|DC|degree|success|failure/);
});

test("Earned money and living expenses use the suite coin display",()=>{
    const project={id:"job",actor:"a",kind:"earn-income",days:1,title:"Watch",terms:{taskLevel:1,rank:"trained",skill:"crafting"}};
    const view=personal(downtime({party,spanDays:2,projects:[project]},[
        {id:"a",type:"schedule",project:"job",days:1},{id:"b",type:"advance",days:1},
        {id:"c",type:"result",project:"job",degree:"success"},
        {id:"d",type:"bill",actor:"a",start:1,end:1,standard:"custom",priceCp:11}
    ]),["a"]);
    assert.match(downtimePlayer({view,names,myActors:["a"]}),/Earned 2 sp[\s\S]*Living costs 1 sp, 1 cp/);
});

test("Duel shows only the owner's allowed initiative until rolled, never a spectator control",()=>{
    const d=fresh("combat"), html=draw(d,"a");
    assert.match(html,/<select name="stat"/);
    assert.match(html,/data-do="duelRoll" data-actor="a"/);
    assert.doesNotMatch(html,/arcana|data-actor="b"/);
    assert.doesNotMatch(draw(d),/<button|<select/);
    const a=roll(d,"a","intimidation",17);
    assert.doesNotMatch(draw(a,"a"),/<button|<select/);
    assert.match(draw(a,"a"),/Bullying Press/);
    const b=roll(a,"b","perception",11);
    assert.equal(draw(b,"a"),draw(roll(a,"b","deception",11),"a"));
    assert.doesNotMatch(draw(b),/Intimidation|Perception|Bullying Press|stronger/);
    assert.match(draw(D.actSecond(b,"a")),/First · Finn/);
    assert.doesNotMatch(draw(D.end(d,{why:"yield",winner:"b"}),"a"),/<button|<select/);
});

test("Mixed duel keeps owner's focus during the new round, spell duel keeps its order",()=>{
    for(const kind of ["mixed","spell"]){
        const next=D.nextRound(roll(roll(fresh(kind),"a","arcana",15),"b","nature",12));
        const own=draw(next,"a");
        assert.match(own,/Arcane focus/);
        assert.equal(own.includes("duelRoll"),kind==="mixed");
        assert.doesNotMatch(draw(next),/focus|<button/);
    }
});

test("Campaign displays only shared standing, thread, updates and organization",()=>{
    const view=publicView(campaign({title:"Coast",groups:[{id:"a",name:"Guard",shown:true,points:14},{id:"b",name:"PRIVATE"}],
        organization:{name:"Watch",base:"Harbour",followers:14},
        threads:[{id:"t",title:"The bell",shown:true,gm:"PRIVATE",due:99}]},[
        {id:"n",type:"note",read:"Dawn",gm:"PRIVATE"},{id:"c",type:"close",thread:"t",read:"Found"}
    ]));
    const html=campaignPlayer({view});
    assert.match(html,/Harbour[\s\S]*Found[\s\S]*Liked[\s\S]*Dawn/);
    assert.doesNotMatch(html,/<button|data-do|PRIVATE|99|points/);
    assert.match(campaignPlayer({view:publicView(campaign({}))}),/No updates/);
});

test("All player screens escape player-supplied strings",()=>{
    const bad='"><img src=x onerror=oops>';
    for(const html of [
        journeyPlayer({view:{...journey,shared:[{title:bad,read:bad}]}}),
        downtimePlayer({view:personal(downtime({party,spanDays:1})),myActors:[bad]}),
        duelPlayer({view:D.duelView(fresh("mixed"),"a"),myActors:["a"],statLabel:()=>bad}),
        campaignPlayer({view:publicView(campaign({title:bad}))})
    ]){
        assert.match(html,/&lt;img/);
        assert.doesNotMatch(html,/<img|data-action=|undefined|NaN/);
    }
});
