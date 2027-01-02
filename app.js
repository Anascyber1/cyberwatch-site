"use strict";

const TIER_RANK = { critical: 0, high: 1, notable: 2, info: 3 };
const TIER_NAME = { critical: "Critical", high: "High", notable: "Notable", info: "Other news" };
const state = {
  data: null, tier: "critical", q: "", kevQ: "",
  view: location.hash === "#attacks" ? "attacks" : "news",
  aType: "", aSector: "", aSevere: false, aQ: "", rwQ: "",
};
const $ = (id) => document.getElementById(id);

// Feed content is untrusted: build DOM nodes with textContent only, never innerHTML.
function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === "class") node.className = v;
    else if (k === "href") { if (/^https?:\/\//i.test(v)) { node.href = v; node.target = "_blank"; node.rel = "noopener noreferrer"; } }
    else node.setAttribute(k, v);
  }
  for (const c of children.flat(Infinity)) if (c != null && c !== false) node.append(c instanceof Node ? c : String(c));
  return node;
}

/* ------------------------------------------------------------ helpers --- */

function ago(iso) {
  if (!iso) return "";
  const s = (Date.now() - new Date(iso)) / 1000;
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))} min ago`;
  if (s < 86400) { const h = Math.round(s / 3600); return `${h} hour${h > 1 ? "s" : ""} ago`; }
  const d = Math.round(s / 86400); return `${d} day${d > 1 ? "s" : ""} ago`;
}
const shortDate = (iso) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
const fmt = (n) => n >= 1e9 ? `${+(n / 1e9).toFixed(1)}B` : n >= 1e6 ? `${+(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}K` : String(n);
const fig = (n, label, hot) => el("span", { class: hot ? "hot" : null }, el("b", {}, n), label);
const cap = (t) => t.replace(/^./, (m) => m.toUpperCase());
const joinAnd = (l) => l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} and ${l[l.length - 1]}`;
const meta = (s) => [s.source, ago(s.published)].filter(Boolean).join(" · ");

function plateText(s) {
  if (s.is_attack && s.attack_types?.length) return s.attack_types[0];
  if (s.kev_cves?.length) return "Exploited vulnerability";
  const r = (s.reasons || []).find((x) => !/^Reported by|^CVE in/.test(x));
  return r || "Security advisory";
}

function picture(s) {
  const wrap = el("a", { class: "pic", href: s.url, "aria-hidden": "true", tabindex: "-1" });
  const plate = () => el("div", { class: `plate ${s.tier}` }, el("b", {}, plateText(s)), el("small", {}, s.source));
  if (s.image && /^https:\/\//.test(s.image)) {
    const img = el("img", { src: s.image, alt: "", loading: "lazy", decoding: "async", referrerpolicy: "no-referrer" });
    img.addEventListener("error", () => img.replaceWith(plate()), { once: true });
    wrap.append(img);
  } else wrap.append(plate());
  return wrap;
}

function alsoLine(s) {
  if (!s.also?.length) return null;
  return el("p", { class: "also" }, "Also reported by ",
    s.also.map((a, i) => [i ? ", " : "", el("a", { href: a.url, title: a.title }, a.source)]));
}

function whyLine(s, compact) {
  const reasons = s.reasons.filter((r) => r !== "CVE in CISA KEV catalog" && r !== "CISA KEV / CISA warning" && !/^Reported by/.test(r));
  const kev = s.kev_cves.slice(0, compact ? 1 : 3);
  const others = compact ? [] : s.cves.filter((c) => !s.kev_cves.includes(c)).slice(0, 3);
  const shown = reasons.slice(0, compact ? 2 : 4);
  if (!shown.length && !kev.length && !others.length) return null;
  return el("p", { class: "why" },
    kev.map((c) => [el("span", { class: "kevtag", title: "In CISA's Known Exploited Vulnerabilities catalog" }, "KEV"), el("span", { class: "cve" }, c), " "]),
    others.map((c) => [el("span", { class: "cve" }, c), " "]),
    shown.length ? el("em", {}, shown.join(" · ")) : null);
}

function factsLine(s) {
  return el("div", { class: "facts" },
    s.attack_types.map((t) => el("span", {}, t)),
    s.sectors.length ? el("span", {}, s.sectors.join(", ")) : null,
    s.actors.length ? el("span", {}, `Attributed to ${joinAnd(s.actors)}`) : null,
    s.affected_label ? el("span", { class: "impact" }, `${s.affected_label} affected`) : null);
}

const details = (s, kind, compact) => kind === "attacks" ? factsLine(s) : whyLine(s, compact);

/* ------------------------------------------------------------ layouts --- */

function heroBlock(s, kind) {
  return el("article", { class: "hero" },
    picture(s),
    el("div", {},
      el("div", {}, el("span", { class: `label ${s.tier}` }, TIER_NAME[s.tier]), el("span", { class: "meta" }, meta(s))),
      el("h3", {}, el("a", { href: s.url }, s.title)),
      s.summary ? el("p", { class: "dek" }, s.summary) : null,
      details(s, kind),
      alsoLine(s)));
}

const card = (s, kind) => el("article", { class: "card" },
  picture(s),
  el("h3", {}, el("a", { href: s.url }, s.title)),
  s.summary ? el("p", { class: "dek" }, s.summary) : null,
  details(s, kind, true),
  el("p", { class: "meta" }, meta(s), s.also?.length ? ` · ${s.also.length + 1} outlets` : ""));

const row = (s, kind) => el("article", { class: "row" },
  picture(s),
  el("div", {},
    el("h3", {}, el("a", { href: s.url }, s.title)),
    s.summary ? el("p", { class: "dek" }, s.summary) : null,
    el("p", { class: "meta" }, meta(s))));

const brief = (s) => el("li", {},
  el("h3", {}, el("a", { href: s.url }, s.title)),
  el("span", { class: "meta" }, meta(s)));

function frontPage(list, kind, heroId, mainId, emptyText) {
  if (!list.length) {
    $(heroId).replaceChildren();
    $(mainId).replaceChildren(el("p", { class: "empty" }, emptyText));
    return;
  }
  $(heroId).replaceChildren(heroBlock(list[0], kind));
  const rest = list.slice(1);
  const out = [];
  for (const tier of ["critical", "high", "notable", "info"]) {
    const items = rest.filter((s) => s.tier === tier);
    if (!items.length) continue;
    out.push(el("div", { class: `section-head ${tier}` },
      el("h2", {}, TIER_NAME[tier]), el("span", { class: "count" }, `${items.length} ${items.length === 1 ? "story" : "stories"}`)));
    if (tier === "critical" || tier === "high") out.push(el("div", { class: "grid" }, items.map((s) => card(s, kind))));
    else if (tier === "notable") out.push(el("div", { class: "rows" }, items.map((s) => row(s, kind))));
    else out.push(el("ul", { class: "brief" }, items.map(brief)));
  }
  $(mainId).replaceChildren(...out);
}

/* ------------------------------------------------------------- news --- */

function matches(story, q) {
  if (!q) return true;
  const hay = [story.title, story.summary, story.source, ...(story.cves || []), ...(story.reasons || [])].join(" ").toLowerCase();
  return q.toLowerCase().split(/\s+/).every((w) => hay.includes(w));
}

function renderStats(d) {
  const count = (t) => d.stories.filter((s) => s.tier === t).length;
  const exploited = d.stories.filter((s) => s.reasons.includes("Actively exploited") || s.kev_cves.length).length;
  $("stats").replaceChildren(
    fig(count("critical"), "critical", true),
    fig(count("high"), "high"),
    fig(exploited, "exploited in the wild"),
    fig(d.kev.length, "new on CISA's exploited list"),
    fig(d.kev.filter((k) => k.ransomware).length, "used by ransomware"),
  );
}

function renderStories() {
  const max = state.tier === "all" ? 3 : TIER_RANK[state.tier];
  const list = state.data.stories.filter((s) => TIER_RANK[s.tier] <= max && matches(s, state.q));
  frontPage(list, "news", "news-hero", "stories", "Nothing matches. Try a wider filter or clear the search.");
}

function renderKev() {
  const q = state.kevQ.toLowerCase();
  const today = new Date().toISOString().slice(0, 10);
  const list = state.data.kev.filter((k) => !q || `${k.cve} ${k.vendor} ${k.product} ${k.name}`.toLowerCase().includes(q));
  $("kev").replaceChildren(...(list.length ? list.map((k) => el("li", {},
    el("span", { class: "when" }, shortDate(k.added)),
    el("div", {},
      el("b", {}, k.product.toLowerCase().startsWith(k.vendor.toLowerCase()) ? k.product : `${k.vendor} ${k.product}`),
      el("span", { class: "sub" }, el("span", { class: "cve" }, el("a", { href: k.url }, k.cve)), ` · ${k.name}`),
      el("span", { class: "sub" },
        el("span", { class: k.due && k.due < today ? "late" : null }, `Fix due ${k.due ? shortDate(k.due) : "n/a"}`),
        k.ransomware ? [" · ", el("span", { class: "flag" }, "RANSOMWARE")] : null)),
  )) : [el("li", { class: "empty" }, "No matches")]));
}

/* ------------------------------------------------------- cyberattacks --- */

const attacksOf = (d) => d.stories.filter((s) => s.is_attack);

function renderAttackStats(d) {
  const live = attacksOf(d).filter((s) => !s.attack_types.includes("Law enforcement / legal"));
  const affected = live.reduce((sum, s) => sum + (s.affected || 0), 0);
  const infra = live.filter((s) => s.sectors.some((x) => x === "Healthcare" || x === "Critical infrastructure")).length;
  const rw = d.ransomware || {};
  $("stats").replaceChildren(
    fig(live.length, `attacks in ${d.max_age_days} days`),
    fig(live.filter((s) => s.tier === "critical" || s.tier === "high").length, "serious", true),
    fig(live.filter((s) => s.attack_types.includes("Data breach")).length, "data breaches"),
    fig(infra, "on hospitals & infrastructure"),
    fig(affected ? fmt(affected) : "—", "people or records exposed"),
    fig((rw.claims || []).length, "ransomware claims this week"),
  );
}

function tally(list, key) {
  const m = new Map();
  for (const s of list) for (const v of s[key] || []) m.set(v, (m.get(v) || 0) + 1);
  return [...m.entries()].sort((x, y) => y[1] - x[1]);
}

function fillSelect(id, values, label) {
  const sel = $(id), cur = sel.value;
  sel.replaceChildren(el("option", { value: "" }, label), ...values.map(([v, n]) => el("option", { value: v }, `${v} (${n})`)));
  sel.value = values.some(([v]) => v === cur) ? cur : "";
}

function renderAttacks() {
  const all = attacksOf(state.data);
  fillSelect("attack-type", tally(all, "attack_types"), "All attack types");
  fillSelect("attack-sector", tally(all, "sectors"), "All sectors");
  const q = state.aQ.toLowerCase();
  const list = all.filter((s) =>
    (!state.aType || s.attack_types.includes(state.aType)) &&
    (!state.aSector || s.sectors.includes(state.aSector)) &&
    (!state.aSevere || s.tier === "critical" || s.tier === "high") &&
    (!q || [s.title, s.summary, s.source, ...s.attack_types, ...s.sectors, ...s.actors].join(" ").toLowerCase().includes(q)));
  frontPage(list, "attacks", "attacks-hero", "attacks", "No attacks match these filters.");
}

function tallyList(id, rows) {
  const max = Math.max(1, ...rows.map((r) => r[1]));
  $(id).replaceChildren(...rows.map(([name, n]) => el("li", {},
    el("span", { class: "name", title: name }, name),
    el("span", { class: "bar" }, Object.assign(el("i"), { style: `width:${Math.max(3, (100 * n) / max)}%` })),
    el("span", { class: "n" }, n))));
}

function renderRansomware() {
  const rw = state.data.ransomware || {};
  $("rw-window").textContent = `last ${rw.window_days || 7} days`;
  tallyList("rw-groups", rw.top_groups || []);
  $("rw-sectors-wrap").hidden = !(rw.top_sectors || []).length;
  tallyList("rw-sectors", rw.top_sectors || []);
  const q = state.rwQ.toLowerCase();
  // Some gangs post placeholders like "Company #414" — count them, but don't flood the list.
  const unnamed = (c) => /^(company|victim|target|client)\s*#?\s*\d+$/i.test(c.victim.trim());
  const matched = (rw.claims || []).filter((c) => !q || `${c.victim} ${c.group} ${c.country} ${c.sector}`.toLowerCase().includes(q));
  const claims = matched.filter((c) => !unnamed(c));
  const hidden = matched.length - claims.length;
  const note = hidden ? el("li", { class: "sub" }, el("span", {}), el("span", { class: "sub" },
    `${hidden} unnamed victim${hidden > 1 ? "s" : ""} (posted as "Company #…") not listed`)) : null;
  $("rw-claims").replaceChildren(...(claims.length ? [note, ...claims.slice(0, 150).map((c) => el("li", {},
    el("span", { class: "when" }, shortDate(c.discovered)),
    el("div", {},
      el("b", {}, c.url ? el("a", { href: c.url }, c.victim) : c.victim),
      el("span", { class: "sub" }, [c.group, c.country, c.sector !== "Unknown" ? c.sector : null].filter(Boolean).join(" · "))),
  ))].filter(Boolean) : [el("li", { class: "empty" }, "No claims available")]));
}

/* -------------------------------------------------------------- shell --- */

function renderSources(d) {
  $("sources").replaceChildren(el("span", {}, "Sources: ", d.sources.map((s, i) => [
    i ? ", " : "",
    s.ok ? `${s.source} (${s.count})` : el("span", { class: "bad", title: s.error || "" }, `${s.source} (unavailable)`),
  ]), "."));
}

function setView(view) {
  state.view = view;
  history.replaceState(null, "", view === "attacks" ? "#attacks" : location.pathname);
  for (const a of $("views").children) a.classList.toggle("active", a.dataset.view === view);
  $("view-news").hidden = view !== "news";
  $("view-attacks").hidden = view !== "attacks";
  if (state.data) render();
}

// On a static host (GitHub Pages) there is no /api: hide the Refresh button.
state.live = null;
async function detectServer() {
  try { state.live = (await fetch("api/status", { cache: "no-store" })).ok; } catch { state.live = false; }
  $("refresh").hidden = !state.live;
  if (state.data) render();
}

function render() {
  const d = state.data;
  $("updated").textContent = `Updated ${new Date(d.generated).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })} · ${ago(d.generated)}`
    + (state.live === false ? " · refreshes hourly" : "");
  const hot = attacksOf(d).filter((s) => s.tier === "critical" || s.tier === "high").length;
  $("attack-count").textContent = hot || "";
  renderSources(d);
  if (state.view === "attacks") { renderAttackStats(d); renderAttacks(); renderRansomware(); }
  else { renderStats(d); renderStories(); renderKev(); }
}

async function load() {
  try {
    const r = await fetch(`data.json?t=${Date.now()}`);
    if (!r.ok) throw new Error(r.status);
    state.data = await r.json();
    render();
  } catch {
    $("updated").textContent = "Waiting for the first scrape to finish…";
    setTimeout(load, 5000);
  }
}

$("today").textContent = new Date().toLocaleDateString(undefined, { weekday: "long", year: "numeric", month: "long", day: "numeric" });

$("tabs").addEventListener("click", (e) => {
  const b = e.target.closest("button"); if (!b) return;
  state.tier = b.dataset.tier;
  for (const x of $("tabs").querySelectorAll("button")) x.classList.toggle("active", x === b);
  renderStories();
});
$("search").addEventListener("input", (e) => { state.q = e.target.value.trim(); renderStories(); });
$("kev-search").addEventListener("input", (e) => { state.kevQ = e.target.value.trim(); renderKev(); });
$("views").addEventListener("click", (e) => {
  const a = e.target.closest("a"); if (!a) return;
  e.preventDefault(); setView(a.dataset.view);
});
$("attack-type").addEventListener("change", (e) => { state.aType = e.target.value; renderAttacks(); });
$("attack-sector").addEventListener("change", (e) => { state.aSector = e.target.value; renderAttacks(); });
$("attack-severe").addEventListener("change", (e) => { state.aSevere = e.target.checked; renderAttacks(); });
$("attack-search").addEventListener("input", (e) => { state.aQ = e.target.value.trim(); renderAttacks(); });
$("rw-search").addEventListener("input", (e) => { state.rwQ = e.target.value.trim(); renderRansomware(); });

$("refresh").addEventListener("click", async () => {
  const btn = $("refresh");
  btn.disabled = true; btn.textContent = "Checking sources…";
  try {
    const r = await fetch("api/refresh", { method: "POST" });
    if (r.status === 429) { btn.textContent = "Already up to date"; return; }
    for (let i = 0; i < 90; i++) {
      await new Promise((ok) => setTimeout(ok, 2000));
      const s = await (await fetch("api/status")).json();
      if (!s.running) break;
    }
    await load();
    btn.textContent = "Updated";
  } catch {
    btn.textContent = "Server not running";
  } finally {
    setTimeout(() => { btn.disabled = false; btn.textContent = "Refresh"; }, 2500);
  }
});

setView(state.view);
detectServer();
load();
setInterval(load, 5 * 60 * 1000);
