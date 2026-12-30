// Ooveva demo ordering system: a small local server with no packages to install.
// Start it with:  node system/server.js   (or double-click "Start Ooveva Demo.bat")
"use strict";
const http = require("http"), fs = require("fs"), path = require("path"), os = require("os"), vm = require("vm"), crypto = require("crypto");

const PORT = +process.env.PORT || 4190;
const HERE = __dirname, SITE = path.join(HERE, ".."), DATA = process.env.OOVEVA_DATA || path.join(HERE, "data"), UPLOADS = path.join(DATA, "photos");
const DB = path.join(DATA, "db.json"), LOGINS = path.join(DATA, "demo-logins.txt");
const FLOW = ["new", "preparing", "ready", "served"]; // then "paid"; or "cancelled"
const MIN = 60000, DAY = 86400000;
fs.mkdirSync(UPLOADS, { recursive: true });

/* ---------- data ---------- */
const id = () => crypto.randomBytes(9).toString("base64url");
const hash = (pin, salt) => crypto.scryptSync(String(pin), salt, 32).toString("hex");
const makePin = pin => { const salt = id(); return { salt, hash: hash(pin, salt) }; };
const newPin = () => String(crypto.randomInt(0, 1000000)).padStart(6, "0");

function menuFromSite() { // the first menu comes from the editable block at the top of index.html
  const html = fs.readFileSync(path.join(SITE, "index.html"), "utf8"), a = html.indexOf("const CAFE"), b = html.indexOf("/* ======================= END OF");
  const { DISHES } = vm.runInNewContext(html.slice(a, b) + ";({ DISHES })", {}, { timeout: 1000 });
  return DISHES.map(d => ({ id: d.id, name: d.name, category: d.category, description: d.description, price: d.price ?? d.samplePrice, sample: d.price == null, available: true, photo: "", onSite: true }));
}
function fresh(withSamples) {
  const staff = [["Admin", "admin"], ["Manager", "manager"], ["Waiter 1", "waiter"], ["Waiter 2", "waiter"], ["Waiter 3", "waiter"], ["Waiter 4", "waiter"]].map(([name, role]) => ({ id: id(), name, role, plain: newPin() }));
  fs.writeFileSync(LOGINS, "Sample logins for the Ooveva demo dashboards. Admin can change them under Staff.\r\n\r\n" + staff.map(s => `${s.name.padEnd(10)} ${s.plain}`).join("\r\n") + "\r\n");
  const waiters = staff.filter(s => s.role === "waiter");
  const d = {
    secret: crypto.randomBytes(24).toString("hex"), nextOrder: 1,
    settings: { tables: 50, whatsapp: "", baseUrl: "", feedbackDelay: 0 },
    staff: staff.map(({ plain, ...s }) => ({ ...s, pin: makePin(plain) })),
    assigned: Object.fromEntries(Array.from({ length: 50 }, (_, i) => [i + 1, waiters[Math.min(3, Math.floor(i / 13))].id])),
    menu: menuFromSite(), orders: [], calls: [], feedback: [], customers: [], offers: []
  };
  if (withSamples) samples(d);
  return d;
}
function samples(d) { // clearly marked, and never given a phone number, so no message can reach a stranger
  let s = 7; const r = () => (s = s * 16807 % 2147483647) / 2147483647, now = Date.now(), open = new Date(); open.setHours(10, 0, 0, 0);
  const span = Math.max(30 * MIN, now - open.getTime() > 0 ? Math.min(now - open.getTime(), 12 * 3600000) : 3 * 3600000);
  const dish = n => d.menu[n % d.menu.length];
  for (let i = 0; i < 26; i++) {
    const at = now - span + span * (i + r()) / 27, live = i >= 21, items = [];
    for (let k = 0; k < 1 + Math.floor(r() * 3); k++) { const m = dish(Math.floor(r() * d.menu.length)); const e = items.find(x => x.id === m.id); if (e) e.qty++; else items.push({ id: m.id, name: m.name, price: m.price, qty: 1 + (r() > .7 ? 1 : 0) }); }
    const status = live ? ["served", "ready", "preparing", "preparing", "new"][i - 21] : "paid", t = live ? now - [34, 17, 11, 7, 2][i - 21] * MIN : at;
    d.orders.push({ id: id(), no: d.nextOrder++, token: id(), table: live ? [4, 18, 9, 31, 22][i - 21] : 1 + Math.floor(r() * 50), items, note: i === 23 ? "Less spicy, please" : "", total: items.reduce((a, x) => a + x.price * x.qty, 0), discount: 0, status, at: t, times: { [status]: t }, method: live ? "" : ["cash", "upi", "card"][i % 3], sample: true });
  }
  d.calls.push({ id: id(), table: 18, kind: "waiter", at: now - 3 * MIN, sample: true });
  [[5, 5, "Loved the cold coffee."], [4, 5, "Good fries, quick service."], [5, 4, "Will come back for the music."], [2, 3, "The food took a while to arrive."], [5, 5, ""], [4, 4, "Nice courtyard."]].forEach(([food, service, comment], i) =>
    d.feedback.push({ id: id(), order: d.orders[i * 3].no, table: d.orders[i * 3].table, food, service, comment, name: `Sample guest ${i + 1}`, phone: "", at: d.orders[i * 3].at + 30 * MIN > now ? now : d.orders[i * 3].at + 30 * MIN, done: food > 3, sample: true }));
  d.offers.push({ id: id(), kind: "session", title: "Sample: Jamming session", text: "Live music in the courtyard. Replace this with the real date and time.", ends: "", live: false, opened: {}, at: now, sample: true });
}
let db;
try { db = JSON.parse(fs.readFileSync(DB, "utf8")); }
catch (e) { if (e.code !== "ENOENT") { console.error(`The saved data in ${DB} could not be read. It has been left alone. Move it away to start fresh.`); process.exit(1); } db = fresh(true); saveNow(); }
function saveNow() { fs.writeFileSync(DB + ".new", JSON.stringify(db)); fs.renameSync(DB + ".new", DB); }
let timer; function changed() { clearTimeout(timer); timer = setTimeout(saveNow, 150); for (const s of streams) s.res.write("data: change\n\n"); }
for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => { saveNow(); process.exit(0); });

/* ---------- helpers ---------- */
const streams = new Set(), sessions = new Map(), tries = new Map();
class Stop extends Error { constructor(code, msg) { super(msg); this.code = code; } }
const need = (ok, msg, code = 400) => { if (!ok) throw new Stop(code, msg); };
const text = (v, max) => String(v ?? "").replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, " ").trim().slice(0, max);
const whole = (v, a, b, msg) => { need(Number.isInteger(v) && v >= a && v <= b, msg); return v; };
const tableKey = t => crypto.createHmac("sha256", db.secret).update("table " + t).digest("base64url").slice(0, 7);
const goodTable = (t, k) => Number.isInteger(+t) && +t >= 1 && +t <= db.settings.tables && typeof k === "string" && k === tableKey(+t);
const lan = () => { const all = Object.entries(os.networkInterfaces()).flatMap(([n, a]) => a.filter(x => x.family === "IPv4" && !x.internal).map(x => ({ n, ip: x.address }))); const score = x => (/virtual|vethernet|wsl|vpn|docker|vmware/i.test(x.n) ? 10 : 0) + (x.ip.startsWith("192.168.") ? 0 : x.ip.startsWith("10.") ? 1 : 2); return all.sort((a, b) => score(a) - score(b))[0]?.ip || "localhost"; };
const base = () => db.settings.baseUrl || `http://${lan()}:${PORT}`;
function phoneOf(v) { // Indian ten-digit numbers get 91 in front; other countries need their + code
  const raw = text(v, 24); if (!raw) return ""; let n = raw.replace(/[^\d]/g, "");
  if (!raw.startsWith("+")) { n = n.replace(/^0+/, ""); if (n.length === 10) n = "91" + n; }
  need(n.length >= 11 && n.length <= 15 && (!n.startsWith("91") || /^91[6-9]\d{9}$/.test(n)), "Please check the WhatsApp number. Ten digits is enough for an Indian number."); return n;
}
const tooMany = (key, limit, ms) => { const now = Date.now(), a = (tries.get(key) || []).filter(t => now - t < ms); a.push(now); tries.set(key, a); return a.length > limit; };
setInterval(() => { for (const [k, a] of tries) if (Date.now() - a.at(-1) > 15 * MIN) tries.delete(k); for (const [k, s] of sessions) if (Date.now() > s.until) sessions.delete(k); for (const s of streams) s.res.write(": still here\n\n"); }, 25000).unref();
const activeOffers = () => { const today = new Date().toLocaleDateString("en-CA"); return db.offers.filter(o => o.live && (!o.ends || o.ends >= today)); };
const itemOf = i => { const m = db.menu.find(m => m.id === i); need(m, "That dish is no longer on the menu.", 404); return m; };
const orderOf = i => { const o = db.orders.find(o => o.id === i); need(o, "Order not found.", 404); return o; };
const mine = o => ({ id: o.id, no: o.no, table: o.table, items: o.items, note: o.note, total: o.total, status: o.status, at: o.at, servedAt: o.times.served || 0, reviewed: !!o.reviewed });

/* ---------- what customers can do ---------- */
const open = {
  "GET /api/menu": ({ q }) => ({
    table: goodTable(q.get("t"), q.get("k")) ? +q.get("t") : 0,
    menu: db.menu.map(({ id, name, category, description, price, sample, available, photo, onSite }) => ({ id, name, category, description, price, sample, available, photo, onSite })),
    offers: activeOffers().map(({ id, kind, title, text, ends }) => ({ id, kind, title, text, ends })), whatsapp: db.settings.whatsapp, feedbackDelay: db.settings.feedbackDelay
  }),
  "POST /api/order": ({ body, ip }) => {
    need(goodTable(body.table, body.key), "Please scan the QR code on your table again.", 403);
    const nonce = text(body.nonce, 40); need(nonce.length > 8, "Please try again.");
    const again = db.orders.find(o => o.nonce === nonce); if (again) return { order: mine(again), token: again.token }; // a repeated tap never orders twice
    need(!tooMany("order " + body.table, 12, 10 * MIN), "That's a lot of orders in a short time. Please call your waiter.", 429);
    need(Array.isArray(body.items) && body.items.length && body.items.length <= 40, "Your cart is empty.");
    const seen = new Set(), items = body.items.map(x => { const m = itemOf(x?.id); need(!seen.has(m.id), "Please try again."); seen.add(m.id); need(m.available, `${m.name} has just sold out. Please remove it and try again.`, 409); return { id: m.id, name: m.name, price: m.price, qty: whole(x.qty, 1, 30, "Please check the quantities.") }; });
    const at = Date.now(), o = { id: id(), no: db.nextOrder++, token: id(), nonce, table: +body.table, items, note: text(body.note, 200), total: items.reduce((s, x) => s + x.price * x.qty, 0), discount: 0, status: "new", at, times: { new: at }, method: "" };
    db.orders.push(o); changed(); return { order: mine(o), token: o.token };
  },
  "POST /api/mine": ({ body }) => { need(Array.isArray(body.orders), "Please try again."); return { orders: body.orders.slice(0, 30).map(x => db.orders.find(o => o.id === x?.id && o.token === x?.token)).filter(Boolean).map(mine) }; },
  "POST /api/call": ({ body }) => {
    need(goodTable(body.table, body.key), "Please scan the QR code on your table again.", 403); need(["waiter", "bill"].includes(body.kind), "Please try again.");
    if (!db.calls.some(c => c.table === +body.table && c.kind === body.kind)) { need(!tooMany("call " + body.table, 10, 10 * MIN), "Your waiter has already been called.", 429); db.calls.push({ id: id(), table: +body.table, kind: body.kind, at: Date.now() }); changed(); }
    return {};
  },
  "POST /api/feedback": ({ body }) => {
    const o = db.orders.find(o => o.id === body.id && o.token === body.token); need(o, "Order not found.", 404); need(["served", "paid"].includes(o.status), "You can leave feedback once your food arrives."); need(!o.reviewed, "Thank you, we already have your feedback.", 409);
    const food = whole(body.food, 1, 5, "Please rate the food."), service = whole(body.service, 1, 5, "Please rate the service."), phone = phoneOf(body.phone), name = text(body.name, 60);
    need(!body.offers || phone, "Please add your WhatsApp number to get offers.");
    for (const x of db.orders) if (x.table === o.table && ["served", "paid"].includes(x.status) && body.also?.some?.(a => a?.id === x.id && a?.token === x.token)) x.reviewed = true; // one form covers the whole visit
    o.reviewed = true; const at = Date.now();
    db.feedback.push({ id: id(), order: o.no, table: o.table, food, service, comment: text(body.comment, 600), name, phone, at, done: Math.min(food, service) > 3 });
    if (body.offers) { const c = db.customers.find(c => c.phone === phone); if (c) Object.assign(c, { name: name || c.name, agreed: at }); else db.customers.push({ id: id(), name, phone, agreed: at }); }
    changed(); return {};
  },
  "GET /api/staff-names": () => ({ staff: db.staff.map(({ id, name, role }) => ({ id, name, role })) }),
  "POST /api/login": ({ body, ip, res }) => {
    need(!tooMany("login " + ip, 12, 5 * MIN), "Too many tries. Please wait five minutes.", 429);
    const s = db.staff.find(s => s.id === body.id); need(s && crypto.timingSafeEqual(Buffer.from(hash(text(body.pin, 12), s.pin.salt)), Buffer.from(s.pin.hash)), "That PIN is not right.", 401);
    tries.delete("login " + ip); const t = crypto.randomBytes(24).toString("base64url"); sessions.set(t, { staff: s.id, until: Date.now() + 14 * 3600000 });
    res.setHeader("Set-Cookie", `ooveva=${t}; HttpOnly; SameSite=Strict; Path=/; Max-Age=50400`); return { role: s.role };
  }
};

/* ---------- what staff can do: the word before each route is the lowest role allowed ---------- */
const RANK = { waiter: 1, manager: 2, admin: 3 };
const endSessions = staffId => { for (const [k, s] of sessions) if (s.staff === staffId) sessions.delete(k); for (const s of streams) if (s.staff === staffId) s.res.end(); };
const staffRoutes = {
  "waiter POST /api/logout": ({ token, res }) => { sessions.delete(token); res.setHeader("Set-Cookie", "ooveva=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0"); return {}; },
  "waiter GET /api/state": ({ me }) => {
    const day = new Date(); day.setHours(0, 0, 0, 0); const boss = RANK[me.role] >= 2;
    const strip = ({ token, nonce, ...o }) => o;
    const out = { me: { id: me.id, name: me.name, role: me.role }, now: Date.now(), tables: db.settings.tables, assigned: db.assigned, staff: db.staff.map(({ id, name, role }) => ({ id, name, role })), menu: db.menu, calls: db.calls,
      orders: db.orders.filter(o => !["paid", "cancelled"].includes(o.status) || boss && o.at >= day.getTime()).map(strip) };
    if (boss) Object.assign(out, { feedback: db.feedback.slice(-200), customers: db.customers, offers: db.offers, settings: db.settings, base: base() });
    if (me.role === "admin") out.keys = Object.fromEntries(Array.from({ length: db.settings.tables }, (_, i) => [i + 1, tableKey(i + 1)]));
    return out;
  },
  "waiter POST /api/order-status": ({ body, me }) => {
    const o = orderOf(body.id), to = body.status; need(!["paid", "cancelled"].includes(o.status), "This order is already closed.", 409);
    if (to === "cancelled") need(RANK[me.role] >= 2, "Only a manager can cancel an order.", 403);
    else need(FLOW.includes(to) && Math.abs(FLOW.indexOf(to) - FLOW.indexOf(o.status)) === 1, "Someone else has just updated this order.", 409);
    o.status = to; o.times[to] = Date.now(); o.by = me.name; changed(); return {};
  },
  "waiter POST /api/call-done": ({ body }) => { db.calls = db.calls.filter(c => c.id !== body.id); changed(); return {}; },
  "manager POST /api/pay": ({ body }) => {
    const list = db.orders.filter(o => o.table === body.table && !["paid", "cancelled"].includes(o.status)); need(list.length, "This table has nothing to pay.", 409);
    need(list.every(o => o.status === "served"), "Mark every order as served before taking payment.", 409);
    const due = list.reduce((s, o) => s + o.total, 0); need(due === body.due, "The bill has just changed. Please check it again.", 409);
    let off = whole(body.discount || 0, 0, due, "The discount cannot be more than the bill."); need(["cash", "upi", "card"].includes(body.method), "Choose how they paid.");
    for (const o of list) { const d = Math.min(off, o.total); off -= d; Object.assign(o, { status: "paid", discount: d, method: body.method }); o.times.paid = Date.now(); }
    db.calls = db.calls.filter(c => c.table !== body.table); changed(); return {};
  },
  "manager POST /api/available": ({ body }) => { itemOf(body.id).available = !!body.available; changed(); return {}; },
  "manager POST /api/assign": ({ body }) => { const s = db.staff.find(s => s.id === body.staff && s.role === "waiter"); need(s, "Choose a waiter."); const a = whole(body.from, 1, db.settings.tables, "Check the table numbers."), b = whole(body.to, a, db.settings.tables, "Check the table numbers."); for (let t = a; t <= b; t++) db.assigned[t] = s.id; changed(); return {}; },
  "manager POST /api/feedback-done": ({ body }) => { const f = db.feedback.find(f => f.id === body.id); need(f, "Not found.", 404); f.done = !!body.done; changed(); return {}; },
  "manager POST /api/offer": ({ body }) => {
    const v = { kind: body.kind, title: text(body.title, 80), text: text(body.text, 400), ends: text(body.ends, 10), live: !!body.live }; need(["deal", "session", "offer"].includes(v.kind), "Choose a type."); need(v.title && v.text, "Add a title and a message."); need(!v.ends || /^\d{4}-\d\d-\d\d$/.test(v.ends), "Check the end date.");
    if (body.id) { const o = db.offers.find(o => o.id === body.id); need(o, "Not found.", 404); if (o.title !== v.title || o.text !== v.text) o.opened = {}; Object.assign(o, v, { sample: false }); } else db.offers.push({ id: id(), ...v, opened: {}, at: Date.now() }); changed(); return {};
  },
  "manager POST /api/offer-delete": ({ body }) => { db.offers = db.offers.filter(o => o.id !== body.id); changed(); return {}; },
  "manager POST /api/offer-opened": ({ body }) => { const o = db.offers.find(o => o.id === body.id); need(o && db.customers.some(c => c.id === body.customer), "Not found.", 404); o.opened[body.customer] = Date.now(); changed(); return {}; },
  "manager POST /api/customer-remove": ({ body }) => { db.customers = db.customers.filter(c => c.id !== body.id); changed(); return {}; },
  "admin POST /api/dish": ({ body }) => {
    const v = { name: text(body.name, 60), category: text(body.category, 30), description: text(body.description, 160), price: whole(body.price, 1, 100000, "Enter the price in whole rupees."), sample: !!body.sample }; need(v.name && v.category, "Add a name and a category.");
    let photo; if (body.photo) { const m = /^data:image\/(webp|jpeg|png);base64,([A-Za-z0-9+/=]+)$/.exec(body.photo); need(m, "Please use a JPG, PNG or WebP photo."); const buf = Buffer.from(m[2], "base64"), sig = buf.subarray(0, 12).toString("latin1"); need(sig.startsWith("RIFF") || sig.startsWith("\xff\xd8") || sig.startsWith("\x89PNG"), "Please use a JPG, PNG or WebP photo."); photo = id() + "." + (m[1] === "jpeg" ? "jpg" : m[1]); fs.writeFileSync(path.join(UPLOADS, photo), buf); }
    let d; if (body.id) d = itemOf(body.id); else { d = { id: "dish-" + id(), available: true, photo: "", onSite: false }; db.menu.push(d); }
    Object.assign(d, v, photo ? { photo: "/photos/" + photo } : {}); changed(); return {};
  },
  "admin POST /api/dish-delete": ({ body }) => { const d = itemOf(body.id); need(!d.onSite, "The six dishes on the home page table can be marked sold out, not deleted."); db.menu = db.menu.filter(m => m !== d); changed(); return {}; },
  "admin POST /api/staff": ({ body }) => {
    const name = text(body.name, 40), role = body.role, pin = text(body.pin, 12); need(name && RANK[role], "Add a name and a role."); need(!pin || /^\d{6}$/.test(pin), "The PIN must be six digits.");
    if (body.id) { const s = db.staff.find(s => s.id === body.id); need(s, "Not found.", 404); need(s.role !== "admin" || role === "admin" || db.staff.filter(x => x.role === "admin").length > 1, "Keep at least one admin."); const end = pin || role !== s.role; s.name = name; s.role = role; if (pin) s.pin = makePin(pin); if (end) endSessions(s.id); }
    else { need(pin, "Choose a six-digit PIN."); db.staff.push({ id: id(), name, role, pin: makePin(pin) }); } changed(); return {};
  },
  "admin POST /api/staff-delete": ({ body, me }) => { need(body.id !== me.id, "You cannot remove yourself."); db.staff = db.staff.filter(s => s.id !== body.id); for (const t in db.assigned) if (db.assigned[t] === body.id) delete db.assigned[t]; endSessions(body.id); changed(); return {}; },
  "admin POST /api/settings": ({ body }) => {
    const tables = whole(body.tables, 1, 200, "Tables must be between 1 and 200."), whatsapp = phoneOf(body.whatsapp), delay = whole(body.feedbackDelay, 0, 120, "Use 0 to 120 minutes."), url = text(body.baseUrl, 60).replace(/\/+$/, "");
    need(!url || /^https?:\/\/[\w.-]+(:\d+)?$/.test(url), "The website address should look like https://example.com"); Object.assign(db.settings, { tables, whatsapp, feedbackDelay: delay, baseUrl: url }); changed(); return {};
  },
  "admin POST /api/clear": ({ body }) => { need(["samples", "activity"].includes(body.what), "Choose what to clear."); const keep = x => body.what === "samples" && !x.sample; for (const k of ["orders", "calls", "feedback", "offers"]) db[k] = db[k].filter(keep); if (body.what === "activity") { db.customers = []; db.nextOrder = 1; } changed(); return {}; }
};

/* ---------- web server ---------- */
const TYPES = { ".js": "text/javascript", ".css": "text/css", ".html": "text/html", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".mp4": "video/mp4" };
const APP = { "/app/order.js": "order.js", "/app/order.css": "order.css", "/app/staff.js": "staff.js", "/app/staff.css": "staff.css", "/app/qr.js": "qr.js" };
function sendFile(req, res, file) {
  fs.stat(file, (e, st) => {
    if (e || !st.isFile()) { res.writeHead(404); return res.end("Not found"); }
    const type = TYPES[path.extname(file).toLowerCase()] || "application/octet-stream", r = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || "");
    res.setHeader("Content-Type", type + (type.startsWith("text") ? "; charset=utf-8" : "")); res.setHeader("Cache-Control", "no-cache"); res.setHeader("Accept-Ranges", "bytes");
    if (r) { const a = +r[1], b = Math.min(r[2] ? +r[2] : st.size - 1, st.size - 1); if (a > b) { res.writeHead(416); return res.end(); } res.writeHead(206, { "Content-Range": `bytes ${a}-${b}/${st.size}`, "Content-Length": b - a + 1 }); return fs.createReadStream(file, { start: a, end: b }).pipe(res); }
    res.writeHead(200, { "Content-Length": st.size }); fs.createReadStream(file).pipe(res);
  });
}
const inside = (root, p) => { const f = path.resolve(root, "." + path.sep + p); return f.startsWith(path.resolve(root) + path.sep) ? f : null; };
const readBody = req => new Promise((ok, no) => { let n = 0; const parts = []; req.on("data", c => { n += c.length; if (n > 3e6) { no(new Stop(413, "That file is too large.")); req.destroy(); } else parts.push(c); }); req.on("end", () => { try { const b = JSON.parse(Buffer.concat(parts) || "{}"); need(b && typeof b === "object" && !Array.isArray(b), "Bad request."); ok(b); } catch { no(new Stop(400, "Bad request.")); } }); req.on("error", no); });

http.createServer(async (req, res) => {
  res.setHeader("X-Content-Type-Options", "nosniff"); res.setHeader("Referrer-Policy", "same-origin"); res.setHeader("X-Frame-Options", "SAMEORIGIN");
  try {
    const u = new URL(req.url, "http://x"), p = decodeURIComponent(u.pathname), ip = req.socket.remoteAddress;
    if (p.startsWith("/api/")) {
      const token = /(?:^|;\s*)ooveva=([\w-]+)/.exec(req.headers.cookie || "")?.[1], s = sessions.get(token), me = s && s.until > Date.now() ? db.staff.find(x => x.id === s.staff) : null;
      if (p === "/api/live") { need(me, "Please sign in.", 401); res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache" }); res.write("data: hello\n\n"); const c = { res, staff: me.id }; streams.add(c); req.on("close", () => streams.delete(c)); return; }
      const key = `${req.method} ${p}`, staffKey = Object.keys(staffRoutes).find(k => k.endsWith(" " + key) && k.split(" ").length === 3); let fn = open[key];
      if (!fn) { need(staffKey, "Not found.", 404); need(me, "Please sign in.", 401); need(RANK[me.role] >= RANK[staffKey.split(" ")[0]], "Your login cannot do that.", 403); fn = staffRoutes[staffKey]; }
      let body = {}; if (req.method === "POST") { need(/^application\/json/.test(req.headers["content-type"] || ""), "Bad request.", 415); body = await readBody(req); }
      const out = JSON.stringify(fn({ body, q: u.searchParams, me, ip, res, token })); res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" }); return res.end(out);
    }
    need(req.method === "GET" || req.method === "HEAD", "Not found.", 404);
    const t = /^\/t\/(\d{1,3})-([\w-]{7})$/.exec(p); if (t) { res.writeHead(302, { Location: `/?t=${t[1]}&k=${t[2]}`, "Cache-Control": "no-store" }); return res.end(); }
    if (p === "/" || p === "/index.html") { // the website itself, with ordering switched on
      const html = fs.readFileSync(path.join(SITE, "index.html"), "utf8").replace("</head>", '<link rel="stylesheet" href="/app/order.css">\n</head>').replace(/<\/body>(?![\s\S]*<\/body>)/, '<script src="/app/order.js"></script>\n</body>');
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache" }); return res.end(html);
    }
    if (p === "/staff" || p === "/staff/") return sendFile(req, res, path.join(HERE, "staff.html"));
    if (Object.hasOwn(APP, p)) return sendFile(req, res, path.join(HERE, APP[p]));
    if (p.startsWith("/dish/")) { // the six home-page photos are stored inside index.html
      const m = /^\/dish\/([\w-]+)$/.exec(p), pic = m && new RegExp(`"${m[1]}":"([A-Za-z0-9+/=]+)"`).exec(fs.readFileSync(path.join(SITE, "index.html"), "utf8")); need(pic, "Not found.", 404);
      res.writeHead(200, { "Content-Type": "image/webp", "Cache-Control": "max-age=3600" }); return res.end(Buffer.from(pic[1], "base64"));
    }
    const f = p.startsWith("/images/") ? inside(path.join(SITE, "images"), p.slice(8)) : p.startsWith("/photos/") ? inside(UPLOADS, p.slice(8)) : null; // nothing else on the disk is served
    need(f, "Not found.", 404); sendFile(req, res, f);
  } catch (e) {
    const known = e instanceof Stop; if (!known) console.error(e);
    if (!res.headersSent) res.writeHead(known ? e.code : 500, { "Content-Type": "application/json" }); res.end(JSON.stringify({ error: known ? e.message : "Something went wrong. Please try again." }));
  }
}).on("error", e => { console.error(e.code === "EADDRINUSE" ? `Port ${PORT} is already in use. The demo may already be running.` : e.message); process.exit(1); })
  .listen(PORT, () => console.log(`\nOoveva demo is running.\n\n  Website          http://localhost:${PORT}/\n  Staff dashboards http://localhost:${PORT}/staff\n  For phones       ${base()}/   (same Wi-Fi)\n  Sample logins    ${LOGINS}\n\nKeep this window open. Press Ctrl+C to stop.\n`));
