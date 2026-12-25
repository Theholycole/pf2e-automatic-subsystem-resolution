import { resolveDC } from "../engine/dc.js";
import { DEGREES } from "../engine/degree.js";

export const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
})[c]);
export const words = value => String(value).replace(/([a-z])([A-Z])/g,"$1 $2").replaceAll("-", " ").replace(/^./, s=>s.toUpperCase());
export const stat = s => s.startsWith("lore:") ? words(s.slice(5)) + " Lore" : words(s);
export const attrs = data => Object.entries(data).map(([k,v]) => ` data-${k}="${esc(v)}"`).join("");
export const btn = (action, label, data = {}, primary = false) =>
    `<button type="button" data-do="${action}"${attrs(data)}${primary ? ' class="ss-primary"' : ""}>${esc(label)}</button>`;
// Copper as the largest coins: 1234 is "12 gp, 3 sp, 4 cp".
export const coins = cp => { const n = Math.abs(cp), parts = [[Math.floor(n / 100), "gp"], [Math.floor(n % 100 / 10), "sp"], [n % 10, "cp"]].filter(([x]) => x); return (cp < 0 ? "−" : "") + (parts.map(([x, c]) => x + " " + c).join(", ") || "0 cp"); };
export const line = text => text ? `<p>${esc(text)}</p>` : "";
export const badge = text => `<span class="ss-badge">${esc(text)}</span>`;
export const row = (...items) => `<div class="ss-row">${items.join("")}</div>`;
export const title = (kicker, name) => `<header class="ss-heading"><h3>${esc(name)}</h3><span class="hint">${esc(kicker)}</span></header>`;
export const root = (view, body, scene) => `<section class="pf2e-ss standard-form ss-${view}" data-scene="${esc(scene)}">${body}</section>`;
export const nameOf = (names, actor) => Object.hasOwn(names,actor) ? names[actor] : "Character";
export const keep = (scope, key) => `name="${esc(key)}" data-keep="${esc(JSON.stringify([scope,key]))}"`;
export const form = body => `<div data-form>${body}</div>`;
export const grid = (...fields) => `<div class="ss-fields">${fields.join("")}</div>`;
export const text = (scope, name, label) => `<label>${esc(label)}<input type="text" ${keep(scope,name)} maxlength="500"></label>`;
export const select = (key, label, value, entries, scope = "builder") => `<label>${esc(label)}<select ${keep(scope,key)}>${entries.map(([id,v]) =>
    `<option value="${esc(id)}"${value === id ? " selected" : ""}>${esc(v)}</option>`).join("")}</select></label>`;
export const list = keys => keys.map(k => [k, words(k)]);
export const labels = map => Object.entries(map).map(([k,v]) => [k,v.label]);
export const number = (key,label,value,min,max,scope="builder") => `<label>${esc(label)}<input type="number" step="1" min="${esc(min)}" max="${esc(max)}" ${keep(scope,key)} value="${esc(value)}"></label>`;

export function eventCard(e, level, statLabel, prefix = "journey") {
    const data = { event: e.id };
    const ways = e.approaches.map((way, index) => {
        const dc = resolveDC({ type: "level", adjust: way.adjust }, { level });
        return `<li>${row(btn(prefix + "Check", statLabel(way.stat) + " · DC " + dc, { ...data, index }), esc(way.label))}</li>`;
    });
    return `<details class="ss-panel"><summary>${badge(words(e.kind))} ${esc(e.title)}</summary>
        ${line(e.read)}${row(btn(prefix + "Share","Share introduction",data),btn(prefix + "Idea","Other approach",data))}
        <div class="ss-private"><strong>GM only</strong>${line(e.gm)}
        <ul class="ss-ways">${ways.join("")}</ul>
        ${[...DEGREES].reverse().map(d => `<p><strong>${words(d)}</strong> · ${esc(e.outcomes[d])}</p>`).join("")}</div></details>`;
}

export function replayFeedback(ignored) {
    if (!ignored?.length) return "";
    const earlier = ignored.slice(0, -1).reverse();
    return `<aside class="ss-panel ss-prompt" role="status"><strong>Last action skipped during replay</strong>
        ${line(ignored.at(-1).why)}
        ${earlier.length ? `<details><summary>Earlier skipped actions (${earlier.length})</summary>
            <ul>${earlier.map(e => `<li>${esc(e.why)}</li>`).join("")}</ul></details>` : ""}</aside>`;
}

export const panel = (heading, body, prompt = false) =>
    `<section class="ss-panel${prompt ? " ss-prompt" : ""}"><h3>${esc(heading)}</h3>${body}</section>`;
