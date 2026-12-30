// Table ordering for the Ooveva website. It uses the page's own cart, prices and dish pictures.
(() => {
  "use strict";
  const api = async (url, body) => {
    let r; try { r = await fetch(url, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), keepalive: true } : {}); } catch { throw new Error("No connection. Please check the cafe Wi-Fi and try again."); }
    const out = await r.json().catch(() => ({})); if (!r.ok) throw new Error(out.error || "Something went wrong. Please try again."); return out;
  };
  const store = { get() { try { return JSON.parse(localStorage.getItem("ooveva-visit")) || {}; } catch { return {}; } }, set(v) { try { localStorage.setItem("ooveva-visit", JSON.stringify(v)); } catch {} } };
  const icon = '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 4l12 12M16 4 4 16"/></svg>';
  const make = (tag, props, html) => { const e = Object.assign(document.createElement(tag), props); if (html) e.innerHTML = html; return e; };
  const DONE = ["paid", "cancelled"], STEP = { new: "Received", preparing: "Preparing", ready: "Ready", served: "Served" };
  let live = { table: 0, menu: [], offers: [], whatsapp: "", feedbackDelay: 0 }, orders = [], cat = "All", find = "", nonce = "", dismissed = false, seen = "";

  /* ---------- which table is this? the QR code says so ---------- */
  const q = new URLSearchParams(location.search); let visit = store.get();
  if (q.get("t")) { const same = visit.t === q.get("t") && visit.k === q.get("k") && Date.now() - visit.at < 4 * 3600000; visit = { t: q.get("t"), k: q.get("k"), at: Date.now(), orders: same ? visit.orders : [] }; store.set(visit); history.replaceState(null, "", location.pathname + location.hash); }
  if (!(Date.now() - visit.at < 4 * 3600000)) { visit = {}; store.set(visit); } // a visit ends after four hours, so an old phone cannot order to a table
  visit.orders ||= [];

  /* ---------- page pieces ---------- */
  const rail = make("div", { className: "rail" }, '<button type="button" id="sideBtn" aria-haspopup="dialog">Menu</button><button type="button" id="tableBtn" aria-haspopup="dialog" hidden></button>'); $("nav").after(rail);
  const full = make("dialog", { id: "fullMenu", className: "side" }, `<div class="c-head"><h2 id="fTitle">Menu</h2><button class="x" type="button" data-shut aria-label="Close menu">${icon}</button></div><div class="body"><div id="fOffers"></div><div class="find"><label class="field">Find a dish<input id="fFind" type="search" autocomplete="off"></label><div class="chips" id="fCats" role="group" aria-label="Menu sections"></div></div><div id="fList"></div></div><div class="foot"><button class="btn btn-solid" type="button" id="fCart"></button></div>`); full.setAttribute("aria-labelledby", "fTitle");
  const mineBox = make("dialog", { id: "orders", className: "side" }, `<div class="c-head"><h2 id="oTitle"></h2><button class="x" type="button" data-shut aria-label="Close orders">${icon}</button></div><div class="body" id="oList"></div><div class="foot"><div class="help"><button class="btn btn-line" type="button" data-call="waiter">Call waiter</button><button class="btn btn-line" type="button" data-call="bill">Ask for bill</button></div><p class="bad" id="oBad" role="alert"></p></div>`); mineBox.setAttribute("aria-labelledby", "oTitle");
  const review = make("dialog", { id: "review" }); review.setAttribute("aria-labelledby", "rTitle");
  document.body.append(full, mineBox, review);
  for (const d of [full, mineBox, review]) d.addEventListener("click", e => { if (e.target === d || e.target.closest("[data-shut]")) d.close(); });
  review.addEventListener("close", () => { dismissed = true; });

  const foot = $("cFoot"), said = foot.querySelector("p");
  const note = make("div", { hidden: true }, '<label class="field" for="orderNote" style="margin-top:14px">Note for the kitchen <small>(optional)</small></label><textarea id="orderNote" maxlength="200" rows="2"></textarea><button class="btn btn-solid" type="button" id="orderBtn"></button><p class="bad" id="orderBad" role="alert"></p>'); foot.append(note);

  /* ---------- menu ---------- */
  const blank = name => "data:image/svg+xml," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><rect width="200" height="200" fill="#d9d1c0"/><text x="100" y="128" text-anchor="middle" font-family="Georgia,serif" font-size="84" fill="#5d4a35">${esc(name[0].toUpperCase())}</text></svg>`);
  function takeMenu() {
    const key = JSON.stringify(live.menu); if (key === seen) return; const first = !seen; seen = key;
    for (let i = DISHES.length; i--;) if (i >= 6 && !live.menu.some(m => m.id === DISHES[i].id)) { delete byId[DISHES[i].id]; DISHES.splice(i, 1); }
    for (const m of live.menu) {
      let d = byId[m.id]; if (!d) { d = byId[m.id] = { id: m.id, theme: "olive" }; DISHES.push(d); }
      const photo = m.photo || (m.onSite ? d.photo : blank(m.name));
      Object.assign(d, { name: m.name, category: m.category, description: m.description, price: m.sample ? null : m.price, samplePrice: m.price, photo, out: !m.available });
    }
    if (first) try { for (const [k, v] of Object.entries(JSON.parse(localStorage.getItem("ooveva-cart")) || {})) if (byId[k] && Number.isInteger(v) && v > 0) cart[k] = Math.min(v, 30); } catch {}
    for (const k in cart) if (!byId[k] || byId[k].out) { const n = byId[k]?.name; setQty(k, 0); if (n) toast(`${n} has sold out`); }
    buildMenu(); drawCart(); if (state.active >= 0) { const d = TABLE[state.active]; $("price").innerHTML = priceHTML(d); $("desc").textContent = d.description; }
    for (const b of document.querySelectorAll("#cards [data-add]")) if (byId[b.dataset.add].out) { b.disabled = true; b.textContent = "Sold out"; }
  }
  const add0 = window.add; window.add = (id, n) => { if (byId[id]?.out) return toast(`${byId[id].name} is sold out`); if ((cart[id] || 0) + n > 30) return toast("30 is the most for one dish"); add0(id, n); };
  const draw0 = window.drawCart; window.drawCart = () => { draw0(); drawFoot(); if (full.open) drawMenu(); };
  function drawFoot() {
    const n = lines().reduce((s, l) => s + l.q, 0); said.textContent = live.table ? "Pay at your table after your meal." : "To order, scan the QR code on your table."; note.hidden = !live.table;
    if (live.table && !$("orderBtn").disabled) $("orderBtn").textContent = `Place order for table ${live.table}`;
    $("fCart").textContent = n ? `View cart, ${rupees(total())}` : "Your cart is empty"; $("fCart").disabled = !n; $("fCart").style.opacity = n ? 1 : .6;
  }
  const offersHTML = () => live.offers.map(o => `<section class="offer"><b>${esc(o.title)}</b><p>${esc(o.text)}</p>${o.ends ? `<small>Until ${day(o.ends)}</small>` : ""}</section>`).join("");
  const day = d => new Date(d + "T12:00").toLocaleDateString("en-IN", { day: "numeric", month: "long" });
  function drawMenu() {
    const cats = ["All", ...new Set(DISHES.map(d => d.category))]; if (!cats.includes(cat)) cat = "All"; const had = document.activeElement?.dataset?.s;
    $("fOffers").innerHTML = offersHTML(); $("fCats").innerHTML = cats.map(c => `<button type="button" data-c="${esc(c)}" aria-pressed="${c === cat}">${esc(c)}</button>`).join("");
    const words = find.toLowerCase().trim(), list = DISHES.filter(d => (cat === "All" || d.category === cat) && (!words || (d.name + " " + d.description).toLowerCase().includes(words)));
    $("fList").innerHTML = [...new Set(list.map(d => d.category))].map(c => `<section class="group"><h3>${esc(c)}</h3>${list.filter(d => d.category === c).map(d => {
      const n = cart[d.id] || 0;
      return `<article class="row${d.out ? " out" : ""}"><img alt="" data-dish="${esc(d.id)}"><div><h4>${esc(d.name)}</h4><p>${esc(d.description)}</p></div><div class="end"><span>${priceHTML(d)}</span>${d.out ? '<span class="gone">Sold out</span>' : n ? `<div class="qty" role="group" aria-label="${esc(d.name)} quantity"><button type="button" data-s="${esc(d.id)}|-1" aria-label="One fewer ${esc(d.name)}">−</button><output>${n}</output><button type="button" data-s="${esc(d.id)}|1" aria-label="One more ${esc(d.name)}">+</button></div>` : `<button class="btn btn-line add" type="button" data-s="${esc(d.id)}|1" aria-label="Add ${esc(d.name)}">Add</button>`}</div></article>`;
    }).join("")}</section>`).join("") || `<p class="none">No dish matches “${esc(find)}”.</p>`;
    fillPics($("fList")); drawFoot(); if (had) (full.querySelector(`[data-s="${CSS.escape(had)}"]`) || full.querySelector(`[data-s="${CSS.escape(had.split("|")[0])}|1"]`))?.focus();
  }
  $("sideBtn").onclick = () => { drawMenu(); full.showModal(); refresh(); };
  $("fFind").oninput = e => { find = e.target.value; drawMenu(); };
  $("fCats").onclick = e => { if (e.target.dataset.c) { cat = e.target.dataset.c; drawMenu(); full.querySelector('[aria-pressed="true"]').focus(); } };
  $("fList").onclick = e => { const b = e.target.closest("[data-s]"); if (!b) return; const [i, n] = b.dataset.s.split("|"); if ((cart[i] || 0) + +n <= 30) setQty(i, (cart[i] || 0) + +n); };
  $("fCart").onclick = () => { full.close(); $("cart").showModal(); };

  /* ---------- placing and following an order ---------- */
  $("orderBtn").onclick = async () => {
    const b = $("orderBtn"), bad = $("orderBad"); if (b.disabled) return; bad.textContent = ""; b.disabled = true; b.textContent = "Sending your order…";
    nonce ||= Array.from(crypto.getRandomValues(new Uint8Array(16)), x => x.toString(16).padStart(2, "0")).join(""); // the same try keeps the same number, so it can never be ordered twice
    try {
      const r = await api("/api/order", { table: visit.t, key: visit.k, nonce, note: $("orderNote").value, items: lines().map(l => ({ id: l.d.id, qty: l.q })) });
      nonce = ""; if (!visit.orders.some(o => o.id === r.order.id)) visit.orders.push({ id: r.order.id, token: r.token }); store.set(visit); orders = [...orders.filter(o => o.id !== r.order.id), r.order]; dismissed = false; $("orderNote").value = "";
      for (const k of Object.keys(cart)) setQty(k, 0); $("cart").close(); drawOrders(); mineBox.showModal();
    } catch (e) { bad.textContent = e.message; refresh(); } finally { b.disabled = false; drawFoot(); }
  };
  function drawOrders() {
    const t = $("tableBtn"), current = orders.filter(o => !DONE.includes(o.status)), latest = current.at(-1);
    t.hidden = !live.table; const label = latest ? STEP[latest.status] : `Table ${live.table}`; if (t.textContent !== label) t.textContent = label; t.setAttribute("aria-label", latest ? `Your order: ${STEP[latest.status]}` : `Table ${live.table}, orders and help`);
    $("oTitle").textContent = `Table ${live.table}`; const due = current.reduce((s, o) => s + o.total, 0);
    $("oList").innerHTML = (orders.length ? [...orders].reverse().map(o => {
      const at = Object.keys(STEP).indexOf(o.status);
      return `<section class="placed"><header><h3>Order ${o.no}</h3><b>${rupees(o.total)}</b></header><ul>${o.items.map(i => `<li>${i.qty} × ${esc(i.name)}</li>`).join("")}</ul>${o.status === "cancelled" ? '<p class="bad">This order was cancelled. Please ask your waiter.</p>' : o.status === "paid" ? "<p style='margin-top:10px'>Paid. Thank you.</p>" : `<ol class="steps">${Object.values(STEP).map((s, i) => `<li class="${i <= at ? "on" : ""}${i === at ? " now" : ""}"${i === at ? ' aria-current="step"' : ""}>${s}</li>`).join("")}</ol>`}</section>`;
    }).join("") : '<p class="none">No orders yet. Open the menu to choose something.</p>') + (due ? `<p style="margin:18px 0;font-weight:600;display:flex;justify-content:space-between"><span>Bill so far</span><span>${rupees(due)}</span></p>` : "") + (canReview() ? '<button class="btn btn-solid" type="button" data-review style="margin-top:6px">Give feedback</button>' : "");
  }
  $("tableBtn").onclick = () => { $("oBad").textContent = ""; drawOrders(); mineBox.showModal(); };
  mineBox.addEventListener("click", async e => {
    if ("review" in e.target.dataset) { mineBox.close(); openReview(); }
    const kind = e.target.dataset.call; if (!kind) return;
    try { await api("/api/call", { table: visit.t, key: visit.k, kind }); $("oBad").textContent = ""; e.target.textContent = kind === "bill" ? "Bill is coming" : "Waiter is coming"; setTimeout(() => { e.target.textContent = kind === "bill" ? "Ask for bill" : "Call waiter"; }, 20000); } catch (x) { $("oBad").textContent = x.message; }
  });

  /* ---------- feedback: opens by itself once everything has been served ---------- */
  const canReview = () => orders.find(o => ["served", "paid"].includes(o.status) && !o.reviewed);
  const servedSeen = {};
  function maybeAsk() {
    const o = canReview(); if (!o || dismissed || document.querySelector("dialog[open]:not(#orders)") || orders.some(o => ["new", "preparing", "ready"].includes(o.status))) return;
    servedSeen[o.id] ||= Date.now(); if (Date.now() - servedSeen[o.id] < live.feedbackDelay * MIN) return; if (mineBox.open) mineBox.close(); openReview();
  }
  const MIN = 60000, STAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 2.8 2.9 5.9 6.500.9-4.700 4.600 1.100 6.400L12 17.500l-5.800 3.100 1.100-6.400L2.600 9.600l6.500-.9Z"/></svg>';
  const stars = (name, title) => `<fieldset class="stars"><legend>${title}</legend><div>${[5, 4, 3, 2, 1].map(n => `<input type="radio" name="${name}" value="${n}" id="${name}${n}" required><label for="${name}${n}">${STAR}<span class="sr">${n} out of 5</span></label>`).join("")}</div></fieldset>`;
  function openReview() {
    const o = canReview(); if (!o) return; dismissed = false;
    review.innerHTML = `<div class="c-head"><h2 id="rTitle">How was it?</h2><button class="x" type="button" data-shut aria-label="Close feedback">${icon}</button></div><form novalidate>${stars("food", "Food")}${stars("service", "Service")}<label class="field">Anything to add? <small>(optional)</small><textarea name="comment" maxlength="600" rows="3"></textarea></label><label class="field">Your name <small>(optional)</small><input name="name" maxlength="60" autocomplete="name"></label><label class="field">WhatsApp number <small>(optional)</small><input name="phone" type="tel" inputmode="tel" maxlength="20" autocomplete="tel"></label><label class="agree"><input type="checkbox" name="offers"><span>Send me Ooveva deals, offers and jamming session dates on WhatsApp. I can stop them at any time by replying STOP.</span></label><p class="bad" role="alert"></p><button class="btn btn-solid">Send on WhatsApp</button><small style="color:var(--char-2);font-size:14.5px">Your feedback is saved for the cafe, then WhatsApp opens with it ready to send.</small></form>`;
    const f = review.querySelector("form"), bad = f.querySelector(".bad");
    f.onsubmit = async e => {
      e.preventDefault(); const v = Object.fromEntries(new FormData(f)), digits = (v.phone || "").replace(/\D/g, ""); bad.textContent = "";
      if (!v.food || !v.service) return bad.textContent = "Please choose stars for food and service.";
      if (v.offers && !digits) { f.phone.focus(); return bad.textContent = "Please add your WhatsApp number to get offers."; }
      if (digits && digits.length < 10) { f.phone.focus(); return bad.textContent = "Please check the WhatsApp number."; }
      const words = [`*Feedback for Ooveva*`, `Table ${o.table}, order ${o.no}`, `Food: ${v.food}/5`, `Service: ${v.service}/5`, v.comment.trim() && `“${v.comment.trim()}”`, v.name.trim() && `From ${v.name.trim()}`].filter(Boolean).join("\n");
      const link = `https://wa.me/${live.whatsapp}?text=${encodeURIComponent(words)}`, b = f.querySelector(".btn"); b.disabled = true;
      try { await api("/api/feedback", { ...visit.orders.find(x => x.id === o.id), also: visit.orders, food: +v.food, service: +v.service, comment: v.comment, name: v.name, phone: v.phone, offers: !!v.offers }); } catch (x) { b.disabled = false; return bad.textContent = x.message; }
      const w = window.open(link, "_blank"); if (w) w.opener = null;
      review.innerHTML = `<div class="c-head"><h2 id="rTitle">Thank you</h2><button class="x" type="button" data-shut aria-label="Close feedback">${icon}</button></div><div class="done"><p>Your feedback is saved. ${w ? "Tap Send in WhatsApp to share it with the cafe." : "One more tap shares it with the cafe on WhatsApp."}</p><a class="btn btn-solid" target="_blank" rel="noopener" href="${esc(link)}">Open WhatsApp</a>${offersHTML()}</div>`; refresh();
    };
    if (!review.open) review.showModal();
  }

  /* ---------- keep in step with the cafe ---------- */
  async function refresh() { try { live = await api(`/api/menu?t=${encodeURIComponent(visit.t || "")}&k=${encodeURIComponent(visit.k || "")}`); takeMenu(); drawFoot(); if (full.open) drawMenu(); drawOrders(); } catch {} }
  async function follow() {
    if (!visit.orders.length || !live.table) return;
    try {
      const before = Object.fromEntries(orders.map(o => [o.id, o.status])); orders = (await api("/api/mine", { orders: visit.orders })).orders;
      for (const o of orders) if (before[o.id] && before[o.id] !== o.status && !mineBox.open) toast(o.status === "cancelled" ? `Order ${o.no} was cancelled` : o.status === "paid" ? "Paid. Thank you" : `Order ${o.no}: ${STEP[o.status].toLowerCase()}`);
      drawOrders(); maybeAsk();
    } catch {}
  }
  refresh().then(follow);
  setInterval(() => { if (!document.hidden) follow(); }, 4000); setInterval(() => { if (!document.hidden) refresh(); }, 30000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh().then(follow); });
})();
