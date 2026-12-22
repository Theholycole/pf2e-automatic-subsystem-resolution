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

test("the shell gets only supported data-do actions, unique draft keys and escaped statistic labels", () => {
    const gm = "live round roll result works pass undo adjust open show reveal dismiss fact answer status restart".split(" ");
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
    assert.doesNotMatch(html,/data-do="result"[^>]*data-approach/);
    for (const verdict of ["roll","points","decline"]) assert.ok(html.includes('data-verdict="' + verdict + '"'));
    assert.match(html,/data-do="fact"[^>]*data-wrong="true"/);
});
