import test from "node:test";
import assert from "node:assert/strict";
import { journey } from "../src/ui/index.js";
import { replay } from "../src/journey/replay.js";

function draw(events=[], speed=30, terrain="forest") {
    const state = replay({ party:[{id:"a",speed,con:1}], hex:{terrain,road:true} },
        events.map((e,i)=>({...e,id:String(i)})));
    return journey({state,names:{a:'"><b>Yara & Finn</b>'},level:5,assignments:[{actor:"a",activityId:"search"}]});
}
const travel={type:"hex",activity:"travel"};
test("GM screen shows day, road cost, current task, local prompts and resolved DCs",()=>{
    const html=draw();
    assert.match(html,/Day 1 · Hex 1/);
    assert.match(html,/Travel<\/strong> · 0 \/ 1/);
    assert.match(html,/Reconnoiter<\/strong> · 0 \/ 2/);
    assert.match(html,/value="search" selected/);
    assert.match(html,/Yara &amp; Finn/);
    assert.doesNotMatch(html,/<b>|undefined|NaN|Blue lanterns/);
    assert.match(html,/The night loom/);
    assert.match(html,/Nature · DC 18/);
    assert.match(html,/Critical Failure/);
    const keys=[...html.matchAll(/data-keep="([^"]+)"/g)].map(m=>m[1]);
    assert.equal(keys.length,new Set(keys).size);
    assert.doesNotMatch(html.split("Spend an activity separately")[1].split("</details>")[0],/Hustle|Map the Area/);
});
test("available actions respect arrival, elapsed time, slow parties and forced marches",()=>{
    assert.doesNotMatch(draw([travel]),/data-activity="travel"|journeyMarch|journeyRest/);
    assert.match(draw([travel]),/journeyEnter/);
    assert.doesNotMatch(draw([{type:"interval",minutes:10}]),/journeyMarch|journeyRest/);
    assert.doesNotMatch(draw([],10),/data-do="journeyHex"/);
    assert.match(draw([],10),/journeyMarch/);
    const forced=draw([{type:"march"}],10);
    assert.match(forced,/data-activity="travel"/);
    assert.doesNotMatch(forced,/journeyInterval|data-activity="reconnoiter"|journeyRest|data-activity="individual"/);
});

test("Subsist is offered for individual hex work, outside the minute clock", () => {
    const [hex, clock] = draw().split("<h3>Exploration clock</h3>");
    assert.match(hex, /value="subsist"/);
    assert.doesNotMatch(clock, /value="subsist"|value="fortify-camp"/);
    for (const id of ["track","cover-tracks","follow-the-expert","sustain-an-effect","sense-direction","refocus"]) {
        assert.ok(clock.includes('value="' + id + '"'));
    }
});

test("the GM sees the latest skipped action, with earlier reasons escaped and available", () => {
    assert.doesNotMatch(draw(), /skipped during replay/);
    const html = draw([travel, {type:"<bad>"}, travel]);
    assert.match(html, /role="status"/);
    assert.match(html, /Enter the next one first\.[\s\S]*Earlier skipped actions \(1\)[\s\S]*Unknown event &lt;bad&gt;/);
    assert.doesNotMatch(html, /<bad>|data-activity="travel"/);
    assert.match(html, /data-do="journeyEnter"/);
    assert.doesNotMatch(draw([travel,travel,{type:"void",target:"1"}]), /skipped during replay/);
});
