import {
  classData,
  ELEMENTS,
  ENEMIES,
  factionData,
  RULES,
  spellData,
  traitData,
} from "../game/data";
import {
  act,
  bondsOf,
  breakCamp,
  buy,
  canPromote,
  cellName,
  dangerAt,
  dismiss,
  ELEMENT_NAMES,
  fullName,
  giveFromStore,
  hire,
  hirePrice,
  holderOf,
  idleMembers,
  itemText,
  itemValue,
  lootTo,
  memberArmor,
  memberById,
  memberDamage,
  newGame,
  nextDay,
  outlook,
  partyMembers,
  PLACE,
  regionName,
  cap,
  promote,
  promotePrice,
  RANKS,
  selfCamp,
  sell,
  sendParty,
  spellSlots,
  takeJob,
  takeToStore,
  upgradeScore,
  waiting,
  whereabouts,
  weeklyWages,
  whyNot,
  wrathName,
  holdings,
  type Action,
} from "../game/game";
import { MAX_TRAITS } from "../game/members";
import type { GameState, GuildMember, Heading, Item, Orders, Party } from "../game/state";
import { createBattle } from "../phaser/battle";
import { ELEMENT_COLORS } from "../phaser/look";
import { createMap } from "../phaser/map";

const $ = (id: string) => document.getElementById(id) as HTMLElement;
const esc = (x: unknown) => String(x).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const the = (faction: string) => factionData(faction).name.replace(/^The /, "the ");
const KEY = "labyrinth-guildmasters";

// ------------------------------------------------------------ what's on screen

type Tab = "map" | "guild" | "stores" | "world" | "fallen";
type Sheet =
  | { kind: "intro" }
  | { kind: "send"; ids: number[]; heading: string; orders: Orders; pack: number[] }
  | { kind: "member"; id: number; back?: Sheet; sure?: boolean; hiring?: boolean }
  | { kind: "camp"; id: number }
  | { kind: "cell"; cell: number }
  | { kind: "over" }
  | { kind: "restart" };
let g: GameState;
let tab: Tab = "map";
let sheet: Sheet | null = null;
/** When set, the next tap on the map answers this question instead of opening a chamber. */
let choosing: { text: string; done: (cell: number) => void; cancel: () => void } | null = null;
let picked = -1;
let speed = 1;
let map: ReturnType<typeof createMap> | null = null;
let arena: ReturnType<typeof createBattle> | null = null;

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(g));
  } catch {
    /* Private windows may refuse. The game still plays, it just won't be remembered. */
  }
}
function load(): GameState | null {
  try {
    const old = JSON.parse(localStorage.getItem(KEY) ?? "null") as GameState | null;
    return old?.version === 1 ? old : null;
  } catch {
    return null;
  }
}
const freshSeed = () => Math.floor(Math.random() * 2 ** 32);
let toastTimer = 0;
function toast(text: string) {
  $("toast").textContent = text;
  $("toast").hidden = false;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => ($("toast").hidden = true), 2600);
}

// ------------------------------------------------------------ small pieces

const face = (m: Pick<GuildMember, "className">) => {
  const c = classData(m.className);
  return `<svg class="face" viewBox="0 0 40 48" aria-hidden="true"><circle cx="20" cy="11" r="8" fill="${c.color}"/><path d="M6 48 L8 25 L15 21 H25 L32 25 L34 48Z" fill="${c.color}"/><text x="20" y="41" text-anchor="middle" font-size="17" font-weight="700" fill="#1c0a06">${c.letter}</text></svg>`;
};
const hp = (m: GuildMember) => {
  const share = m.health.current / m.health.max;
  return `<div class="hp${share < 0.4 ? " low" : ""}" role="img" aria-label="${m.health.current} of ${m.health.max} health"><i style="width:${Math.round(share * 100)}%"></i></div>`;
};
const rankTitle = (m: GuildMember) => `${m.rank ? `${RANKS[m.rank]} ` : ""}${m.title}`;
const payText = (m: GuildMember) =>
  m.memberType === "PayOverTime"
    ? `${m.pay} gold a week`
    : m.memberType === "PayOnce"
      ? "Paid once"
      : "Serves for free";
const tags = (m: GuildMember) =>
  `<div class="tags">${m.traits.map((t) => `<span class="tag" title="${esc(traitData(t)?.text ?? "")}">${esc(t)}</span>`).join("")}</div>`;
const person = (m: GuildMember, right = "") =>
  `<div class="person">${face(m)}<div class="tight"><div class="name">${esc(fullName(m))}</div><div class="small soft">${esc(rankTitle(m))}, ${m.className}</div>${hp(m)}</div><div>${right}</div></div>`;
const faction = (id: string) =>
  `<span class="swatch" style="background:${factionData(id).color}"></span>${esc(factionData(id).name)}`;
const button = (
  act: string,
  label: string,
  options: {
    cls?: string;
    off?: boolean;
    on?: boolean;
    data?: Record<string, string | number>;
    title?: string;
  } = {},
) =>
  `<button type="button" data-act="${act}"${options.cls ? ` class="${options.cls}"` : ""}${options.off ? " disabled" : ""}${options.on !== undefined ? ` aria-pressed="${options.on}"` : ""}${options.title ? ` title="${esc(options.title)}"` : ""}${Object.entries(
    options.data ?? {},
  )
    .map(([k, v]) => ` data-${k}="${esc(v)}"`)
    .join("")}>${label}</button>`;
const headingText = (h: Heading) =>
  h.type === "home"
    ? "Heading home"
    : h.type === "explore"
      ? "Exploring"
      : h.cell === g.thread
        ? "Following the thread"
        : `Heading for ${cellName(g, h.cell)}`;
const ORDERS: Record<Orders, [string, string]> = {
  ask: ["Ask me", "You decide at every camp"],
  careful: ["Careful", "They camp on their own and turn back when hurt"],
  bold: ["Bold", "They camp on their own and push much further"],
};

// ------------------------------------------------------------ the main views

function drawTop() {
  const { hard, soft } = g.tide;
  $("top").innerHTML = `
    <div class="day">Day ${g.day}</div>
    <div class="stat"><b>${g.gold}</b><span>gold</span></div>
    <div class="stat" role="img" aria-label="${g.strands} of 3 strands of the thread">${[0, 1, 2].map((i) => `<i class="knot${i < g.strands ? " on" : ""}"></i>`).join("")}<span>thread</span></div>
    <div class="stat"><span class="meter"><i style="width:${g.wrath}%"></i></span><span>${wrathName(g.wrath)}</span></div>
    ${hard && soft ? `<div class="tide">This week creatures resist <b style="color:${ELEMENT_COLORS[hard]}">${ELEMENT_NAMES[hard].toLowerCase()}</b> and are weak to <b style="color:${ELEMENT_COLORS[soft]}">${ELEMENT_NAMES[soft].toLowerCase()}</b></div>` : ""}`;
}
function drawBar() {
  const camps = waiting(g).length;
  const label = g.over
    ? "See how it ended"
    : camps > 0
      ? `${camps} ${camps === 1 ? "party is" : "parties are"} waiting`
      : "Next day";
  const names: [Tab, string][] = [
    ["map", "Labyrinth"],
    ["guild", "Guild"],
    ["stores", "Stores"],
    ["world", "World"],
    ["fallen", "Fallen"],
  ];
  $("bar").innerHTML =
    `<div id="tabs" role="tablist">${names.map(([id, name]) => `<button type="button" role="tab" data-act="tab" data-tab="${id}" aria-selected="${tab === id}">${name}</button>`).join("")}</div>${button("next", label, { cls: "main" })}`;
}
function drawUnder() {
  if (choosing) {
    $("under").innerHTML =
      `<div class="card"><p>${esc(choosing.text)}</p>${button("stop-choosing", "Never mind")}</div>`;
    return;
  }
  const out = g.parties.map((p) => {
    const members = partyMembers(g, p);
    return `<div class="card"><div class="spread"><span class="name">${esc(p.name)}</span><span class="small soft">${p.members.length} out</span></div>
      <div class="small soft">${p.camp ? `<span class="good">Camped ${esc(whereabouts(g, p.at))}, waiting</span>` : `${esc(headingText(p.heading))}, now ${esc(whereabouts(g, p.at))}`}</div>
      ${members.map((m) => `<div class="row small"><span class="grow">${esc(m.firstName)}</span><span style="flex:0 0 45%">${hp(m)}</span></div>`).join("")}
      <div class="row">${p.camp ? button("camp", "Go to their camp", { cls: "main", data: { id: p.id } }) : `<label class="small soft" for="orders-${p.id}">Orders</label><select id="orders-${p.id}" data-change="orders" data-id="${p.id}">${(Object.keys(ORDERS) as Orders[]).map((o) => `<option value="${o}"${p.orders === o ? " selected" : ""}>${ORDERS[o][0]}</option>`).join("")}</select>${p.heading.type !== "home" ? button("recall", "Call home", { data: { id: p.id } }) : ""}`}</div></div>`;
  });
  const idle = idleMembers(g).length;
  $("under").innerHTML = `
    ${button("send", idle > 0 ? `Send out a party (${idle} at the hall)` : "Nobody is at the hall", { off: idle === 0 || !!g.over })}
    ${out.join("")}
    <div class="log">${g.log
      .slice(-9)
      .reverse()
      .map((l) => `<p class="${l.tone ?? ""}">Day ${l.day}. ${esc(l.text)}</p>`)
      .join("")}</div>`;
}
function drawPanel() {
  const draw = {
    map: guildView,
    guild: guildView,
    stores: storesView,
    world: worldView,
    fallen: fallenView,
  }[tab];
  $("view-panel").innerHTML = draw();
}
function guildView() {
  const wages = weeklyWages(g);
  const payday = RULES.week - ((g.day - 1) % RULES.week);
  return `<div class="group"><div class="spread"><h2>Your guild</h2><span class="soft">${g.members.length} members</span></div>
    <p class="soft">${wages > 0 ? `Wages of ${wages} gold are due in ${payday} ${payday === 1 ? "day" : "days"}.` : "Nobody here is owed a wage."}</p>
    ${button("send", "Send out a party", { cls: "main", off: idleMembers(g).length === 0 || !!g.over })}
    ${g.members.map((m) => `<button type="button" class="card" data-act="member" data-id="${m.id}">${person(m, `<span class="small ${m.partyId === null ? "soft" : "good"}">${m.partyId === null ? "At the hall" : "Out"}</span>`)}${tags(m)}${canPromote(m) ? '<span class="small good">Ready for promotion</span>' : ""}</button>`).join("")}</div>
    <div class="group"><h2>Looking for work</h2><p class="soft">New faces arrive every week.</p>
    ${
      g.hires.length === 0
        ? '<p class="soft">Nobody left this week.</p>'
        : g.hires
            .map(
              (
                m,
              ) => `<div class="card">${person(m)}${tags(m)}<p class="small soft">${esc(m.description)}${m.origin ? ` Comes from ${esc(the(m.origin))}.` : ""}</p>
      <div class="row">${button("hire", m.memberType === "PayFree" ? "Welcome them in" : `Hire for ${hirePrice(m)} gold`, { off: g.gold < hirePrice(m), data: { id: m.id } })}<span class="small soft">${payText(m)}</span>${button("member", "Details", { cls: "quiet", data: { id: m.id, hiring: 1 } })}</div></div>`,
            )
            .join("")
    }</div>`;
}
const itemRow = (item: Item, right: string) =>
  `<div class="card"><div class="spread"><span class="name">${esc(item.name)}</span><span class="small soft">${{ weapon: "Weapon", armor: "Armour", bauble: "Bauble", spell: "Spell" }[item.kind]}</span></div><p class="small soft">${esc(itemText(item))}${item.story ? `. ${esc(item.story)}` : ""}</p><div class="row">${right}</div></div>`;
function storesView() {
  const idle = idleMembers(g);
  return `<div class="group"><h2>Guild stores</h2><p class="soft">Give gear to anyone at the hall. Spells travel in a party's pack and are learned at camp.</p>
    ${
      g.store.length === 0
        ? '<p class="soft">Empty. Parties send back whatever they don\'t keep.</p>'
        : [...g.store]
            .sort((a, b) => a.kind.localeCompare(b.kind) || b.tier - a.tier)
            .map((i) =>
              itemRow(
                i,
                `${i.kind === "spell" ? "" : `<select data-change="give" data-id="${i.id}" aria-label="Give ${esc(i.name)} to"><option value="">Give to</option>${idle.map((m) => `<option value="${m.id}">${esc(m.firstName)}${upgradeScore(m, i) > 0.5 ? " (better)" : ""}</option>`).join("")}</select>`}${button("sell", `Sell for ${Math.round(itemValue(i) * RULES.loot.sell)}`, { data: { id: i.id } })}`,
              ),
            )
            .join("")
    }</div>
    <div class="group"><h2>Market</h2><p class="soft">Friendly cities send two things to sell each week.</p>
    ${g.market.length === 0 ? '<p class="soft">Nothing for sale. Find a city and stay on good terms with it.</p>' : g.market.map((o) => itemRow(o.item, `${button("buy", `Buy for ${o.price}`, { off: g.gold < o.price, data: { id: o.item.id } })}<span class="small soft">${faction(o.from)}</span>`)).join("")}</div>`;
}
function standingWord(n: number) {
  return n <= RULES.standing.hostile
    ? "Hostile"
    : n < 0
      ? "Wary"
      : n < 30
        ? "Neutral"
        : n < 60
          ? "Friendly"
          : "Devoted";
}
function worldView() {
  const jobs = g.jobs;
  const met = g.world.factions.filter((f) => f.met && f.alive);
  const unknown = g.world.factions.filter((f) => !f.met && f.alive).length;
  return `<div class="group"><h2>Jobs</h2>
    ${jobs.length === 0 ? '<p class="soft">Nobody is asking for help this week.</p>' : jobs.map((j) => `<div class="card"><p class="name">${esc(j.text)}</p><p class="small soft">${faction(j.from)}. Pays ${j.gold} gold and earns their trust${j.against ? `, but angers ${esc(the(j.against))}` : ""}.</p><div class="row">${j.taken ? `<span class="good small">Taken. Due by day ${j.due}, marked on the map</span>` : button("job", "Take the job", { data: { id: j.id }, off: jobs.filter((x) => x.taken).length >= 3 })}</div></div>`).join("")}</div>
    <div class="group"><h2>Factions</h2>${unknown > 0 ? `<p class="soft">${unknown} more ${unknown === 1 ? "holds" : "hold"} cities you haven't found.</p>` : ""}
    ${met
      .map((f) => {
        const d = factionData(f.id);
        const foes = g.world.factions
          .filter((o) => o.alive && (f.relations[o.id] ?? 0) <= -25)
          .map((o) => factionData(o.id).short);
        return `<div class="card"><div class="spread"><h3>${faction(f.id)}</h3><span class="small">${standingWord(f.standing)}</span></div><div class="bar2" role="img" aria-label="Standing ${f.standing}"><b></b><i style="left:calc(${(f.standing + 100) / 2}% - 2px)"></i></div>
        <p class="small">${esc(d.culture)}</p><dl class="small"><dt>Nature</dt><dd>${esc(d.personality)}</dd><dt>Want</dt><dd>${esc(d.motivation)}</dd><dt>Fight</dt><dd>${esc(d.fighting)}. Strong in ${ELEMENT_NAMES[d.element].toLowerCase()}, weak to ${
          ELEMENTS.filter((e) => (d.resist[e] ?? 1) > 1)
            .map((e) => ELEMENT_NAMES[e].toLowerCase())
            .join(", ") || "nothing"
        }</dd><dt>Rule</dt><dd>${esc(d.politics)}</dd><dt>Hold</dt><dd>${
          holdings(g.world, f.id)
            .map((r) => esc(g.world.regions[r]!.name))
            .join(", ") || "Nothing now"
        }</dd>${foes.length ? `<dt>Hate</dt><dd>${esc(foes.join(", "))}</dd>` : ""}</dl></div>`;
      })
      .join("")}
    ${g.world.factions
      .filter((f) => !f.alive)
      .map(
        (f) =>
          `<div class="card"><h3>${faction(f.id)}</h3><p class="small soft">Fell in year ${f.fell}. ${esc(factionData(f.id).culture)}</p></div>`,
      )
      .join("")}</div>
    <div class="group"><h2>Chronicle</h2><div class="log">${[...g.world.chronicle]
      .reverse()
      .map((c) => `<p><b>Year ${c.year}.</b> ${esc(c.text)}</p>`)
      .join("")}</div></div>
    <div class="group">${button("restart", "Start a new game", { cls: "quiet" })}</div>`;
}
function fallenView() {
  return `<div class="group"><h2>The fallen</h2>${
    g.fallen.length === 0
      ? '<p class="soft">No graves yet.</p>'
      : `<div class="stones">${[...g.fallen]
          .reverse()
          .map(
            (f) =>
              `<div class="card stone"><h3>${esc(f.name)}</h3><p class="small soft">${esc(f.title)}, ${f.className}<br>Aged ${f.age}. Day ${f.day}</p><p class="small">${esc(f.how)} ${esc(f.where)}</p><p class="small soft">${f.fights} ${f.fights === 1 ? "fight" : "fights"}, ${f.kills} ${f.kills === 1 ? "kill" : "kills"}<br>${esc(f.traits.join(", "))}</p></div>`,
          )
          .join("")}</div>`
  }</div>`;
}

// ------------------------------------------------------------ sheets

const wrap = (title: string, body: string, foot = "", close = true) =>
  `<div role="dialog" aria-modal="true" aria-label="${esc(title)}"><div class="head"><h2>${esc(title)}</h2>${close ? button("close", "Close", { cls: "quiet" }) : ""}</div><div class="body">${body}</div>${foot ? `<div class="foot">${foot}</div>` : "<div></div>"}</div>`;

/** Places a party can be told to go. The value is what the select holds. */
function headings(current: string): string {
  const options: [string, string][] = [
    ["explore", "Explore new ground"],
    [`go:${g.thread}`, g.strands >= 3 ? "The Gate" : "Follow the thread"],
  ];
  for (const j of g.jobs) if (j.taken) options.push([`go:${j.cell}`, j.text]);
  if (current.startsWith("go:") && !options.some(([v]) => v === current))
    options.push([current, `Go to ${cellName(g, Number(current.slice(3)))}`]);
  options.push(["pick", "Pick a place on the map"]);
  return options
    .map(([v, t]) => `<option value="${v}"${v === current ? " selected" : ""}>${esc(t)}</option>`)
    .join("");
}
const toHeading = (v: string): Heading =>
  v === "home"
    ? { type: "home" }
    : v.startsWith("go:")
      ? { type: "go", cell: Number(v.slice(3)) }
      : { type: "explore" };
const fromHeading = (h: Heading) => (h.type === "go" ? `go:${h.cell}` : h.type);

function sendSheet(s: Extract<Sheet, { kind: "send" }>) {
  const chosen = s.ids.map((id) => memberById(g, id));
  const heading = toHeading(s.heading);
  // Without a goal, judge the ground just past what is known.
  const cell =
    heading.type === "go"
      ? heading.cell
      : g.world.cells.reduce(
          (best, c, i) => (!c.seen && c.depth < (g.world.cells[best]?.depth ?? 9) ? i : best),
          g.world.home,
        );
  const odds = chosen.length > 0 ? outlook(g, chosen, cell) : null;
  const uneasy = chosen.filter((m) => bondsOf(m, chosen) < 0);
  const close = chosen.filter((m) => bondsOf(m, chosen) > 0);
  const spells = g.store.filter((i) => i.kind === "spell");
  const body = `
    <div class="tight"><p class="soft">Alone, a member gets ${RULES.party.soloActions} actions at each camp. In a group, everyone gets ${RULES.party.groupActions}.</p>
    ${idleMembers(g)
      .map(
        (m) =>
          `<div class="row" style="flex-wrap:nowrap"><button type="button" class="card grow" data-act="toggle" data-id="${m.id}" aria-pressed="${s.ids.includes(m.id)}">${person(m, `<span class="small soft">${memberDamage(m)} dmg<br>${memberArmor(m)} arm</span>`)}</button>${button("member", "Gear", { data: { id: m.id } })}</div>`,
      )
      .join("")}</div>
    <div class="tight"><label for="heading">Where to</label><select id="heading" data-change="heading">${headings(s.heading)}</select></div>
    <div class="tight"><span>Standing orders</span><div class="row">${(Object.keys(ORDERS) as Orders[]).map((o) => button("orders-pick", ORDERS[o][0], { on: s.orders === o, data: { orders: o } })).join("")}</div><p class="small soft">${ORDERS[s.orders][1]}.</p></div>
    ${spells.length > 0 ? `<div class="tight"><span>Spells to carry</span>${spells.map((i) => button("pack", `${esc(i.name)}`, { on: s.pack.includes(i.id), data: { id: i.id }, title: itemText(i) })).join("")}</div>` : ""}
    ${
      odds
        ? `<div class="tight"><p>${heading.type === "go" ? "Odds when they get there" : "Odds at the edge of the known"}: <span class="odds ${odds}">${odds}</span></p>
      ${uneasy.length > 0 ? `<p class="small bad">Old grudges: ${uneasy.map((m) => `${esc(m.firstName)} fights ${-bondsOf(m, chosen)}% worse`).join(", ")} in this company</p>` : ""}
      ${close.length > 0 ? `<p class="small good">Shared homes: ${close.map((m) => esc(m.firstName)).join(", ")} fight a little better together</p>` : ""}
      ${chosen.length > RULES.wrath.calmParty ? '<p class="small bad">A group this size will wake the labyrinth</p>' : ""}</div>`
        : ""
    }`;
  return wrap(
    "Send out a party",
    body,
    button("send-go", s.ids.length === 0 ? "Choose who goes" : `Send ${s.ids.length}`, {
      cls: "main",
      off: s.ids.length === 0,
    }),
  );
}
function memberSheet(s: Extract<Sheet, { kind: "member" }>) {
  const m = g.members.find((x) => x.id === s.id) ?? g.hires.find((x) => x.id === s.id);
  if (!m) return "";
  const home = !s.hiring && m.partyId === null;
  const slot = (kind: "weapon" | "armor" | "bauble", label: string) => {
    const item = m[kind];
    const spare = home ? g.store.filter((i) => i.kind === kind) : [];
    return `<div class="card"><div class="spread"><span class="name">${item ? esc(item.name) : `No ${label.toLowerCase()}`}</span><span class="small soft">${label}</span></div>${item ? `<p class="small soft">${esc(itemText(item))}${item.story ? `. ${esc(item.story)}` : ""}</p>` : ""}
      ${kind === "weapon" && m.edge > 0 ? `<p class="small good">Sharpened: ${m.edge * RULES.camp.edgeDamage}% more damage, fading each fight</p>` : ""}${kind === "weapon" && m.enchant ? `<p class="small good">Holds ${esc(spellData(m.enchant.spell).name)} for ${m.enchant.fights} more ${m.enchant.fights === 1 ? "fight" : "fights"}</p>` : ""}
      ${home && (spare.length > 0 || item) ? `<div class="row">${spare.length > 0 ? `<select class="grow" data-change="swap" data-id="${m.id}" aria-label="Change ${label.toLowerCase()}"><option value="">Swap for</option>${spare.map((i) => `<option value="${i.id}">${esc(i.name)}${upgradeScore(m, i) > 0.5 ? " (better)" : ""}</option>`).join("")}</select>` : ""}${item ? button("strip", "Put away", { data: { id: m.id, slot: kind } }) : ""}</div>` : ""}</div>`;
  };
  const body = `${person(m)}<p>${esc(m.description)}</p>
    <dl><dt>Health</dt><dd>${m.health.current} of ${m.health.max}</dd><dt>Damage</dt><dd>${memberDamage(m)}</dd><dt>Armour</dt><dd>${memberArmor(m)}</dd><dt>Age</dt><dd>${m.age}</dd><dt>From</dt><dd>${m.origin ? faction(m.origin) : "Nowhere they'll admit to"}</dd><dt>Pay</dt><dd>${payText(m)}</dd><dt>Record</dt><dd>${m.fights} fights, ${m.kills} kills</dd></dl>
    <div class="tight"><h3>Traits</h3>${m.traits.map((t) => `<p><b>${esc(t)}.</b> <span class="soft">${esc(traitData(t)?.text ?? "")}</span></p>`).join("")}</div>
    <div class="tight"><h3>Gear</h3>${slot("weapon", "Weapon")}${slot("armor", "Armour")}${slot("bauble", "Bauble")}</div>
    <div class="tight"><h3>Spells <span class="small soft">${m.spells.length} of ${spellSlots(m)}</span></h3>${m.spells.length === 0 ? '<p class="soft">None yet</p>' : m.spells.map((x) => `<p><b style="color:${ELEMENT_COLORS[spellData(x).element]}">${esc(spellData(x).name)}.</b> <span class="soft">${esc(spellData(x).text)}</span></p>`).join("")}</div>
    ${!s.hiring && m.rank < 2 ? `<div class="tight"><h3>Promotion</h3>${canPromote(m) ? `<p class="soft">Costs ${promotePrice(m)} gold. Choose what they gain.</p><div class="row">${button("promote", "20% more health", { data: { id: m.id, choice: "health" }, off: g.gold < promotePrice(m) })}${button("promote", "A new trait", { data: { id: m.id, choice: "trait" }, off: g.gold < promotePrice(m) || m.traits.length >= MAX_TRAITS })}</div>` : `<p class="soft">Ready after ${RULES.promotion.fights[m.rank]! - m.fights} more fights.</p>`}</div>` : ""}
    ${home ? (s.sure ? `<div class="card"><p>Send ${esc(m.firstName)} away for good? Their gear stays.</p><div class="row">${button("dismiss", "Yes, let them go", { data: { id: m.id } })}${button("unsure", "Keep them")}</div></div>` : button("sure", "Dismiss from the guild", { cls: "quiet" })) : ""}`;
  return wrap(fullName(m), body);
}
const ACTIONS: [Action, string, string][] = [
  [
    "sharpen",
    "Sharpen",
    `${RULES.camp.maxEdge * RULES.camp.edgeDamage}% more weapon damage, fading over ${RULES.camp.maxEdge} fights`,
  ],
  [
    "enchant",
    "Enchant",
    `Pour a spell into the weapon for ${RULES.camp.enchantFights} fights. It can't be cast meanwhile`,
  ],
  ["learn", "Learn", "Learn a spell from the pack"],
  ["tend", "Tend", "Heal whoever is worst hurt"],
  ["scout", "Scout", `See ${RULES.camp.scoutRange} chambers around, and strike first next fight`],
];
function campSheet(p: Party) {
  const c = p.camp!;
  const members = partyMembers(g, p);
  const resting = Object.values(c.actions).some((n) => n > 0);
  const body = `
    <div class="tight"><p>${esc(c.text)}${c.gold > 0 ? `, and found ${c.gold} gold` : ""}.</p>
      ${c.fallen.length > 0 ? `<p class="bad">${c.fallen.map(esc).join(" and ")} died.</p>` : ""}${c.notes.map((n) => `<p class="small soft">${esc(n)}.</p>`).join("")}
      ${c.battle ? button("watch", c.watched ? "Watch the fight again" : "Watch the fight", { data: { id: p.id } }) : ""}</div>
    ${
      c.loot.length > 0
        ? `<div class="tight"><h3>${c.fallen.length > 0 ? "Loot, and the gear of the dead" : "Loot"}</h3><p class="small soft">Anything left here goes back to the guild.</p>
      ${c.loot.map((i) => itemRow(i, `<select class="grow" data-change="loot" data-party="${p.id}" data-id="${i.id}" aria-label="Who takes ${esc(i.name)}"><option value="">Send to the guild</option>${i.kind === "spell" ? '<option value="pack">Carry it, to learn at camp</option>' : members.map((m) => `<option value="${m.id}">${esc(m.firstName)}${upgradeScore(m, i) > 0.5 ? " (better)" : ""}</option>`).join("")}</select>`)).join("")}</div>`
        : ""
    }
    <div class="tight"><h3>Around the fire</h3>${p.scouted ? '<p class="small good">The way ahead is scouted.</p>' : ""}
      ${members
        .map((m) => {
          const left = c.actions[m.id] ?? 0;
          return `<div class="card">${person(m, `<span class="small soft">${left} ${left === 1 ? "action" : "actions"}</span>`)}
          ${m.edge > 0 || m.enchant ? `<p class="small good">${[m.edge > 0 ? `Sharpened, ${m.edge} ${m.edge === 1 ? "fight" : "fights"}` : "", m.enchant ? `${spellData(m.enchant.spell).name} in the weapon, ${m.enchant.fights} ${m.enchant.fights === 1 ? "fight" : "fights"}` : ""].filter(Boolean).join(". ")}</p>` : ""}
          ${
            left > 0
              ? `<div class="actions">${ACTIONS.map(([a, label, text]) => {
                  const no = whyNot(g, p, m.id, a);
                  const many =
                    a === "enchant"
                      ? m.spells
                      : a === "learn"
                        ? p.pack.filter((i) => !m.spells.includes(i.base))
                        : [];
                  if (!no && many.length > 1)
                    return `<select data-change="act" data-party="${p.id}" data-id="${m.id}" data-action="${a}" aria-label="${label}"><option value="">${label}</option>${many.map((x) => (typeof x === "string" ? `<option value="${x}">${esc(spellData(x).name)}</option>` : `<option value="${x.id}">${esc(x.name)}</option>`)).join("")}</select>`;
                  return button("act", label, {
                    off: !!no,
                    title: no ?? text,
                    data: { party: p.id, id: m.id, action: a },
                  });
                }).join("")}</div>`
              : ""
          }</div>`;
        })
        .join("")}
      ${resting ? `<details class="small soft"><summary>What each action does</summary>${ACTIONS.map(([, l, t]) => `<p><b>${l}.</b> ${t}.</p>`).join("")}</details>${button("auto", "Let them decide", { cls: "quiet", data: { id: p.id } })}` : ""}</div>
    <div class="tight"><label for="next">Then</label><select id="next" data-change="next" data-id="${p.id}">${headings(fromHeading(p.heading) === "home" ? "explore" : fromHeading(p.heading))}</select>
      <p class="small">Odds ahead: <span class="odds ${outlook(g, members, p.heading.type === "go" ? p.heading.cell : p.at)}">${outlook(g, members, p.heading.type === "go" ? p.heading.cell : p.at)}</span></p></div>`;
  return wrap(
    cap(cellName(g, p.at).replace(/^(the|a) /, "")),
    body,
    `${button("home", "Turn back home", { data: { id: p.id } })}${button("onward", "Press on", { cls: "main", data: { id: p.id } })}`,
    true,
  );
}
const dangerWord = (d: number) =>
  d < 1.35 ? "low" : d < 1.8 ? "moderate" : d < 2.4 ? "high" : "deadly";
function cellSheet(cell: number) {
  const c = g.world.cells[cell]!;
  const known = c.seen || c.scouted;
  const holder = holderOf(g, cell);
  const region = g.world.regions[c.region];
  const met = holder && g.world.factions.find((f) => f.id === holder)?.met;
  const job = g.jobs.find((j) => j.taken && j.cell === cell);
  const hero = c.legend !== undefined && known ? g.world.heroes[c.legend] : null;
  const idle = idleMembers(g).length > 0 && cell !== g.world.home;
  const body = `<div class="tight"><p class="soft">${region ? `In ${esc(regionName(g, c.region))}` : "The heart of the maze"}${met ? `, held by ${esc(the(holder))}` : ""}. ${c.seen ? "Your people have walked it" : c.scouted ? "Seen from afar" : "Nobody has come back to describe it"}.</p>
    ${cell === g.thread ? `<p class="thread">The thread pulls this way. ${g.strands >= 3 ? `${ENEMIES.warden.name} stands before the Gate` : `${ENEMIES.guardians[g.strands]!.name} guards the next strand`}.</p>` : ""}
    ${hero ? `<p>${esc(hero.name)} ${esc(hero.epithet)} lies here, and doesn't lie still.</p>` : ""}${job ? `<p>${esc(job.text)}.</p>` : ""}
    ${cell !== g.world.home ? `<p>Danger: <b>${dangerWord(dangerAt(g, cell, 1))}</b></p>` : ""}</div>`;
  return wrap(
    known || cell === g.thread ? PLACE[c.kind] : "Unknown",
    body,
    cell === g.world.home
      ? ""
      : button("send-here", "Send a party here", { cls: "main", off: !idle, data: { cell } }),
  );
}
const introSheet = () => {
  const old = g.day > 1;
  return wrap(
    "",
    `<div class="stack intro"><h1>Labyrinth Guildmasters</h1><p>Nobody remembers how long the guild has been trapped down here. You keep a model of the maze on your table, and you send people into it.</p>
    <ol><li>Send out a party, or one brave fool. Fights play out on their own.</li><li>At each camp, decide who sharpens, enchants, learns, tends or scouts, then press on or turn back.</li><li>Follow the red thread. Win its three strands from their guardians, then face what waits at the Gate.</li><li>The labyrinth notices. It moves its walls, hardens against your habits, and answers big groups with armies.</li></ol></div>`,
    old
      ? `${button("restart", "New game")}${button("begin", `Continue day ${g.day}`, { cls: "main" })}`
      : button("begin", "Begin", { cls: "main" }),
    false,
  );
};
const overSheet = () => {
  const o = g.over!;
  return wrap(
    o.won ? "The way out" : "The lamps go dark",
    `<div class="stack"><p>${esc(o.text)}</p><dl><dt>Days</dt><dd>${g.day}</dd><dt>Fights won</dt><dd>${g.stats.won} of ${g.stats.fights}</dd><dt>Chambers mapped</dt><dd>${g.stats.chambers}</dd><dt>Graves</dt><dd>${g.fallen.length}</dd></dl></div>`,
    button("fresh", "Start a new game", { cls: "main" }),
  );
};
function drawSheet(keepScroll = true) {
  const box = $("sheet");
  const at = keepScroll ? (box.querySelector(".body")?.scrollTop ?? 0) : 0;
  const s = sheet;
  let html = "";
  if (s?.kind === "intro") html = introSheet();
  if (s?.kind === "send") html = sendSheet(s);
  if (s?.kind === "member") html = memberSheet(s);
  if (s?.kind === "cell") html = cellSheet(s.cell);
  if (s?.kind === "over") html = overSheet();
  if (s?.kind === "restart")
    html = wrap(
      "Start over?",
      "<p>This guild, its dead and its map will be gone. A new labyrinth gets a new history.</p>",
      `${button("close", "Keep playing")}${button("fresh", "Start a new game", { cls: "main" })}`,
    );
  if (s?.kind === "camp") {
    const p = g.parties.find((x) => x.id === s.id);
    if (p?.camp) html = campSheet(p);
  }
  if (!html) sheet = null;
  box.innerHTML = html;
  box.hidden = !html;
  const body = box.querySelector(".body");
  if (body) body.scrollTop = at;
}
function draw(keepScroll = true) {
  $("view-map").toggleAttribute("data-off", tab !== "map");
  $("view-panel").toggleAttribute("data-off", tab === "map");
  drawTop();
  drawBar();
  drawUnder();
  drawPanel();
  drawSheet(keepScroll);
  map?.show(g, picked);
  save();
}
function open(s: Sheet | null) {
  sheet = s;
  drawSheet(false);
}

// ------------------------------------------------------------ watching a fight

function watch(p: Party, then: () => void) {
  const camp = p.camp;
  if (!camp?.battle) return then();
  camp.watched = true;
  const b = camp.battle;
  $("battle").hidden = false;
  $("battle-title").innerHTML =
    `<h2>${esc(b.title)}</h2><p class="soft">${esc(p.name)} ${esc(b.place)}</p>`;
  const buttons = (ended: boolean) => {
    $("battle-buttons").innerHTML = ended
      ? button("battle-done", b.won ? "Make camp" : "Count the living", { cls: "main grow" })
      : `${[1, 2, 4].map((n) => button("speed", `${n}×`, { on: speed === n, data: { n } })).join("")}${button("battle-done", "Skip", { cls: "grow" })}`;
  };
  buttons(false);
  $("battle-line").textContent = "";
  arena ??= createBattle($("stage"));
  arena.play(
    b,
    speed,
    (text) => ($("battle-line").textContent = `${text}.`),
    () => {
      $("battle-line").textContent = b.won ? "The last of them falls." : "The party breaks.";
      buttons(true);
    },
  );
  afterBattle = then;
  redrawSpeed = () => buttons(false);
}
let afterBattle: () => void = () => {};
let redrawSpeed: () => void = () => {};

function visit(p: Party) {
  open(null);
  const show = () => {
    if (g.over) open({ kind: "over" });
    else open({ kind: "camp", id: p.id });
  };
  if (p.camp?.battle && !p.camp.watched) watch(p, show);
  else show();
}
function nextThing() {
  if (g.over) {
    const last = g.parties.find((p) => p.camp && !p.camp.watched);
    if (last) return visit(last);
    return open({ kind: "over" });
  }
  const [first] = waiting(g);
  if (first) return visit(first);
  if (
    g.parties.length === 0 &&
    idleMembers(g).length > 0 &&
    idleMembers(g).every((m) => m.health.current === m.health.max) &&
    g.day > 1 &&
    !nudged
  ) {
    nudged = true;
    toast("Everyone is rested and waiting at the hall");
  }
  nextDay(g);
  tab = window.innerWidth < 900 ? "map" : tab;
  draw();
  const news = waiting(g)[0];
  if (news) visit(news);
  else if (g.over) nextThing();
}
let nudged = false;

// ------------------------------------------------------------ taps

const partyOf = (id: string | undefined) => g.parties.find((p) => p.id === Number(id));
const startSend = (heading = "explore") =>
  open({ kind: "send", ids: [], heading, orders: "ask", pack: [] });
function chooseOnMap(text: string, done: (cell: number) => void) {
  const before = sheet;
  const from = tab;
  const finish = () => {
    choosing = null;
    tab = from;
    sheet = before;
  };
  choosing = {
    text,
    done: (cell) => {
      finish();
      done(cell);
      draw();
    },
    cancel: () => {
      finish();
      draw();
    },
  };
  sheet = null;
  tab = "map";
  draw();
}
const taps: Record<string, (d: DOMStringMap) => void> = {
  tab: (d) => {
    tab = d.tab as Tab;
    draw();
    (tab === "map" ? $("view-map") : $("view-panel")).scrollTop = 0;
  },
  next: nextThing,
  close: () => {
    const back = sheet?.kind === "member" ? (sheet.back ?? null) : null;
    picked = -1;
    sheet = back;
    draw();
  },
  begin: () => open(null),
  restart: () => open({ kind: "restart" }),
  fresh: () => {
    g = newGame(freshSeed());
    tab = "map";
    sheet = null;
    picked = -1;
    draw(false);
    toast("A new labyrinth, with a new history");
  },
  send: () => startSend(),
  "send-here": (d) => {
    picked = -1;
    startSend(`go:${d.cell}`);
  },
  "send-go": () => {
    if (sheet?.kind !== "send") return;
    const p = sendParty(g, sheet.ids, toHeading(sheet.heading), sheet.orders, sheet.pack);
    sheet = null;
    tab = "map";
    draw();
    if (p) toast(`${p.name} is ready. They leave with the next day`);
  },
  toggle: (d) => {
    if (sheet?.kind !== "send") return;
    const id = Number(d.id);
    sheet.ids = sheet.ids.includes(id) ? sheet.ids.filter((x) => x !== id) : [...sheet.ids, id];
    drawSheet();
  },
  "orders-pick": (d) => {
    if (sheet?.kind === "send") sheet.orders = d.orders as Orders;
    drawSheet();
  },
  pack: (d) => {
    if (sheet?.kind !== "send") return;
    const id = Number(d.id);
    sheet.pack = sheet.pack.includes(id) ? sheet.pack.filter((x) => x !== id) : [...sheet.pack, id];
    drawSheet();
  },
  member: (d) =>
    open({ kind: "member", id: Number(d.id), hiring: !!d.hiring, ...(sheet && { back: sheet }) }),
  hire: (d) => {
    if (hire(g, Number(d.id))) toast("Welcome to the guild");
    draw();
  },
  sure: () => {
    if (sheet?.kind === "member") sheet.sure = true;
    drawSheet();
  },
  unsure: () => {
    if (sheet?.kind === "member") sheet.sure = false;
    drawSheet();
  },
  dismiss: (d) => {
    dismiss(g, Number(d.id));
    sheet = null;
    draw();
  },
  promote: (d) => {
    promote(g, Number(d.id), d.choice as "health" | "trait");
    draw();
  },
  strip: (d) => {
    takeToStore(g, Number(d.id), d.slot as "weapon");
    draw();
  },
  sell: (d) => {
    sell(g, Number(d.id));
    draw();
  },
  buy: (d) => {
    buy(g, Number(d.id));
    draw();
  },
  job: (d) => {
    takeJob(g, Number(d.id));
    draw();
    toast("Marked on the map");
  },
  recall: (d) => {
    const p = partyOf(d.id);
    if (p) p.heading = { type: "home" };
    draw();
  },
  camp: (d) => {
    const p = partyOf(d.id);
    if (p) visit(p);
  },
  watch: (d) => {
    const p = partyOf(d.id);
    if (p) watch(p, () => open({ kind: "camp", id: p.id }));
  },
  act: (d) => {
    const p = partyOf(d.party);
    if (p) act(g, p, Number(d.id), d.action as Action);
    draw();
  },
  auto: (d) => {
    const p = partyOf(d.id);
    if (p) selfCamp(g, p);
    draw();
  },
  home: (d) => leaveCamp(d, { type: "home" }),
  onward: (d) => {
    const p = partyOf(d.id);
    if (p) leaveCamp(d, p.heading.type === "home" ? { type: "explore" } : p.heading);
  },
  "stop-choosing": () => choosing?.cancel(),
  speed: (d) => {
    speed = Number(d.n);
    arena?.speed(speed);
    redrawSpeed();
  },
  "battle-done": () => {
    arena?.stop();
    $("battle").hidden = true;
    afterBattle();
    draw(false);
  },
};
function leaveCamp(d: DOMStringMap, heading: Heading) {
  const p = partyOf(d.id);
  if (!p) return;
  breakCamp(g, p, heading);
  sheet = null;
  draw();
  const [more] = waiting(g);
  if (more) visit(more);
}
const changes: Record<string, (value: string, d: DOMStringMap) => void> = {
  orders: (v, d) => {
    const p = partyOf(d.id);
    if (p) p.orders = v as Orders;
    draw();
  },
  heading: (v) => {
    if (sheet?.kind !== "send") return;
    const s = sheet;
    if (v === "pick")
      chooseOnMap(
        "Tap the chamber they should head for. Unknown ones are fine.",
        (cell) => (s.heading = `go:${cell}`),
      );
    else {
      s.heading = v;
      drawSheet();
    }
  },
  next: (v, d) => {
    const p = partyOf(d.id);
    if (!p) return;
    if (v === "pick")
      chooseOnMap(
        "Tap the chamber they should head for. Unknown ones are fine.",
        (cell) => (p.heading = { type: "go", cell }),
      );
    else {
      p.heading = toHeading(v);
      draw();
    }
  },
  give: (v, d) => {
    if (v) giveFromStore(g, Number(d.id), Number(v));
    draw();
  },
  swap: (v, d) => {
    if (v) giveFromStore(g, Number(v), Number(d.id));
    draw();
  },
  loot: (v, d) => {
    const p = partyOf(d.party);
    if (p && v) lootTo(g, p, Number(d.id), v === "pack" ? "pack" : Number(v));
    draw();
  },
  act: (v, d) => {
    const p = partyOf(d.party);
    if (p && v) act(g, p, Number(d.id), d.action as Action, d.action === "learn" ? Number(v) : v);
    draw();
  },
};
document.addEventListener("click", (e) => {
  const el = (e.target as HTMLElement).closest<HTMLElement>("[data-act]");
  if (el) return taps[el.dataset.act!]?.(el.dataset);
  if (e.target === $("sheet") && sheet && sheet.kind !== "intro") taps.close!({});
});
document.addEventListener("change", (e) => {
  const el = (e.target as HTMLElement).closest<HTMLSelectElement>("[data-change]");
  if (el) changes[el.dataset.change!]?.(el.value, el.dataset);
});
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  if (!$("battle").hidden) taps["battle-done"]!({});
  else if (choosing) choosing.cancel();
  else if (sheet && sheet.kind !== "intro") taps.close!({});
});

// ------------------------------------------------------------ start

interface Hot {
  hot?: {
    data?: unknown;
    ready?: (start: (data: unknown) => void) => void;
    snapshot?: (get: () => unknown) => void;
  };
}
const hot = (window as unknown as { claude?: Hot }).claude?.hot;
function start(data: unknown) {
  const kept = data as GameState | undefined;
  g = kept?.version === 1 ? kept : (load() ?? newGame(freshSeed()));
  sheet = kept?.version === 1 ? null : { kind: "intro" };
  map = createMap($("map"), (cell) => {
    if (choosing) return choosing.done(cell);
    picked = cell;
    map?.show(g, picked);
    open({ kind: "cell", cell });
  });
  draw(false);
}
hot?.snapshot?.(() => g);
if (hot?.ready) hot.ready(start);
else start(hot?.data);
