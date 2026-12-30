// Admin, manager and waiter dashboards. The server decides what each login may see and do.
"use strict";
const $ = id => document.getElementById(id), app = $("app"), box = $("box");
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const rs = n => "₹" + Math.round(n).toLocaleString("en-IN"), sum = (a, f) => a.reduce((s, x) => s + f(x), 0), MIN = 60000;
const STATUS = { new: "New", preparing: "Preparing", ready: "Ready", served: "Served" }, FLOW = Object.keys(STATUS), NEXT = { new: "Start preparing", preparing: "Mark ready", ready: "Mark served" };
const KIND = { deal: "Deal", session: "Jamming session", offer: "Offer" };
const VIEWS = { waiter: ["orders", "tables"], manager: ["today", "orders", "tables", "menu", "feedback", "offers"], admin: ["today", "orders", "tables", "menu", "feedback", "offers", "staff", "qr", "settings"] };
const NAMES = { today: "Today", orders: "Orders", tables: "Tables", menu: "Menu", feedback: "Feedback", offers: "Offers", staff: "Staff", qr: "Table QR codes", settings: "Settings" };
let S = null, view = location.hash.slice(1), all = false, sound = false, stream = null, skew = 0, known = null;

async function api(url, body) {
  let r; try { r = await fetch(url, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}); } catch { throw new Error("No connection to the server."); }
  const out = await r.json().catch(() => ({})); if (!r.ok) { if (r.status === 401 && S) { S = null; stream?.close(); box.close(); login(); } throw new Error(out.error || "Something went wrong."); } return out;
}
let tt; const toast = s => { $("toast").textContent = s; $("toast").classList.add("on"); clearTimeout(tt); tt = setTimeout(() => $("toast").classList.remove("on"), 3200); };
const act = async (url, body, said) => { try { await api(url, body); if (said) toast(said); await load(); return true; } catch (e) { toast(e.message); load().catch(() => {}); return false; } };
const now = () => Date.now() + skew, ago = t => { const m = Math.max(0, Math.floor((now() - t) / MIN)); return m < 1 ? "Just now" : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`; };
const when = t => new Date(t).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }), day = d => new Date(d + "T12:00").toLocaleDateString("en-IN", { day: "numeric", month: "long" });
const boss = () => S.me.role !== "waiter", admin = () => S.me.role === "admin", nameOf = i => S.staff.find(s => s.id === i)?.name || "No waiter", myTable = t => boss() || all || S.assigned[t] === S.me.id;
const openOrders = () => S.orders.filter(o => FLOW.includes(o.status)), wa = (phone, text) => `https://wa.me/${phone}?text=${encodeURIComponent(text)}`, sample = x => x.sample ? ' <span class="tag">sample</span>' : "";

/* ---------- sign in ---------- */
async function login() {
  let staff = []; try { staff = (await api("/api/staff-names")).staff; } catch (e) { app.innerHTML = `<div class="login"><p class="bad">${esc(e.message)}</p></div>`; return setTimeout(start, 4000); }
  app.innerHTML = `<div class="login"><form><img src="/images/ooveva-logo.svg" alt="Ooveva"><h1>Staff sign in</h1><label>Name<select name="id">${staff.map(s => `<option value="${esc(s.id)}">${esc(s.name)}${s.name.toLowerCase().startsWith(s.role) ? "" : `, ${esc(s.role)}`}</option>`).join("")}</select></label><label>Six-digit PIN<input name="pin" type="password" inputmode="numeric" maxlength="6" autocomplete="off" required></label><p class="bad" role="alert"></p><button class="btn main">Sign in</button></form></div>`;
  app.querySelector("form").onsubmit = async e => { e.preventDefault(); const f = e.target; try { await api("/api/login", { id: f.id.value ?? f.elements.id.value, pin: f.pin.value }); start(); } catch (x) { f.querySelector(".bad").textContent = x.message; f.pin.value = ""; f.pin.focus(); } };
}
async function load() {
  const d = await api("/api/state"); skew = d.now - Date.now(); S = d; if (!VIEWS[S.me.role].includes(view)) view = VIEWS[S.me.role][0];
  const ids = new Set([...openOrders().filter(o => o.status === "new" && myTable(o.table)), ...S.calls.filter(c => myTable(c.table))].map(x => x.id)); if (known && [...ids].some(i => !known.has(i))) ping(); known = ids; draw();
}
async function start() {
  try { await load(); } catch { if (!S) return login(); }
  stream?.close(); stream = new EventSource("/api/live"); let t; stream.onmessage = () => { clearTimeout(t); t = setTimeout(() => load().catch(() => {}), 60); };
}
let audio; function ping() { if (!sound) return; try { audio ||= new AudioContext(); [0, .18].forEach((d, i) => { const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + d; o.frequency.value = i ? 1175 : 880; g.gain.setValueAtTime(.18, t); g.gain.exponentialRampToValueAtTime(.001, t + .3); o.connect(g).connect(audio.destination); o.start(t); o.stop(t + .3); }); } catch {} }

/* ---------- frame ---------- */
function draw() {
  const counts = { orders: openOrders().filter(o => ["new", "ready"].includes(o.status) && myTable(o.table)).length + S.calls.filter(c => myTable(c.table)).length, feedback: S.feedback?.filter(f => !f.done).length };
  const key = document.activeElement?.dataset?.f, y = scrollY, nx = app.querySelector("nav")?.scrollLeft || 0, openTable = app.querySelector("details")?.open;
  document.title = (counts.orders ? `(${counts.orders}) ` : "") + "Ooveva staff";
  app.innerHTML = `<div class="frame"><aside class="side"><div class="brand">Ooveva</div><div class="role">${esc(S.me.name)}${S.me.name.toLowerCase().startsWith(S.me.role) ? "" : `, ${esc(S.me.role)}`}</div><nav aria-label="Dashboard">${VIEWS[S.me.role].map(v => `<button type="button" data-f="v-${v}" data-view="${v}"${v === view ? ' aria-current="page"' : ""}>${NAMES[v]}${counts[v] ? `<b class="n">${counts[v]}</b>` : ""}</button>`).join("")}</nav><div class="out"><button type="button" data-f="sound" data-do="sound" aria-pressed="${sound}">Sound ${sound ? "on" : "off"}</button><button type="button" data-f="out" data-do="logout">Sign out</button></div></aside><main>${PAGE[view]()}</main></div>`;
  const nav = app.querySelector("nav"); nav.scrollLeft = nx; if (openTable) { const d = app.querySelector("details"); if (d) d.open = true; }
  if (key) app.querySelector(`[data-f="${CSS.escape(key)}"]`)?.focus({ preventScroll: true }); scrollTo(0, y);
}
const head = (title, extra = "") => `<div class="head noprint"><h1>${title}</h1><div class="acts">${extra}</div></div>`;
const btn = (label, what, idv = "", cls = "") => `<button class="btn ${cls}" type="button" data-f="${esc(what + idv)}" data-do="${what}" data-id="${esc(idv)}">${label}</button>`;

/* ---------- pages ---------- */
const ticket = o => { const late = { new: 5, preparing: 20, ready: 5 }[o.status], since = o.times[o.status], slow = late && now() - since > late * MIN, i = FLOW.indexOf(o.status);
  return `<article class="ticket"><header><strong>Table ${o.table}</strong><span class="${slow ? "late" : "sub"}">${ago(since)}</span></header><div class="sub">Order ${o.no}${boss() ? `, ${esc(nameOf(S.assigned[o.table]))}` : ""}${sample(o)}</div><ul>${o.items.map(x => `<li><b>${x.qty}</b><span>${esc(x.name)}</span></li>`).join("")}</ul>${o.note ? `<p class="note">${esc(o.note)}</p>` : ""}${NEXT[o.status] ? `<button class="btn main" type="button" data-f="n-${o.id}" data-do="status" data-id="${o.id}" data-to="${FLOW[i + 1]}">${NEXT[o.status]}</button>` : `<p class="sub">Bill ${rs(o.total)}</p>`}<footer>${i ? `<button class="plain" type="button" data-f="b-${o.id}" data-do="status" data-id="${o.id}" data-to="${FLOW[i - 1]}">Undo</button>` : "<span></span>"}${boss() && i < 3 ? `<button class="plain" type="button" data-f="c-${o.id}" data-do="cancel" data-id="${o.id}">Cancel order</button>` : ""}</footer></article>`; };
const stateOf = t => { const L = openOrders().filter(o => o.table === t), calls = S.calls.filter(c => c.table === t); return calls.length ? ["new", calls.some(c => c.kind === "bill") ? "Wants bill" : "Calling"] : L.some(o => o.status === "new") ? ["new", "New order"] : L.some(o => o.status === "ready") ? ["ready", "Food ready"] : L.some(o => o.status === "preparing") ? ["preparing", "Preparing"] : L.length ? ["served", "Served"] : ["", "Free"]; };
const PAGE = {
  orders() {
    const L = openOrders().filter(o => myTable(o.table)).sort((a, b) => a.at - b.at), calls = S.calls.filter(c => myTable(c.table));
    return head("Orders", boss() ? "" : `<div class="seg" role="group" aria-label="Which tables"><button type="button" data-f="mine" data-do="mine" aria-pressed="${!all}">My tables</button><button type="button" data-f="all" data-do="all" aria-pressed="${all}">All tables</button></div>`)
      + (calls.length ? `<div class="calls">${calls.map(c => `<div class="call"><div><b>Table ${c.table} ${c.kind === "bill" ? "wants the bill" : "is calling"}</b><small>${ago(c.at)}</small></div>${btn("Done", "call", c.id)}</div>`).join("")}</div>` : "")
      + `<div class="cols">${FLOW.map(s => { const X = L.filter(o => o.status === s); return `<section class="s-${s}"><h2><span>${STATUS[s]}</span><span>${X.length}</span></h2>${X.map(ticket).join("") || '<p class="empty">Nothing here.</p>'}</section>`; }).join("")}</div>`;
  },
  tables() {
    const T = Array.from({ length: S.tables }, (_, i) => i + 1).filter(myTable);
    return head("Tables", boss() ? btn("Assign waiters", "assign") : `<div class="seg" role="group" aria-label="Which tables"><button type="button" data-f="mine" data-do="mine" aria-pressed="${!all}">My tables</button><button type="button" data-f="all" data-do="all" aria-pressed="${all}">All tables</button></div>`)
      + `<div class="key"><span class="s-new">Needs attention</span><span class="s-preparing">Preparing</span><span class="s-ready">Food ready</span><span class="s-served">Served, bill open</span><span>Free</span></div><div class="floor">${T.map(t => { const [s, l] = stateOf(t); return `<button type="button" class="${s ? "s-" + s : ""}" data-f="t-${t}" data-do="table" data-id="${t}" aria-label="Table ${t}, ${l}"><strong>${t}</strong><em>${l}</em><small>${esc(nameOf(S.assigned[t]))}</small></button>`; }).join("") || '<p class="empty">No tables are assigned to you yet.</p>'}</div>`;
  },
  today() {
    const made = S.orders.filter(o => o.status !== "cancelled"), paid = made.filter(o => o.status === "paid"), sales = sum(paid, o => o.total - o.discount), midnight = new Date(now()).setHours(0, 0, 0, 0), fb = S.feedback.filter(f => f.at >= midnight), dishes = {};
    for (const o of made) for (const i of o.items) dishes[i.name] = (dishes[i.name] || 0) + i.qty;
    const top = Object.entries(dishes).sort((a, b) => b[1] - a[1]).slice(0, 6), hrs = made.map(o => new Date(o.at).getHours()), a = Math.min(10, ...hrs), b = Math.max(21, ...hrs), H = Array.from({ length: b - a + 1 }, (_, i) => ({ h: a + i, n: hrs.filter(h => h === a + i).length })), max = Math.max(1, ...H.map(x => x.n)), hour = h => `${h % 12 || 12} ${h < 12 ? "am" : "pm"}`;
    const anySample = made.some(o => o.sample) || fb.some(f => f.sample);
    return head("Today", anySample ? '<span class="tag">Includes sample data</span>' : "") + `<div class="nums"><div><b>${rs(sales)}</b>Paid</div><div><b>${rs(sum(openOrders(), o => o.total))}</b>Still to pay</div><div><b>${made.length}</b>Orders</div><div><b>${made.length ? rs(sum(made, o => o.total) / made.length) : "–"}</b>Average order</div><div><b>${fb.length ? (sum(fb, f => (f.food + f.service) / 2) / fb.length).toFixed(1) : "–"}</b>Rating out of 5</div></div>
    <div class="two"><section class="panel"><h2>Orders by hour</h2>${made.length ? `<div class="chart">${H.map(x => `<div tabindex="0" data-f="h${x.h}" aria-label="${hour(x.h)}, ${x.n} orders"><i style="height:${x.n / max * 178}px"></i>${x.n === max ? `<span class="top" style="bottom:${x.n / max * 178 + 3}px">${x.n}</span>` : ""}<span class="tip">${hour(x.h)}: ${x.n} order${x.n === 1 ? "" : "s"}</span></div>`).join("")}</div><div class="hours" aria-hidden="true">${H.map((x, i) => `<span>${i % 2 ? "" : hour(x.h)}</span>`).join("")}</div><details><summary>Show as a table</summary><table><tr><th>Hour</th><th>Orders</th></tr>${H.map(x => `<tr><td>${hour(x.h)}</td><td>${x.n}</td></tr>`).join("")}</table></details>` : '<p class="empty">No orders yet today.</p>'}</section>
    <section class="panel"><h2>Most ordered</h2><ol class="rank">${top.map(([n, c]) => `<li><span>${esc(n)}</span><b>${c}</b></li>`).join("") || '<p class="empty">No orders yet today.</p>'}</ol></section></div>`;
  },
  menu() {
    return head("Menu", admin() ? btn("Add a dish", "dish", "", "main") : "") + [...new Set(S.menu.map(m => m.category))].map(c => `<section class="panel"><h2>${esc(c)}</h2><ul class="list">${S.menu.filter(m => m.category === c).map(m => `<li><div class="dish">${m.photo || m.onSite ? `<img src="${esc(m.photo || `/dish/${m.id}`)}" alt="">` : `<i aria-hidden="true">${esc(m.name[0])}</i>`}<div><h3>${esc(m.name)}</h3><p class="sub">${rs(m.price)}${m.sample ? ' <span class="tag">sample price</span>' : ""}${m.available ? "" : ' <b class="bad">Sold out</b>'}</p></div></div><div class="acts">${btn(m.available ? "Mark sold out" : "Back on menu", "available", m.id)}${admin() ? btn("Edit", "dish", m.id) : ""}</div></li>`).join("")}</ul></section>`).join("");
  },
  feedback() {
    const L = [...S.feedback].sort((a, b) => a.done - b.done || b.at - a.at), n = L.filter(f => !f.done).length;
    return head("Feedback") + (n ? `<p class="warn">${n === 1 ? "One guest rated" : `${n} guests rated`} something 3 or lower and ${n === 1 ? "needs" : "need"} a follow-up.</p>` : "") + `<section class="panel"><ul class="list">${L.map(f => `<li><div><h3>${esc(f.name || "Guest")}, table ${f.table}${sample(f)}${f.done ? "" : ' <span class="tag" style="color:var(--red)">needs follow-up</span>'}</h3><p>Food ${f.food}/5, service ${f.service}/5</p>${f.comment ? `<p>“${esc(f.comment)}”</p>` : ""}<p class="sub">${when(f.at)}, order ${f.order}</p></div><div class="acts">${f.phone ? `<a class="btn" target="_blank" rel="noopener" href="${esc(wa(f.phone, f.done ? `Hello${f.name ? " " + f.name : ""}, thank you for your feedback about Ooveva. We hope to see you again soon.` : `Hello${f.name ? " " + f.name : ""}, thank you for telling us about your visit to Ooveva. We are sorry it was not better. Could you tell us a little more so we can put it right?`))}">Reply on WhatsApp</a>` : ""}${btn(f.done ? "Reopen" : "Mark as done", "fdone", f.id)}</div></li>`).join("") || '<p class="empty">Feedback appears here as soon as a guest sends it.</p>'}</ul></section>`;
  },
  offers() {
    const today = new Date(now()).toLocaleDateString("en-CA");
    return head("Offers", btn("New offer", "offer", "", "main")) + `<section class="panel"><h2>Deals, offers and jamming sessions</h2><ul class="list">${[...S.offers].reverse().map(o => { const over = o.ends && o.ends < today; return `<li><div><h3>${esc(o.title)}</h3><p>${esc(o.text)}</p><p class="sub">${KIND[o.kind]}, ${over ? "ended" : o.live ? "showing on the website" : "not on the website"}${o.ends && !over ? `, until ${day(o.ends)}` : ""}</p></div><div class="acts">${btn("Send on WhatsApp", "send", o.id, "main")}${btn("Edit", "offer", o.id)}</div></li>`; }).join("") || '<p class="empty">Nothing yet. Add a deal or the next jamming session.</p>'}</ul></section>
    <section class="panel"><h2>Guests who asked for offers</h2><ul class="list">${S.customers.map(c => `<li><div><h3>${esc(c.name || "Guest")}</h3><p class="sub">+${esc(c.phone)}, agreed ${when(c.agreed)}</p></div><div class="acts">${btn("Remove", "unsub", c.id, "risk")}</div></li>`).join("") || '<p class="empty">Guests who tick the offers box in the feedback form appear here.</p>'}</ul></section>`;
  },
  staff() { return head("Staff", btn("Add staff", "person", "", "main")) + `<section class="panel"><ul class="list">${S.staff.map(s => { const n = Object.values(S.assigned).filter(x => x === s.id).length; return `<li><div><h3>${esc(s.name)}</h3><p class="sub">${esc(s.role[0].toUpperCase() + s.role.slice(1))}${s.role === "waiter" ? `, ${n} table${n === 1 ? "" : "s"}` : ""}</p></div><div class="acts">${btn("Edit", "person", s.id)}</div></li>`; }).join("")}</ul></section>`; },
  qr() {
    return head("Table QR codes", btn("Print all", "print", "", "main")) + `<p class="noprint" style="margin-bottom:18px">These open <b>${esc(S.base)}</b>. ${S.settings.baseUrl ? "" : "That address works for phones on the same Wi-Fi as this computer, and can change if the Wi-Fi changes. Print again after the site has its real address."}</p><div class="qrs">${Object.entries(S.keys).map(([t, k]) => `<article class="qr"><img src="/images/ooveva-logo.svg" alt=""><p>Scan to order</p>${qrSVG(`${S.base}/t/${t}-${k}`, `QR code for table ${t}`)}<strong>Table ${t}</strong><a href="/t/${t}-${k}" target="_blank">Open as a guest</a></article>`).join("")}</div>`;
  },
  settings() {
    const s = S.settings, row = (a, b) => `<li><div><h3>${a}</h3><p class="sub">${b}</p></div></li>`;
    return head("Settings", btn("Edit settings", "settings", "", "main")) + (s.whatsapp ? "" : '<p class="warn">Add the cafe’s WhatsApp number so guest feedback goes straight to it. Until then, guests choose who to send it to.</p>') + `<section class="panel"><ul class="list">${row("Cafe WhatsApp", s.whatsapp ? "+" + esc(s.whatsapp) : "Not set")}${row("Tables", s.tables)}${row("Feedback form opens", s.feedbackDelay ? `${s.feedbackDelay} minutes after the food is served` : "As soon as the food is served")}${row("Website address in QR codes", esc(s.baseUrl) || `Automatic: ${esc(S.base)}`)}</ul></section><section class="panel"><h2>Clear data</h2><p class="sub" style="margin-bottom:14px">The menu, staff and settings are kept.</p><div class="acts">${btn("Remove sample data", "clear", "samples")}${btn("Remove all orders, feedback and guests", "clear", "activity", "risk")}</div></section>`;
  }
};

/* ---------- pop-ups ---------- */
function pop(title, html, onSubmit) {
  box.innerHTML = `<form novalidate><header class="t"><h2>${title}</h2><button class="plain" type="button" data-shut>Close</button></header><div class="in">${html}<p class="bad" role="alert"></p></div></form>`;
  const f = box.querySelector("form"); box.querySelector("[data-shut]").onclick = () => box.close();
  f.onsubmit = async e => { e.preventDefault(); if (!onSubmit) return; const b = f.querySelector(".main"); if (b) b.disabled = true; try { await onSubmit(f.elements, e.submitter); box.close(); await load(); } catch (x) { f.querySelector(".bad").textContent = x.message; if (b) b.disabled = false; } };
  if (!box.open) box.showModal(); return f;
}
const sure = (title, words, yes, go) => pop(title, `<p>${words}</p><div class="acts"><button class="btn main">${yes}</button></div>`, go);
const POP = {
  table(t) {
    t = +t; const L = openOrders().filter(o => o.table === t), due = sum(L, o => o.total), ready = L.length && L.every(o => o.status === "served");
    const f = pop(`Table ${t}`, `<p class="sub">${esc(nameOf(S.assigned[t]))}</p>${L.map(o => `<div><h3>Order ${o.no}, ${STATUS[o.status].toLowerCase()}</h3>${o.items.map(i => `<p>${i.qty} × ${esc(i.name)} <span class="sub">${rs(i.price * i.qty)}</span></p>`).join("")}</div>`).join("") || "<p>No open orders.</p>"}${L.length ? `<p class="bill"><span>Bill</span><span id="due">${rs(due)}</span></p>` : ""}${ready && boss() ? `<div class="pair"><label>Discount in ₹<input name="discount" type="number" min="0" max="${due}" value="0" inputmode="numeric"></label><label>Paid by<select name="method"><option value="upi">UPI</option><option value="cash">Cash</option><option value="card">Card</option></select></label></div><button class="btn main">Record payment</button>` : L.length ? `<p class="sub">${ready ? "A manager records the payment." : "Payment can be recorded once every order is served."}</p>` : ""}`,
      ready && boss() ? async e => { await api("/api/pay", { table: t, due, discount: Math.round(+e.discount.value || 0), method: e.method.value }); toast(`Table ${t} is paid`); } : null);
    if (f.elements.discount) f.elements.discount.oninput = e => { $("due").textContent = rs(Math.max(0, due - (+e.target.value || 0))); };
  },
  assign() { pop("Assign waiters", `<label>Waiter<select name="staff">${S.staff.filter(s => s.role === "waiter").map(s => `<option value="${esc(s.id)}">${esc(s.name)}</option>`).join("")}</select></label><div class="pair"><label>From table<input name="from" type="number" min="1" max="${S.tables}" value="1"></label><label>To table<input name="to" type="number" min="1" max="${S.tables}" value="${Math.min(13, S.tables)}"></label></div><button class="btn main">Assign</button>`, async e => { await api("/api/assign", { staff: e.staff.value, from: +e.from.value, to: +e.to.value }); toast("Tables assigned"); }); },
  dish(i) {
    const m = S.menu.find(m => m.id === i) || { name: "", category: "", description: "", price: "", sample: false }; let photo = "";
    const f = pop(i ? "Edit dish" : "Add a dish", `<label>Name<input name="dname" maxlength="60" value="${esc(m.name)}"></label><div class="pair"><label>Section<input name="category" maxlength="30" list="cats" value="${esc(m.category)}"><datalist id="cats">${[...new Set(S.menu.map(m => m.category))].map(c => `<option>${esc(c)}</option>`).join("")}</datalist></label><label>Price in ₹<input name="price" type="number" min="1" step="1" inputmode="numeric" value="${esc(m.price)}"></label></div><label>Description<textarea name="description" maxlength="160">${esc(m.description)}</textarea></label><label>Photo <small>${i ? "(leave empty to keep the current one)" : "(optional)"}</small><input name="photo" type="file" accept="image/jpeg,image/png,image/webp"></label><label class="tick"><input type="checkbox" name="sample"${m.sample ? " checked" : ""}>Label this price as a sample</label><div class="acts"><button class="btn main">Save</button>${i && !m.onSite ? '<button class="btn risk" name="remove">Delete dish</button>' : ""}</div>`, async (e, by) => {
      if (by?.name === "remove") { await api("/api/dish-delete", { id: i }); return toast("Dish deleted"); }
      if (e.photo.files[0]) photo = await shrink(e.photo.files[0]); await api("/api/dish", { id: i || undefined, name: e.dname.value, category: e.category.value, description: e.description.value, price: +e.price.value, sample: e.sample.checked, photo: photo || undefined }); toast("Menu updated");
    }); if (i) f.elements.price.oninput = () => { f.elements.sample.checked = false; };
  },
  offer(i) {
    const o = S.offers.find(o => o.id === i) || { kind: "deal", title: "", text: "", ends: "", live: true };
    pop(i ? "Edit offer" : "New offer", `<label>Type<select name="kind">${Object.entries(KIND).map(([k, v]) => `<option value="${k}"${k === o.kind ? " selected" : ""}>${v}</option>`).join("")}</select></label><label>Title<input name="otitle" maxlength="80" value="${esc(o.title)}"></label><label>Message<textarea name="text" maxlength="400">${esc(o.text)}</textarea></label><label>Last day <small>(optional)</small><input name="ends" type="date" value="${esc(o.ends)}"></label><label class="tick"><input type="checkbox" name="live"${o.live ? " checked" : ""}>Show on the website menu</label><p class="sub">Discounts are not taken off by themselves. Enter them when you record the payment.</p><div class="acts"><button class="btn main">Save</button>${i ? '<button class="btn risk" name="remove">Delete offer</button>' : ""}</div>`, async (e, by) => {
      if (by?.name === "remove") { await api("/api/offer-delete", { id: i }); return toast("Offer deleted"); } await api("/api/offer", { id: i || undefined, kind: e.kind.value, title: e.otitle.value, text: e.text.value, ends: e.ends.value, live: e.live.checked }); toast("Offer saved");
    });
  },
  send(i) {
    const o = S.offers.find(o => o.id === i), text = `*${o.title}*\n${o.text}${o.ends ? `\nUntil ${day(o.ends)}.` : ""}\n\nOoveva, Hanamkonda\nReply STOP if you no longer want these messages.`, n = S.customers.filter(c => o.opened[c.id]).length;
    pop("Send on WhatsApp", `<p class="warn" style="margin:0;white-space:pre-line">${esc(text)}</p><p>${S.customers.length ? `Each button opens WhatsApp with this message ready. Press Send there. Opened for ${n} of ${S.customers.length}.` : "No guests have asked for offers yet."}</p><ul class="list">${S.customers.map(c => `<li><div><h3>${esc(c.name || "Guest")}</h3><p class="sub">+${esc(c.phone)}${o.opened[c.id] ? `, opened ${when(o.opened[c.id])}` : ""}</p></div><a class="btn ${o.opened[c.id] ? "" : "main"}" target="_blank" rel="noopener" data-c="${esc(c.id)}" href="${esc(wa(c.phone, text))}">${o.opened[c.id] ? "Open again" : "Open WhatsApp"}</a></li>`).join("")}</ul>`);
    box.querySelectorAll("[data-c]").forEach(a => a.addEventListener("click", async () => { if (await act("/api/offer-opened", { id: i, customer: a.dataset.c })) if (box.open) POP.send(i); }));
  },
  person(i) {
    const s = S.staff.find(s => s.id === i) || { name: "", role: "waiter" };
    pop(i ? "Edit staff" : "Add staff", `<label>Name<input name="sname" maxlength="40" value="${esc(s.name)}"></label><label>Role<select name="role">${["waiter", "manager", "admin"].map(r => `<option value="${r}"${r === s.role ? " selected" : ""}>${r[0].toUpperCase() + r.slice(1)}</option>`).join("")}</select></label><label>Six-digit PIN <small>${i ? "(leave empty to keep the current one)" : ""}</small><input name="pin" inputmode="numeric" maxlength="6" autocomplete="off"></label><div class="acts"><button class="btn main">Save</button>${i && i !== S.me.id ? '<button class="btn risk" name="remove">Remove</button>' : ""}</div>`, async (e, by) => {
      if (by?.name === "remove") { await api("/api/staff-delete", { id: i }); return toast("Removed"); } await api("/api/staff", { id: i || undefined, name: e.sname.value, role: e.role.value, pin: e.pin.value }); toast("Staff updated");
    });
  },
  settings() {
    const s = S.settings; pop("Settings", `<label>Cafe WhatsApp number <small>Guest feedback goes here</small><input name="whatsapp" type="tel" value="${s.whatsapp ? "+" + esc(s.whatsapp) : ""}"></label><div class="pair"><label>Number of tables<input name="tables" type="number" min="1" max="200" value="${s.tables}"></label><label>Feedback delay in minutes<input name="feedbackDelay" type="number" min="0" max="120" value="${s.feedbackDelay}"></label></div><label>Website address in QR codes <small>Leave empty for this computer</small><input name="baseUrl" type="url" value="${esc(s.baseUrl)}"></label><button class="btn main">Save</button>`, async e => { await api("/api/settings", { whatsapp: e.whatsapp.value, tables: +e.tables.value, feedbackDelay: +e.feedbackDelay.value, baseUrl: e.baseUrl.value }); toast("Settings saved"); });
  },
  cancel(i) { const o = S.orders.find(o => o.id === i); sure(`Cancel order ${o.no}?`, `The guest at table ${o.table} will see that it was cancelled. This cannot be undone.`, "Cancel order", () => api("/api/order-status", { id: i, status: "cancelled" })); },
  unsub(i) { const c = S.customers.find(c => c.id === i); sure("Remove this guest?", `${esc(c.name || "Guest")} (+${esc(c.phone)}) will no longer be on the offers list.`, "Remove", () => api("/api/customer-remove", { id: i })); },
  clear(what) { sure(what === "samples" ? "Remove sample data?" : "Remove all activity?", what === "samples" ? "Sample orders, feedback and offers are deleted. Real ones stay." : "Every order, call, feedback, offer and guest is deleted. This cannot be undone.", "Remove", async () => { await api("/api/clear", { what }); toast("Removed"); }); }
};
const shrink = async file => { const im = await createImageBitmap(file).catch(() => { throw new Error("That photo could not be read."); }), s = Math.min(1, 720 / Math.min(im.width, im.height)), c = document.createElement("canvas"); c.width = Math.round(im.width * s); c.height = Math.round(im.height * s); c.getContext("2d").drawImage(im, 0, 0, c.width, c.height); return c.toDataURL("image/webp", .84); };

app.addEventListener("click", e => {
  const b = e.target.closest("button"); if (!b) return; const { view: v, do: what, id, to } = b.dataset;
  if (v) { view = v; history.replaceState(null, "", "#" + v); draw(); scrollTo(0, 0); return; } if (!what) return;
  if (what === "status") { b.disabled = true; act("/api/order-status", { id, status: to }); }
  else if (what === "call") act("/api/call-done", { id }); else if (what === "mine" || what === "all") { all = what === "all"; draw(); }
  else if (what === "available") { const m = S.menu.find(m => m.id === id); act("/api/available", { id, available: !m.available }, `${m.name} is ${m.available ? "sold out" : "back on the menu"}`); }
  else if (what === "fdone") act("/api/feedback-done", { id, done: !S.feedback.find(f => f.id === id).done });
  else if (what === "sound") { sound = !sound; if (sound) ping(); draw(); } else if (what === "print") print();
  else if (what === "logout") api("/api/logout", {}).finally(() => { S = null; known = null; stream?.close(); login(); });
  else if (Object.hasOwn(POP, what)) POP[what](id);
});
setInterval(() => { if (S && !document.hidden && view !== "qr") draw(); }, 30000);
start();
