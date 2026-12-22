import test from "node:test";
import assert from "node:assert/strict";
import { generate } from "../src/builder/index.js";
import { dashboard, builder, playerCard } from "../src/ui/index.js";
import { newRecord, stateOf, waiting } from "../src/engine/commands.js";
import { publicView } from "../src/engine/project.js";

const attack = '"><em>Tom & Sam</em>';
function demo(system) {
    const draft = generate({ system, level:7, party:["a","b"], title:attack });
    const record = newRecord(draft.setup, attack), state = stateOf(record);
    const names = {a:attack,b:"Ben"};
    const view = publicView({...record,state});
    return { draft, record, state, names, view, myActors:["a"], waiting:waiting(record) };
}

test("GM and player templates escape labels, actor names, attributes, notes, proposals and announcements", () => {
    const data = demo("influence");
    data.waiting.proposals.push({ id:attack, text:attack, actor:"a" });
    data.view.reveals.push({title:attack,text:attack});
    data.view.nodes[0].approaches[0].id = attack;
    for (const html of [builder(data.draft), dashboard(data), playerCard(data)]) {
        assert.doesNotMatch(html, /<em>|Tom & Sam|undefined|NaN/);
        assert.match(html,/&quot;&gt;&lt;em&gt;Tom &amp; Sam/);
    }
});

test("only actors I play get buttons and discovery choices omit the DC and private fact", () => {
    const d = demo("influence");
    const card = playerCard(d);
    assert.match(card,/Discover ·/);
    assert.match(card,/data-do="propose"/);
    assert.doesNotMatch(card,/DC \d|data-actor="b"|strongest opening|False lead/);
    d.view.acted.push("a");
    assert.doesNotMatch(playerCard(d),/data-do=/);
    assert.match(dashboard(d),/False lead/);
});

test("players see the current chase choices with DCs, finished scenes have no actions", () => {
    const d = demo("chase");
    assert.match(playerCard(d),/DC 21/);
    d.view.status = "won";
    assert.doesNotMatch(playerCard(d),/data-do=/);
    assert.doesNotMatch(builder({...d.draft,preparing:false}),/data-do=/);
});

test("dashboard offers decisions, secret complication is absent on the player card", () => {
    const d = demo("infiltration");
    d.waiting.crossed.push({key:"awareness:0",awareness:5,complication:true});
    assert.match(dashboard(d),/Awareness 5 · Complication/);
    assert.ok(!playerCard(d).includes(d.record.setup.nodes.find(n=>n.kind==="complication").title));
});

test("the shell gets only agreed data-do actions, unique draft keys and escaped statistic labels", () => {
    const gm = "groupCheck editSetup editNode history discoverResult live round roll result works pass undo adjust open show reveal dismiss fact answer status restart".split(" ");
    const player = ["roll","propose","pass"];
    for (const system of ["chase","influence","research","infiltration","custom","diminishing"]) {
        const d = demo(system);
        d.myActors.push("b");
        d.statLabel = () => attack;
        d.waiting.proposals.push(...["1","2"].map(id=>({id,actor:"a",node:"n1",text:attack})));
        for (const [html,allowed] of [[dashboard(d),gm],[playerCard(d),player],[builder(d.draft),null]]) {
            assert.doesNotMatch(html, /data-action=|<em>|Tom & Sam/);
            const fields = [...html.matchAll(/<(?:select|input|textarea) [^>]*>/g)];
            const keys = fields.map(([tag])=>tag.match(/data-keep="([^"]+)"/)?.[1]);
            assert.ok(keys.every(Boolean));
            assert.equal(new Set(keys).size,fields.length);
            for (const [,action] of html.matchAll(/data-do="([^"]+)"/g)) {
                if (allowed) assert.ok(allowed.includes(action),action);
            }
        }
    }
});

test("manual results are separate from Discover and the GM can act on both kinds of proposals", () => {
    const d = demo("influence");
    d.waiting.proposals.push({id:"p",actor:"a",node:"n1",text:"Sailing Lore"});
    const html=dashboard(d);
    assert.match(html,/data-do="roll" data-node="n1" data-approach="d0"/);
    assert.doesNotMatch(html,/data-do="result"[^>]*data-approach="d/);
    assert.match(html,/data-do="discoverResult" data-node="n1" data-approach="d0" data-actor="a" data-degree="success"/);
    for (const verdict of ["roll","points","decline"]) assert.ok(html.includes('data-verdict="' + verdict + '"'));
    assert.match(html,/data-do="fact"[^>]*data-wrong="true"/);
});

test("roster preselects by ID, escapes names and derives level and size from checked rows", () => {
    const roster = [{id:"a",name:attack,level:5},{id:"b",name:"Ben",level:8}];
    const html = builder({roster});
    assert.match(html,/2 characters · Party level 7/);
    assert.equal((html.match(/ checked/g)??[]).length,2);
    assert.match(html, /name="party\.a"/);
    assert.match(html, /name="party\.b"/);
    assert.doesNotMatch(html,/<em>|name="level"|name="partySize"/);
    assert.match(html,/Tom &amp; Sam/);
    const options = {"party.b":false,level:18,partySize:4};
    assert.match(builder({roster,options}),/1 character · Party level 5/);
    const {setup}=generate({...options,roster});
    assert.deepEqual(setup.party,["a"]);
    assert.equal(setup.level,5);
    assert.equal(setup.builder.partySize,1);
    assert.doesNotMatch(JSON.stringify(setup),/Tom & Sam/);
    assert.throws(()=>generate({roster,party:[]}),/at least one/);
    assert.throws(()=>generate({roster:[roster[0],roster[0]]}),/unique/);
    assert.deepEqual(generate({roster}).setup.party,["a","b"]);
});

test("every approach offers each ready character a direct roll and all four results", () => {
    const d = demo("influence");
    const node = d.record.setup.nodes[0];
    const html = dashboard(d);
    for (const way of [...node.approaches,...node.discover]) for (const actor of ["a","b"]) {
        const ids = ' data-node="n1" data-approach="' + way.id + '" data-actor="' + actor + '"';
        assert.ok(html.includes('data-do="roll"' + ids));
        const op = node.discover.includes(way) ? "discoverResult" : "result";
        for (const degree of ["criticalFailure","failure","success","criticalSuccess"])
            assert.ok(html.includes('data-do="' + op + '"' + ids + ' data-degree="' + degree + '"'));
    }
    d.state.acted.b = "e";
    assert.doesNotMatch(dashboard(d),/data-do="(?:roll|result|discoverResult)"[^>]*data-actor="b"/);
    node.approaches[0].for = "a";
    d.record.events.push({id:"e2",type:"attempt",approach:node.approaches[0].id});
    assert.doesNotMatch(dashboard(d),/data-do="roll" data-node="n1" data-approach="a0"/);
});

test("GM can edit every challenge without expanding it and History always has a destination", () => {
    const d = demo("infiltration");
    const html = dashboard(d);
    assert.match(html, /data-history/);
    assert.deepEqual([...html.matchAll(/data-do="editNode" data-node="([^"]+)">Edit<\/button><details/g)].map(m=>m[1]),
        d.record.setup.nodes.map(n=>n.id));
    assert.doesNotMatch(playerCard(d), /data-do="editNode"/);
});
