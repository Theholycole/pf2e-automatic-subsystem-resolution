import test from "node:test";
import assert from "node:assert/strict";
import { replay } from "../src/downtime/replay.js";
import { publicView } from "../src/downtime/view.js";
import { dailyIncome, livingCost } from "../src/downtime/rules.js";
import { offers } from "../src/content/downtime.js";

const party = [{id:"a",level:2,con:1,missingHp:9},{id:"b",level:5,con:0,missingHp:7}];
const job = { id:"job", title:"Mill", actor:"a", kind:"earn-income", days:7, terms:{taskLevel:1,skill:"crafting",rank:"trained"} };
const craft = { id:"forge", title:"Shield", actor:"a", kind:"craft", terms:{itemLevel:2,rank:"trained",priceCp:1000,suppliedCp:500,formula:true} };
const rest = { id:"bed", title:"Rest", actor:"b", kind:"rest" };
const schedule = (project,days,start) => ({type:"schedule",project,days,start});
const advance = days => ({type:"advance",days});
const result = (project,degree="success") => ({type:"result",project,degree});
const run = (projects,...events) => replay({party,projects,spanDays:30},events.map((e,i) => ({id:"e"+i,...e})));

test("1. Four days elapse once, one job roll pays four days while training continues",()=>{
    const projects = [{...job,days:4},{id:"study",actor:"b",title:"Lesson",kind:"retrain",days:7}];
    const events = [schedule("job",4),schedule("study",4),advance(4)];
    const waiting = run(projects,...events);
    assert.equal(waiting.day,2);
    assert.equal(waiting.projects[0].status,"waiting");
    const s = run(projects,...events,result("job"),advance(3));
    assert.deepEqual(s.ignored,[]);
    assert.equal(s.day,5);
    assert.equal(s.projects[0].amountCp,80);
    assert.equal(s.projects[1].length-s.projects[1].worked,3);
});

test("2. Craft setup, resume, buyout and salvage use the crafter’s level",()=>{
    const events = [schedule("forge",5),advance(5),result("forge"),advance(2),{type:"pause",project:"forge"}];
    const p = run([craft],...events).projects[0];
    assert.equal(p.balanceCp,440);
    assert.equal(p.amountCp,-500);
    const done = run([craft],...events,advance(2),schedule("forge",1),advance(1),{type:"finish",project:"forge"});
    assert.equal(done.projects[0].amountCp,-910);
    assert.deepEqual(done.ignored,[]);
    for (const [degree,loss] of [["criticalFailure",50],["failure",0]]) {
        const failed = run([craft],...events.slice(0,2),result("forge",degree)).projects[0];
        assert.equal(failed.amountCp,loss ? -loss : 0);
        assert.equal(failed.salvageCp,500-loss);
        assert.equal(failed.status,"complete");
    }
});

test("3. Only a full rest heals, with minimum Constitution multiplier and missing HP cap",()=>{
    const s = run([rest,{...rest,id:"second"}],schedule("bed",1),schedule("second",1,2),advance(1),advance(1));
    assert.deepEqual(s.projects.map(p=>p.hp),[7,0]);
    const interrupted = run([rest],schedule("bed",1),{type:"pause",project:"bed"},advance(1));
    assert.equal(interrupted.projects[0].hp,0);
});

test("4. Dismissal frees six days and pays nothing",()=>{
    const s = run([job,craft],schedule("job",7),advance(7),result("job","criticalFailure"),schedule("forge",6));
    assert.equal(s.day,2);
    assert.equal(s.projects[0].amountCp,0);
    assert.deepEqual(s.projects[0].blocks,[{start:1,end:1}]);
    assert.deepEqual(s.ignored,[]);
});

test("5. A permit looks identical on either result, even with another owner present",()=>{
    const forgery = {...offers.find(o=>o.kind==="forgery"),actor:"a",id:"seal",gm:"HIDDEN"};
    const state = degree => run([forgery,rest],schedule("seal",1),advance(1),
        {...result("seal",degree),gm:"GM result "+degree,read:"A stamped permit."});
    const s = state("success"), view = publicView(s,["a"]);
    assert.deepEqual(view,publicView(state("failure"),["a"]));
    assert.doesNotMatch(JSON.stringify(view),/HIDDEN|degree|success|failure|GM result|dc|bed|secret/);
    assert.equal(view.projects[0].result,"A stamped permit.");
    assert.equal(publicView(s).projects.length,0);
    assert.equal(publicView(s,["b"]).projects[0].id,"bed");
    view.projects[0].blocks[0].end=90;
    assert.equal(s.projects[0].blocks[0].end,1);
});

test("6. Settlement stays single and a void after payment calls for review",()=>{
    const settle = {type:"settle",item:"job",by:"gm"};
    const events = [schedule("job",1),advance(1),result("job"),{type:"finish",project:"job"},settle,settle];
    const s = run([job],...events);
    assert.equal(s.settlements.length,1);
    assert.equal(s.ignored.length,1);
    assert.equal(s.settlements[0].review,false);
    const corrected = run([job],...events,{type:"void",target:"e2"},settle);
    assert.equal(corrected.settlements.length,1);
    assert.equal(corrected.settlements[0].review,true);
    assert.equal(corrected.settlements[0].amountCp,20);
    assert.equal(corrected.projects[0].amountCp,0);
});

test("7. An approved idea supplies a custom DC and length without editing the catalog",()=>{
    const before = structuredClone(offers);
    const idea = {type:"propose",actor:"a",read:"Map the caves"};
    const data = {id:"map",kind:"personal-goal",actor:"a",title:"Survey",days:3,terms:{skill:"nature",dc:{type:"fixed",value:19}}};
    const accept = {type:"project",proposal:"e0",data};
    const s = run([],idea,accept,schedule("map",3),advance(3),{type:"result",project:"map",read:"Map ready."},accept);
    assert.equal(s.projects[0].worked,3);
    assert.equal(s.projects[0].terms.dc.value,19);
    assert.equal(s.ignored.length,1);
    assert.deepEqual(offers,before);
    assert.equal(publicView(s,["a"]).projects[0].result,"Map ready.");
});

test("Income and living costs use each printed period and the last critical row",()=>{
    assert.equal(dailyIncome(0,"trained","failure"),1);
    assert.equal(dailyIncome(20,"legendary","criticalSuccess"),30000);
    assert.equal(dailyIncome(20,"master","criticalSuccess"),17500);
    assert.equal(dailyIncome(20,"expert","failure"),800);
    assert.deepEqual(["week","month","year"].map(p=>livingCost("fine",p)),[3000,13000,160000]);
    const bill = {type:"bill",actor:"a",standard:"comfortable",period:"week",start:1,end:7,creditCp:30};
    const settle = {type:"settle",item:"e2"};
    const s = run([],bill,advance(7),bill,bill,{...bill,actor:"b",creditCp:101},
        {...bill,actor:"b",standard:"custom",priceCp:60},settle,settle);
    assert.deepEqual(s.ignored.map(x=>x.id),["e0","e3","e4","e7"]);
    assert.deepEqual(s.bills.map(b=>b.amountCp),[-70,-30]);
    assert.equal(s.settlements[0].amountCp,-70);
    assert.equal(publicView(s,"a").bills.length,1);
});

test("An invalid project, booking or check leaves earlier work alone",()=>{
    const invalid = terms => ({type:"project",data:{...craft,id:"bad",terms:{...craft.terms,...terms}}});
    const s = run([job,craft],invalid({suppliedCp:499}),invalid({dc:{type:"level",level:1.5}}),
        invalid({itemLevel:3}),schedule("job",1.5),schedule("job",2),schedule("forge",2,2),
        advance(2),result("job","maybe"),advance(1));
    assert.deepEqual(s.ignored.map(x=>x.id),["e0","e1","e2","e3","e5","e7","e8"]);
    assert.equal(s.day,2);
    assert.equal(s.projects.length,2);
    assert.equal(s.projects[0].targetDC,15);
    assert.equal(s.projects[0].status,"waiting");
    assert.equal(s.projects[1].blocks.length,0);
    assert.deepEqual(JSON.parse(JSON.stringify(s)),s);
});

test("Setup without a formula takes two working days and the last discount stops at zero",()=>{
    const data = {...craft,terms:{...craft.terms,formula:false,priceCp:550}};
    const s = run([data],schedule("forge",1),schedule("forge",6,5),advance(10),
        result("forge","criticalSuccess"),advance(5));
    assert.deepEqual(s.ignored,[]);
    assert.equal(s.day,7);
    assert.equal(s.projects[0].worked,3);
    assert.equal(s.projects[0].balanceCp,0);
    assert.equal(s.projects[0].amountCp,-500);
    assert.equal(s.projects[0].status,"complete");
});

test("A resumed contract keeps the failure rate, and voiding a confirmation cannot pay again",()=>{
    const s = run([job],schedule("job",7),advance(7),result("job","failure"),{type:"pause",project:"job"},
        advance(2),schedule("job",6),advance(6),{type:"settle",item:"job"},
        {type:"void",target:"e7"},{type:"settle",item:"job"});
    assert.equal(s.day,10);
    assert.equal(s.projects[0].amountCp,14);
    assert.equal(s.settlements.length,1);
    assert.equal(s.settlements[0].review,true);
    assert.deepEqual(s.ignored.map(i=>i.id),["e9"]);
});

test("Missing HP, partial weeks and secret checks need explicit GM decisions",()=>{
    const s = replay({spanDays:7,party:[{id:"b",level:3,con:1}],projects:[rest]},[
        {id:"r",...schedule("bed",1)}, {id:"day",...advance(1)},
        {id:"w",type:"bill",actor:"b",start:1,end:1,period:"week",standard:"fine"},
        {id:"secret",type:"project",data:{...job,actor:"b",terms:{...job.terms,secret:true}}}
    ]);
    assert.deepEqual(s.ignored.map(i=>i.id),["r","w","secret"]);
    assert.equal(s.day,2);
    assert.equal(s.projects[0].worked,0);
    assert.equal(s.bills.length,0);
});
