import test from "node:test";
import assert from "node:assert/strict";
import { campaign } from "../src/ui/index.js";
import { replay } from "../src/campaign/replay.js";

const draw = (setup={},events=[]) => campaign({state:replay(setup,events),level:2});

test("Campaign starts with an empty roster and private note composer",()=>{
    const html = draw();
    assert.match(html,/Day 1</);
    for (const action of ["campaignFound","campaignThread","campaignDays","campaignHistory","reputationAdd","campaignNote"]) {
        assert.ok(html.includes('data-do="'+action+'"'));
    }
    assert.doesNotMatch(html,/leadRecruit|undefined|NaN/);
    const form = html.match(/<div data-form><label>Private note[\s\S]*?<\/div>/)[0];
    assert.match(form,/name="gm"/);
    assert.doesNotMatch(form,/name="read"|campaignShareNote/);
    assert.match(html,/campaignShareNote/);
});

test("Campaign prioritizes overdue threads and keeps closed outcomes visible to the GM",()=>{
    const state = replay({day:5,threads:[
        {id:"later",title:"Later",due:9}, {id:"due",title:"Today",due:5,shown:true},
        {id:"lost",title:"Late",due:2}, {id:"past",title:"Resolved",due:1},
        {id:"open",title:"No deadline"}]},[
        {id:"a",type:"close",thread:"past",read:"Found it."},
        {id:"b",type:"close",thread:"past"}]);
    const before = structuredClone(state);
    const html = campaign({state,level:3});
    assert.deepEqual(state,before);
    assert.match(html,/2 due or overdue/);
    assert.match(html,/Overdue · day 2[\s\S]*Due today[\s\S]*Due day 9[\s\S]*No deadline[\s\S]*Found it/);
    assert.match(html,/already closed/);
    assert.doesNotMatch(html,/data-thread="past"/);
    assert.match(html,/campaignShow" data-target="lost"/);
    assert.match(html,/campaignHide" data-target="due"/);
    assert.doesNotMatch(html,/data-on=/);
});

test("Group and organization panels follow replay, including a missing base and two different levels",()=>{
    const html = draw({groups:[{id:"g",name:"Guild",points:4}],organization:{name:"Crew",followers:13}},[
        {id:"a",type:"recruit",delta:1},{id:"b",type:"favor",group:"g",kind:"favor",size:"minor"}]);
    assert.match(html,/Liked · \+5/);
    assert.match(html,/campaignPoints" data-group="g"/);
    assert.match(html,/Organization · Crew[\s\S]*Level 6/);
    assert.match(html,/Choose a base from level 6/);
    assert.match(html,/Diplomacy · DC 14/);
    assert.equal(html.match(/class="pf2e-ss /g).length,1);
});

test("Campaign escapes user content and keeps a separate earlier notes section",()=>{
    const bad = '"><img src=x onerror=oops>';
    const html = draw({title:bad,groups:[{id:bad,name:bad,gm:bad}],threads:[{id:"t",title:bad,gm:bad}]},
        Array.from({length:4},(_,i)=>({id:String(i),type:"note",gm:bad,read:"Entry "+i})));
    assert.match(html,/&lt;img/);
    assert.doesNotMatch(html,/<img/);
    assert.match(html,/Entry 3[\s\S]*Earlier notes · 1[\s\S]*Entry 0/);
    const keys = [...html.matchAll(/data-keep="([^"]+)"/g)].map(m=>m[1]);
    assert.equal(keys.length,new Set(keys).size);
});
