// A GM-only campaign record. Only publicView from the engine may go to players.
import { groupPanels, organizationPanels } from "./campaign.js";
import { badge, btn, esc, form, keep, line, number, panel, replayFeedback, root, row, title } from "./parts.js";

function visibility(item) {
    const shown = item.shown === true;
    return row(badge(shown ? "Shown to players" : "GM only"),
        btn(shown ? "campaignHide" : "campaignShow",shown ? "Hide from players" : "Review and share",
            {target:item.id})) + line(item.read);
}

function threadCard(t,day) {
    const closed = t.closed != null;
    const timing = closed ? "Closed on day " + t.closed : t.due == null ? "No deadline" :
        t.late ? "Overdue · day " + t.due : t.due === day ? "Due today" : "Due day " + t.due;
    const note = t.gm ? `<div class="ss-private"><strong>GM note</strong>${line(t.gm)}</div>` : "";
    return `<details class="ss-approach"${!closed && (t.late || t.due === day) ? " open" : ""}>
        <summary>${badge(timing)} ${esc(t.title)}</summary>
        ${visibility(t)}${note}${line(t.outcome)}
        ${row(badge("Opened day " + t.opened),closed ? "" : btn("campaignClose","Close thread",{thread:t.id}))}
        </details>`;
}

function threads(s) {
    const open = s.threads.filter(t => t.closed == null)
        .sort((a,b) => (a.due ?? Infinity) - (b.due ?? Infinity));
    const closed = s.threads.filter(t => t.closed != null).sort((a,b) => b.closed - a.closed);
    const cards = entries => entries.map(t=>threadCard(t,s.day)).join("");
    return panel("Open threads · " + open.length,
        row(btn("campaignThread","New thread",{},true), "Deadlines are visible only to the GM.") +
        (cards(open) || line("No unfinished business.")) +
        (closed.length ? `<details class="ss-approach"><summary>Closed threads · ${closed.length}</summary>
            ${cards(closed)}</details>` : ""));
}

function clock(s) {
    const due = s.threads.filter(t => t.closed == null && t.due != null && t.due <= s.day).length;
    const limit = Number.MAX_SAFE_INTEGER - s.day;
    return row(badge("Day " + s.day),badge(due + " due or overdue"),
        btn("campaignHistory","History and corrections")) +
        (limit > 0 ? form(row(number("days","Days elapsed",1,1,limit,["campaign",s.day]),
            btn("campaignDays","Review time advance",{day:s.day},true))) : "");
}

function notes(s) {
    const entries = s.log.filter(e=>e.type === "note").reverse();
    const recent = entries.map(e =>
        `<article class="ss-approach"><strong>Day ${esc(e.day)}</strong>
            ${e.read ? badge("Shared") + line(e.read) : ""}
            ${e.gm ? `<div class="ss-private"><strong>GM only</strong>${line(e.gm)}</div>` : ""}
        </article>`);
    return panel("Notes",form(`<label>Private note<textarea rows="2" ${keep("campaign","gm")}></textarea></label>` +
        btn("campaignNote","Save private note")) + btn("campaignShareNote","Compose a player update") +
        recent.slice(0,3).join("") +
        (recent.length > 3 ? `<details><summary>Earlier notes · ${recent.length-3}</summary>${recent.slice(3).join("")}</details>` : ""));
}

export function campaign({state:s, level, statLabel}) {
    const org = s.organization;
    const groups = `<details class="ss-panel"><summary>Reputation · ${s.groups.length} ${s.groups.length === 1 ? "group" : "groups"}</summary>
        ${groupPanels(s.groups,g => visibility(g) + btn("campaignPoints","Correct standing",{group:g.id}))}</details>`;
    const organization = org ? `<details class="ss-panel"${org.wantsBase ? " open" : ""}>
        <summary>Organization · ${esc(org.name)} ${badge("Level " + org.level)} ${badge("Followers · " + org.followers)}</summary>
        ${line("Players see the organization’s name, level, followers and base.")}
        ${organizationPanels({state:org,level,statLabel})}</details>` :
        panel("Organization",btn("campaignFound","Found an organization"));
    return root("campaign",title("GM only · Campaign",s.title || "Campaign record") +
        clock(s) + replayFeedback(s.ignored) + threads(s) + groups + organization + notes(s),"");
}
