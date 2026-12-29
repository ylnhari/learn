/* Bengaluru to Goa Road Trip Planner — Interactive Engine
   Supports EV, Petrol, Diesel & CNG vehicles; dedicated section views; full CRUD (add/edit/hide/reorder);
   Google Maps links (no API key); global search; localStorage; JSON import/export; HTML download; PDF print;
   Continue in Claude prompt; and optional Trip Ledger with inline SVG charts. */
(function () {
  "use strict";

  var D = window.TRIP_DATA;
  var rootEl = document.getElementById("planner-root");
  if (!D) {
    if (rootEl) {
      rootEl.innerHTML = '<div class="wrap view-body"><div class="callout bad"><div>Could not load trip data. Make sure planner-data.js sits alongside this page.</div></div></div>';
    }
    return;
  }

  var STORE_KEY = "goa_road_trip_planner_v5";
  var LEGACY_STORE_KEY = "goa_ev_trip_planner_v4";
  var MAX_MOBILE_WP = 3;
  var VALID_RANGES = [250, 300, 350, 400];
  var VALID_VEHICLES = ["ev", "petrol", "diesel", "cng"];
  var VEHICLE_LABELS = { ev: "EV", petrol: "Petrol", diesel: "Diesel", cng: "CNG" };
  var MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  var TYPE_LABELS = {
    food: "Food & café", beach: "Beach", fort: "Fort", temple: "Temple / church",
    nature: "Nature / falls", museum: "Museum / heritage", market: "Market / walk",
    boat: "Boat / kayak", route: "En-route sight", custom: "Custom"
  };
  var LEDGER_CATS_EV = ["Charging", "Tolls", "Food", "Stay", "Activities", "Events", "Shopping", "Other"];
  var LEDGER_CATS_FUEL = ["Fuel", "Tolls", "Food", "Stay", "Activities", "Events", "Shopping", "Other"];
  var EVENT_CATS = ["New Year / NYE", "Party / Music", "Market / Festival", "Show / Cruise", "Reservation", "Other"];

  /* ── Built-in Lookups (never mutates TRIP_DATA) ── */
  var ROUTE_BY_ID = {};
  D.routes.forEach(function (r) { ROUTE_BY_ID[r.id] = r; });

  var BASE_CHARGER_BY_ID = {};
  var BASE_LEG_CHARGERS = {};
  D.chargers.forEach(function (c) {
    BASE_CHARGER_BY_ID[c.id] = c;
    (c.legs || []).forEach(function (e) {
      if (!BASE_LEG_CHARGERS[e.legId]) BASE_LEG_CHARGERS[e.legId] = [];
      BASE_LEG_CHARGERS[e.legId].push({ c: c, e: e });
    });
  });

  var BASE_ROUTE_SIGHTS = [];
  D.routes.forEach(function (r) {
    (r.sights || []).forEach(function (s) {
      BASE_ROUTE_SIGHTS.push({
        id: s.id, n: s.n, a: "R", routeId: r.id, routeName: r.short,
        loc: r.name, t: "route", easy: !!s.easy, pa: 0, durMin: s.durMin || 60,
        hrs: s.w || "", note: s.p || "", q: s.q || s.n, isRouteSight: true
      });
    });
  });

  var BASE_PLACE_BY_ID = {};
  var BASE_FOOD_BY_ID = {};
  D.places.forEach(function (p) { BASE_PLACE_BY_ID[p.id] = p; });
  BASE_ROUTE_SIGHTS.forEach(function (s) { BASE_PLACE_BY_ID[s.id] = s; });
  D.food.forEach(function (f) { BASE_FOOD_BY_ID[f.id] = f; });

  /* ── Utilities ── */
  function isMobile() { return window.innerWidth <= 720; }
  function isPlainObj(x) { return x && typeof x === "object" && !Array.isArray(x); }
  function uid(prefix) { return prefix + "-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 6); }
  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }
  function inr(n) {
    var v = Number(n);
    if (!Number.isFinite(v)) return "₹0";
    return "₹" + Math.round(v).toLocaleString("en-IN");
  }
  function plural(n, one, many) { return n + " " + (n === 1 ? one : (many || one + "s")); }
  function isEV() { return state.vehicleType === "ev"; }
  function fuelUnit() { return state.vehicleType === "cng" ? "kg" : "L"; }
  function gmapsSearch(q) {
    return "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(String(q || "Goa"));
  }
  function fuelStationMapsInfo(leg) {
    var from = (leg && leg.from ? leg.from : "Bengaluru").split(",")[0].trim();
    var to = (leg && leg.to ? leg.to : "Goa").split(",")[0].trim();
    var noun = state.vehicleType === "cng" ? "CNG stations"
      : state.vehicleType === "diesel" ? "diesel pumps"
      : "petrol pumps";
    var label = state.vehicleType === "cng" ? "Find CNG stations on Maps ↗"
      : state.vehicleType === "diesel" ? "Find diesel pumps on Maps ↗"
      : "Find petrol pumps on Maps ↗";
    return {
      label: label,
      url: gmapsSearch(noun + " on the way from " + from + " to " + to)
    };
  }
  function countRouteChargers(route) {
    var seen = {};
    var legs = route.goLegs.slice();
    route.goLegs.forEach(function (lid) { if (route.altGoLegs && route.altGoLegs[lid]) legs.push(route.altGoLegs[lid]); });
    route.backLegs.forEach(function (lid) { legs.push(lid); });
    legs.forEach(function (lid) {
      getLegChargers(lid, false).forEach(function (x) { seen[x.c.id] = true; });
    });
    return Object.keys(seen).length;
  }
  function splitRouteLinks(origin, dest, waypoints, maxWp) {
    var lim = maxWp || MAX_MOBILE_WP;
    var e = encodeURIComponent;
    var clean = (waypoints || []).filter(Boolean);
    var urls = [];
    var stops = clean.slice();
    var curOrigin = origin;
    while (stops.length > lim) {
      var wp = stops.splice(0, lim);
      var nextDest = stops.shift();
      urls.push({
        url: "https://www.google.com/maps/dir/?api=1&origin=" + e(curOrigin) + "&destination=" + e(nextDest) + "&waypoints=" + wp.map(e).join("%7C") + "&travelmode=driving",
        wpCount: wp.length
      });
      curOrigin = nextDest;
    }
    urls.push({
      url: "https://www.google.com/maps/dir/?api=1&origin=" + e(curOrigin) + "&destination=" + e(dest) + (stops.length ? "&waypoints=" + stops.map(e).join("%7C") : "") + "&travelmode=driving",
      wpCount: stops.length
    });
    return { urls: urls, totalStops: clean.length };
  }
  function fmtClock(h) {
    var tot = Math.round(((h % 24) + 24) % 24 * 60);
    var hh = Math.floor(tot / 60), mm = tot % 60;
    return (hh % 12 || 12) + ":" + (mm < 10 ? "0" : "") + mm + " " + (hh >= 12 ? "pm" : "am");
  }
  function fmtDrive(h) {
    var hh = Math.floor(h), mm = Math.round((h - hh) * 60);
    return hh + "h" + (mm ? " " + mm + "m" : "");
  }
  function parseTimeToH(str) {
    if (!str || typeof str !== "string" || str.indexOf(":") < 0) return null;
    var parts = str.split(":").map(Number);
    if (!Number.isFinite(parts[0]) || !Number.isFinite(parts[1])) return null;
    return parts[0] + parts[1] / 60;
  }
  function hToTimeInput(h) {
    var tot = Math.round(((h % 24) + 24) % 24 * 60);
    var hh = Math.floor(tot / 60), mm = tot % 60;
    return String(hh).padStart(2, "0") + ":" + String(mm).padStart(2, "0");
  }
  function isValidIso(s) {
    if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    var p = s.split("-").map(Number);
    var dt = new Date(p[0], p[1] - 1, p[2]);
    return dt.getFullYear() === p[0] && dt.getMonth() === p[1] - 1 && dt.getDate() === p[2];
  }
  function toIso(dt) {
    return dt.getFullYear() + "-" + String(dt.getMonth() + 1).padStart(2, "0") + "-" + String(dt.getDate()).padStart(2, "0");
  }
  function addDays(iso, offset) {
    var p = iso.split("-").map(Number);
    return new Date(p[0], p[1] - 1, p[2] + offset);
  }
  function fmtDate(dt) {
    return dt.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
  }
  function fmtDateShort(iso) {
    if (!isValidIso(iso)) return String(iso || "");
    var p = iso.split("-").map(Number);
    return p[2] + " " + MONTH_SHORT[p[1] - 1];
  }
  function defaultStartDate() {
    var d = new Date();
    d.setDate(d.getDate() + 7);
    return toIso(d);
  }
  function fmtCheckedDate(val) {
    if (!val) return "Undated";
    if (/^\d{4}-\d{2}-\d{2}$/.test(val)) {
      var p = val.split("-").map(Number);
      return p[2] + " " + MONTH_SHORT[p[1] - 1] + " " + p[0];
    }
    if (/^\d{4}-\d{2}$/.test(val)) {
      var p2 = val.split("-").map(Number);
      return MONTH_SHORT[p2[1] - 1] + " " + p2[0];
    }
    return String(val);
  }
  function fmtChargerCheck(c) {
    var d = c.checkedDate ? fmtCheckedDate(c.checkedDate) : "Undated";
    return c.checkedSource ? d + " · " + c.checkedSource : d;
  }
  function isOlderThan6Months(iso) {
    if (!isValidIso(iso)) return false;
    var p = iso.split("-").map(Number);
    var dt = new Date(p[0], p[1] - 1, p[2]);
    return (Date.now() - dt.getTime()) / (1000 * 60 * 60 * 24) > 183;
  }
  function fmtPeakWindow() {
    var pw = D.peakWindow;
    if (!pw) return "Peak window";
    if (pw.startMonth && pw.startDay && pw.endMonth && pw.endDay) {
      return pw.startDay + " " + MONTH_SHORT[pw.startMonth - 1] + "–" + pw.endDay + " " + MONTH_SHORT[pw.endMonth - 1];
    }
    return pw.label || "Peak window";
  }
  function isPeakNight(dt) {
    var pw = D.peakWindow;
    if (!pw) return false;
    var val = (dt.getMonth() + 1) * 100 + dt.getDate();
    var start = pw.startMonth * 100 + pw.startDay;
    var end = pw.endMonth * 100 + pw.endDay;
    return start <= end ? (val >= start && val <= end) : (val >= start || val <= end);
  }
  function kwTier(c) {
    if (c.isAC || (c.kw != null && c.kw < 30)) return "slow";
    if (c.kw == null) return "dc";
    if (c.kw >= 100) return "ultra";
    if (c.kw >= 50) return "fast";
    return "std";
  }
  function kwText(c) {
    if (c.kw == null) return "DC kW n/a";
    return (c.kwApprox ? "≈" : "") + c.kw + " kW" + (c.isAC ? " AC" : "");
  }
  function calcEvCost(km) {
    var C = D.costs;
    var kwhLo = Math.round((km / C.evRefKm) * C.evRefKwh.lo);
    var kwhHi = Math.round((km / C.evRefKm) * C.evRefKwh.hi);
    return {
      kwhLo: kwhLo, kwhHi: kwhHi,
      lo: Math.round(kwhLo * C.evPerKwh.lo),
      hi: Math.round(kwhHi * C.evPerKwh.hi)
    };
  }
  function overlapsWorkHours(stH, enH) {
    if (!state.workEnabled) return false;
    var ws = Number(state.workStartH), we = Number(state.workEndH);
    if (!Number.isFinite(ws) || !Number.isFinite(we) || we <= ws) return false;
    return stH < we && enH > ws;
  }
  function showToast(msg, undoLabel, undoFn) {
    var el = document.getElementById("toast");
    if (!el) return;
    el.innerHTML = "";
    var span = document.createElement("span");
    span.textContent = msg;
    el.appendChild(span);
    if (undoLabel && typeof undoFn === "function") {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "toast-undo";
      btn.textContent = undoLabel;
      btn.addEventListener("click", function () { hideToast(); undoFn(); });
      el.appendChild(btn);
    }
    el.classList.add("show");
    clearTimeout(showToast._t);
    showToast._t = setTimeout(hideToast, undoFn ? 5000 : 2800);
  }
  function hideToast() {
    var el = document.getElementById("toast");
    if (!el) return;
    clearTimeout(showToast._t);
    el.classList.remove("show");
  }
  function copyText(txt, okMsg) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(txt).then(function () { showToast(okMsg); }, function () { fallbackCopy(txt, okMsg); });
    } else {
      fallbackCopy(txt, okMsg);
    }
  }
  function fallbackCopy(txt, okMsg) {
    var ta = document.createElement("textarea");
    ta.value = txt;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand("copy"); showToast(okMsg); } catch (e) { showToast("Copy blocked — select text manually"); }
    document.body.removeChild(ta);
  }
  function encodeState(obj) {
    try {
      var json = JSON.stringify(obj);
      var bytes = new TextEncoder().encode(json);
      var bin = "";
      for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
      return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    } catch (e) { return ""; }
  }
  function decodeState(str) {
    try {
      var b64 = str.replace(/-/g, "+").replace(/_/g, "/");
      while (b64.length % 4) b64 += "=";
      var bin = atob(b64);
      var bytes = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return JSON.parse(new TextDecoder().decode(bytes));
    } catch (e) { return null; }
  }
  function moveInArray(arr, id, dir) {
    var idx = arr.indexOf(id);
    if (idx < 0) return arr;
    var target = idx + dir;
    if (target < 0 || target >= arr.length) return arr;
    var out = arr.slice();
    var tmp = out[idx];
    out[idx] = out[target];
    out[target] = tmp;
    return out;
  }
  function applyOrder(items, orderIds) {
    if (!Array.isArray(orderIds) || !orderIds.length) return items;
    var pos = {};
    orderIds.forEach(function (id, i) { pos[id] = i; });
    return items.slice().sort(function (a, b) {
      var pa = pos[a.id] != null ? pos[a.id] : 99999;
      var pb = pos[b.id] != null ? pos[b.id] : 99999;
      return pa !== pb ? pa - pb : 0;
    });
  }

  var PEAK_LABEL = fmtPeakWindow();
  var LAST_CHECKED_FMT = fmtCheckedDate(D.lastChecked);
  var IS_DATA_STALE = isOlderThan6Months(D.lastChecked);

  /* ── State Management ── */
  function allDefaultLegSights() {
    var map = {};
    D.routes.forEach(function (r) {
      map[r.id] = (r.sights || []).filter(function (s) {
        return !(r.id === "direct" && s.id === "rs-ctd-fort");
      }).map(function (s) { return s.id; });
    });
    return map;
  }

  function buildDefaultState() {
    return {
      startDate: defaultStartDate(),
      totalDays: 4,
      direction: "round",
      vehicleType: "ev",
      evRangeKm: D.rangeAssumptionKm || 400,
      fuelMileage: "",
      fuelPrice: "",
      workEnabled: false,
      workStartH: 9.5,
      workEndH: 18,
      workNote: "",
      goRoute: "direct",
      backRoute: "direct",
      people: 2,
      rooms: 1,
      roomsManual: false,
      seasonMode: "auto",
      foodTier: "shack",
      acts: { dolphin: true, cruise: true },
      altLegs: {},
      legOverrides: {},
      depTimes: {},
      dayMeta: {},
      chargerPicks: {},
      chargerOverrides: {},
      customChargers: [],
      hiddenChargers: {},
      chargerOrder: {},
      foodStopPicks: {},
      customFoodStops: [],
      hiddenFoodStops: {},
      legSights: allDefaultLegSights(),
      customDayStops: {},
      stays: {
        "goa-0": { tier: "mid", area: D.stays.goa.areas[0] },
        "goa-1": { tier: "mid", area: D.stays.goa.areas[0] },
        "goa-2": { tier: "mid", area: D.stays.goa.areas[0] }
      },
      stayAreaManual: {},
      customStays: [],
      hiddenStays: {},
      stayOrder: [],
      goaDays: {
        0: { area: "N", start: 9, items: ["p-aguada", "p-font", "f-ritz", "p-sinq"], manualOrder: false },
        1: { area: "S", start: 10, items: ["p-southb", "f-martin", "p-palo"], manualOrder: false }
      },
      arrivalGoaItems: {},
      placeOverrides: {},
      customPlaces: [],
      hiddenPlaces: {},
      placeOrder: [],
      foodOverrides: {},
      customFood: [],
      hiddenFood: {},
      foodOrder: [],
      events: [],
      eventOrder: [],
      hiddenEvents: {},
      customCosts: [],
      ledger: []
    };
  }

  function sanitizeState(src) {
    var def = buildDefaultState();
    if (!isPlainObj(src)) return def;
    var out = buildDefaultState();
    out.startDate = isValidIso(src.startDate) ? src.startDate : def.startDate;
    var td = Number(src.totalDays);
    out.totalDays = (Number.isFinite(td) && td >= 1 && td <= 14) ? Math.round(td) : def.totalDays;
    out.direction = (src.direction === "go" || src.direction === "round") ? src.direction : def.direction;
    out.vehicleType = VALID_VEHICLES.indexOf(src.vehicleType) >= 0 ? src.vehicleType : "ev";
    var rg = Number(src.evRangeKm);
    out.evRangeKm = VALID_RANGES.indexOf(rg) >= 0 ? rg : def.evRangeKm;
    out.fuelMileage = (src.fuelMileage !== "" && src.fuelMileage != null && Number(src.fuelMileage) > 0) ? Number(src.fuelMileage) : "";
    out.fuelPrice = (src.fuelPrice !== "" && src.fuelPrice != null && Number(src.fuelPrice) > 0) ? Number(src.fuelPrice) : "";

    out.workEnabled = !!src.workEnabled;
    if (Number.isFinite(Number(src.workStartH))) out.workStartH = Math.max(0, Math.min(23.5, Number(src.workStartH)));
    if (Number.isFinite(Number(src.workEndH))) out.workEndH = Math.max(0.5, Math.min(24, Number(src.workEndH)));
    out.workNote = typeof src.workNote === "string" ? src.workNote.slice(0, 200) : "";

    out.goRoute = (typeof src.goRoute === "string" && ROUTE_BY_ID[src.goRoute]) ? src.goRoute : def.goRoute;
    out.backRoute = (typeof src.backRoute === "string" && ROUTE_BY_ID[src.backRoute]) ? src.backRoute : def.backRoute;
    var ppl = Number(src.people);
    out.people = (Number.isFinite(ppl) && ppl >= 1 && ppl <= 20) ? Math.round(ppl) : def.people;
    out.roomsManual = !!src.roomsManual;
    var rms = Number(src.rooms);
    out.rooms = (Number.isFinite(rms) && rms >= 1 && rms <= 10) ? Math.round(rms) : Math.max(1, Math.ceil(out.people / 2));
    if (src.seasonMode === "auto" || src.seasonMode === "regular" || src.seasonMode === "peak") out.seasonMode = src.seasonMode;
    out.foodTier = (typeof src.foodTier === "string" && D.costs.goaFoodPerMeal[src.foodTier]) ? src.foodTier : def.foodTier;

    if (isPlainObj(src.acts)) out.acts = Object.assign({}, src.acts);
    if (isPlainObj(src.altLegs)) out.altLegs = Object.assign({}, src.altLegs);
    if (isPlainObj(src.legOverrides)) out.legOverrides = Object.assign({}, src.legOverrides);
    if (isPlainObj(src.depTimes)) out.depTimes = Object.assign({}, src.depTimes);
    if (isPlainObj(src.dayMeta)) out.dayMeta = Object.assign({}, src.dayMeta);
    if (isPlainObj(src.chargerPicks)) out.chargerPicks = JSON.parse(JSON.stringify(src.chargerPicks));
    if (isPlainObj(src.chargerOverrides)) out.chargerOverrides = JSON.parse(JSON.stringify(src.chargerOverrides));
    if (Array.isArray(src.customChargers)) out.customChargers = src.customChargers.filter(isPlainObj);
    if (isPlainObj(src.hiddenChargers)) out.hiddenChargers = Object.assign({}, src.hiddenChargers);
    if (isPlainObj(src.chargerOrder)) out.chargerOrder = JSON.parse(JSON.stringify(src.chargerOrder));
    if (isPlainObj(src.foodStopPicks)) out.foodStopPicks = JSON.parse(JSON.stringify(src.foodStopPicks));
    if (Array.isArray(src.customFoodStops)) out.customFoodStops = src.customFoodStops.filter(isPlainObj);
    if (isPlainObj(src.hiddenFoodStops)) out.hiddenFoodStops = Object.assign({}, src.hiddenFoodStops);
    if (isPlainObj(src.legSights)) out.legSights = JSON.parse(JSON.stringify(src.legSights));
    if (isPlainObj(src.customDayStops)) out.customDayStops = JSON.parse(JSON.stringify(src.customDayStops));
    if (isPlainObj(src.stays)) out.stays = JSON.parse(JSON.stringify(src.stays));
    if (isPlainObj(src.stayAreaManual)) out.stayAreaManual = Object.assign({}, src.stayAreaManual);
    if (Array.isArray(src.customStays)) out.customStays = src.customStays.filter(isPlainObj);
    if (isPlainObj(src.hiddenStays)) out.hiddenStays = Object.assign({}, src.hiddenStays);
    if (Array.isArray(src.stayOrder)) out.stayOrder = src.stayOrder.filter(function (x) { return typeof x === "string"; });
    if (isPlainObj(src.goaDays)) out.goaDays = JSON.parse(JSON.stringify(src.goaDays));
    if (isPlainObj(src.arrivalGoaItems)) out.arrivalGoaItems = JSON.parse(JSON.stringify(src.arrivalGoaItems));
    if (isPlainObj(src.placeOverrides)) out.placeOverrides = JSON.parse(JSON.stringify(src.placeOverrides));
    if (Array.isArray(src.customPlaces)) out.customPlaces = src.customPlaces.filter(isPlainObj);
    if (isPlainObj(src.hiddenPlaces)) out.hiddenPlaces = Object.assign({}, src.hiddenPlaces);
    if (Array.isArray(src.placeOrder)) out.placeOrder = src.placeOrder.filter(function (x) { return typeof x === "string"; });
    if (isPlainObj(src.foodOverrides)) out.foodOverrides = JSON.parse(JSON.stringify(src.foodOverrides));
    if (Array.isArray(src.customFood)) out.customFood = src.customFood.filter(isPlainObj);
    if (isPlainObj(src.hiddenFood)) out.hiddenFood = Object.assign({}, src.hiddenFood);
    if (Array.isArray(src.foodOrder)) out.foodOrder = src.foodOrder.filter(function (x) { return typeof x === "string"; });
    if (Array.isArray(src.events)) out.events = src.events.filter(isPlainObj);
    if (Array.isArray(src.eventOrder)) out.eventOrder = src.eventOrder.filter(function (x) { return typeof x === "string"; });
    if (isPlainObj(src.hiddenEvents)) out.hiddenEvents = Object.assign({}, src.hiddenEvents);
    if (Array.isArray(src.customCosts)) out.customCosts = src.customCosts.filter(isPlainObj);
    if (Array.isArray(src.ledger)) out.ledger = src.ledger.filter(isPlainObj);
    return out;
  }

  function saveLocal(showMsg) {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(state));
      var ind = document.getElementById("save-indicator");
      if (ind) {
        var now = new Date();
        ind.textContent = "Saved " + String(now.getHours()).padStart(2, "0") + ":" + String(now.getMinutes()).padStart(2, "0");
      }
      if (showMsg) showToast("Plan saved in this browser");
    } catch (e) {
      var ind2 = document.getElementById("save-indicator");
      if (ind2) ind2.textContent = "Session only";
      if (showMsg) showToast("Browser storage unavailable — export a JSON file instead");
    }
  }

  /* ── Router & UI state ── */
  var PAGE_BATCH = 10;
  var ui = {
    view: "home",
    routeTab: "picker",      // picker | all-chargers | apps
    routeChargersId: null,   // route id when viewing #chargers-<id>
    setupOpen: false,
    placeFilter: { area: "all", kind: "all", easy: false, q: "", showHidden: false },
    foodFilter: { area: "all", q: "", showHidden: false },
    eventFilter: { q: "", showHidden: false },
    stayFilter: { showHidden: false },
    stripFilters: {},
    foodStopShowHidden: {},
    ledgerFilter: { cat: "all" },
    openAccKeys: {},
    flashId: null,
    searchActiveIdx: -1,
    placeLimit: PAGE_BATCH,
    foodLimit: PAGE_BATCH
  };

  function parseHash(raw) {
    var h = (raw || "").replace(/^#/, "");
    if (!h || h === "home") return { view: "home" };
    if (h.indexOf("plan=") === 0) return { sharePayload: h.slice(5) };
    if (h === "trip") return { view: "home", openSetup: true };
    if (h === "route") return { view: "route", routeTab: "picker" };
    if (h === "all-chargers") return { view: "route", routeTab: "all-chargers", routeChargersId: null };
    if (h.indexOf("chargers-") === 0) {
      var crid = h.slice(9);
      if (ROUTE_BY_ID[crid]) return { view: "route", routeTab: "all-chargers", routeChargersId: crid };
      return { view: "route", routeTab: "all-chargers", routeChargersId: null };
    }
    if (h === "apps") return { view: "route", routeTab: "apps" };
    if (h === "goa" || h === "places") return { view: "places" };
    if (h === "restaurants") return { view: "restaurants" };
    if (h === "events") return { view: "events" };
    if (h === "stays") return { view: "stays" };
    if (h === "costs") return { view: "costs" };
    if (h === "ledger") return { view: "ledger" };
    if (h === "plan") return { view: "plan" };
    if (h === "sources") return { view: "sources" };
    return { view: "home" };
  }

  function loadInitialState() {
    var parsedHash = parseHash(window.location.hash);
    if (parsedHash.sharePayload) {
      var shared = decodeState(parsedHash.sharePayload);
      try { history.replaceState(null, "", window.location.pathname + window.location.search + "#home"); } catch (e) {}
      if (shared) {
        var st = sanitizeState(shared);
        try { localStorage.setItem(STORE_KEY, JSON.stringify(st)); } catch (e) {}
        setTimeout(function () { showToast("Loaded shared plan (saved locally)"); }, 120);
        return st;
      }
      setTimeout(function () { showToast("Share link was damaged — loaded default plan"); }, 120);
    }
    try {
      var raw = localStorage.getItem(STORE_KEY) || localStorage.getItem(LEGACY_STORE_KEY);
      if (raw) {
        var saved = JSON.parse(raw);
        if (saved) return sanitizeState(saved);
      }
    } catch (e) {}
    return buildDefaultState();
  }

  var state = loadInitialState();

  function applyInitialHash() {
    var parsed = parseHash(window.location.hash);
    ui.view = parsed.view || "home";
    if (parsed.routeTab) ui.routeTab = parsed.routeTab;
    ui.routeChargersId = parsed.routeChargersId || null;
    if (ui.routeChargersId) state.vehicleType = "ev";
    if (parsed.openSetup) ui.setupOpen = true;
  }
  applyInitialHash();

  function goToView(view, opts) {
    opts = opts || {};
    hideToast();
    ui.view = view;
    if (opts.routeTab) ui.routeTab = opts.routeTab;
    if (Object.prototype.hasOwnProperty.call(opts, "routeChargersId")) {
      ui.routeChargersId = opts.routeChargersId || null;
    } else if (view !== "route" || ui.routeTab !== "all-chargers") {
      ui.routeChargersId = null;
    }
    if (opts.openSetup) ui.setupOpen = true;
    var hash = view === "route" && ui.routeTab === "all-chargers"
      ? (ui.routeChargersId ? "#chargers-" + ui.routeChargersId : "#all-chargers")
      : view === "route" && ui.routeTab === "apps" ? "#apps"
      : "#" + view;
    try {
      if (window.location.hash !== hash) history.pushState(null, "", hash);
    } catch (e) { window.location.hash = hash; }
    render();
    if (opts.flashId) {
      flashTarget(opts.flashId);
    } else if (view === "route" && ui.routeTab === "all-chargers" && ui.routeChargersId) {
      scrollToFocusedFirstCharger();
    } else if (opts.openSetup) {
      setTimeout(function () {
        var el = document.getElementById("trip-setup-panel");
        if (el) el.scrollIntoView({ behavior: "instant", block: "start" });
      }, 40);
    } else {
      window.scrollTo({ top: 0, behavior: "instant" });
    }
  }

  function scrollToFocusedFirstCharger() {
    if (!ui.routeChargersId || ui.view !== "route" || ui.routeTab !== "all-chargers") return;
    requestAnimationFrame(function () {
      var activePill = document.querySelector(".route-charger-nav .chip.active");
      if (activePill && activePill.scrollIntoView) {
        try { activePill.scrollIntoView({ behavior: "instant", block: "nearest", inline: "center" }); } catch (e) {}
      }
      var legEl = document.getElementById("focused-route-chargers");
      var cardEl = legEl
        ? (legEl.querySelector(".ch-mrow") && window.innerWidth <= 720
            ? legEl.querySelector(".ch-mrow")
            : legEl.querySelector(".cs-node") || legEl)
        : null;
      if (!legEl) return;
      var topBar = document.querySelector(".appbar");
      var siteBarH = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--site-bar-h")) || 0;
      var appBarH = topBar ? topBar.getBoundingClientRect().height : 0;
      var y = Math.max(0, window.scrollY + legEl.getBoundingClientRect().top - siteBarH - appBarH - 8);
      window.scrollTo({ top: y, behavior: "instant" });
      if (window.innerWidth <= 720 && cardEl && cardEl !== legEl) {
        var cRect = cardEl.getBoundingClientRect();
        var mobileNavH = 68;
        if (cRect.bottom > window.innerHeight - mobileNavH) {
          var y2 = Math.max(0, window.scrollY + cRect.top - siteBarH - appBarH - 10);
          window.scrollTo({ top: y2, behavior: "instant" });
        }
      }
    });
  }

  function swapInOrder(allIds, orderArr, idA, idB) {
    var base = Array.isArray(orderArr) && orderArr.length ? applyOrder(allIds.map(function (id) { return { id: id }; }), orderArr).map(function (x) { return x.id; }) : allIds.slice();
    var iA = base.indexOf(idA), iB = base.indexOf(idB);
    if (iA < 0 || iB < 0) return base;
    var tmp = base[iA];
    base[iA] = base[iB];
    base[iB] = tmp;
    return base;
  }

  function flashTarget(id) {
    setTimeout(function () {
      var el = document.getElementById(id);
      if (el && el.offsetParent === null) {
        var alt = document.getElementById(id + "-m");
        if (alt && alt.offsetParent !== null) el = alt;
      }
      if (!el) return;
      var p = el.closest("details");
      while (p) {
        p.open = true;
        var ak = p.getAttribute("data-acc-key");
        if (ak) ui.openAccKeys[ak] = true;
        p = p.parentElement ? p.parentElement.closest("details") : null;
      }
      if (el.tagName === "DETAILS") el.open = true;
      requestAnimationFrame(function () {
        el.scrollIntoView({ behavior: "instant", block: "center" });
        el.classList.remove("is-flash");
        void el.offsetWidth;
        el.classList.add("is-flash");
      });
    }, 50);
  }

  /* ── Data Accessors (Built-in + Overrides + Custom + Order + Hidden) ── */
  function getEffectiveLeg(legId) {
    var base = D.legs[legId];
    if (!base) return null;
    var ov = state.legOverrides[legId] || {};
    return Object.assign({}, base, {
      km: ov.km != null && Number(ov.km) > 0 ? Number(ov.km) : base.km,
      driveH: ov.driveH != null && Number(ov.driveH) > 0 ? Number(ov.driveH) : base.driveH,
      customNote: ov.note || ""
    });
  }

  function getAllChargers(includeHidden) {
    var list = D.chargers.map(function (c) {
      var ov = state.chargerOverrides[c.id] || {};
      var merged = Object.assign({}, c, ov, { isCustom: false, hidden: !!state.hiddenChargers[c.id] });
      return merged;
    });
    (state.customChargers || []).forEach(function (c) {
      list.push(Object.assign({}, c, { isCustom: true, hidden: !!state.hiddenChargers[c.id] }));
    });
    return includeHidden ? list : list.filter(function (c) { return !c.hidden; });
  }

  function getChargerById(id) {
    var all = getAllChargers(true);
    for (var i = 0; i < all.length; i++) if (all[i].id === id) return all[i];
    return null;
  }

  function getLegChargers(legId, includeHidden) {
    var all = getAllChargers(includeHidden);
    var out = [];
    all.forEach(function (c) {
      (c.legs || []).forEach(function (e) {
        if (e.legId === legId) out.push({ c: c, e: e });
      });
    });
    out.sort(function (a, b) { return a.e.km - b.e.km; });
    var order = state.chargerOrder[legId];
    if (Array.isArray(order) && order.length) {
      var pos = {};
      order.forEach(function (id, i) { pos[id] = i; });
      out.sort(function (a, b) {
        var pa = pos[a.c.id] != null ? pos[a.c.id] : 99999;
        var pb = pos[b.c.id] != null ? pos[b.c.id] : 99999;
        return pa !== pb ? pa - pb : a.e.km - b.e.km;
      });
    }
    return out;
  }

  function isRealFoodText(txt) {
    if (!txt) return false;
    var s = String(txt).toLowerCase();
    if (s.indexOf("no restaurant") >= 0) return false;
    if (s.indexOf("none at ") >= 0) return false;
    if (s.indexOf("eat in ") >= 0) return false;
    if (s.indexOf("tea only") >= 0) return false;
    if (s.indexOf("fuel station") >= 0) return false;
    if (s.indexOf("supermarket") >= 0) return false;
    if (s.indexOf("store;") >= 0) return false;
    return true;
  }

  function cleanFoodStopName(rawName) {
    // Strip EV network prefixes and NH numbers so non-EV drivers only see the actual restaurant / hotel / café!
    var s = String(rawName || "")
      .replace(/^(Statiq|Charge_in\s*&\s*Zeon|Charge_in|Zeon\s*×\s*TATA\.ev|Zeon\s*&\s*Relux|Zeon|Tata Power|ChargeZone|Jio-bp Pulse|Jio-bp|GLIDA|Shell Recharge|Mahindra Charge_in|Relux|HP e-Charge|BPCL|HPCL|Tecell|EV Mithra|Indian Oil),?\s*/i, "")
      .replace(/,\s*NH\s*\d+\b/gi, "")
      .replace(/\s*\(\s*NH\s*\d+\s*\)/gi, "")
      .replace(/\bNH\s*\d+\s+/gi, "")
      .replace(/\s*\(AC\)/gi, "")
      .replace(/\s{2,}/g, " ")
      .replace(/,\s*\)/g, ")")
      .trim();
    return s || rawName;
  }

  function getLegFoodStops(legId, includeHidden) {
    var seenKeys = {};
    var seenCoords = {};
    var candidates = [];
    D.chargers.forEach(function (c) {
      if (!isRealFoodText(c.food)) return;
      (c.legs || []).forEach(function (e) {
        if (e.legId !== legId) return;
        candidates.push({ c: c, e: e });
      });
    });
    // Prefer planned primary entries & non-secondary ("same stop" / "next door") entries first
    candidates.sort(function (a, b) {
      var aSec = /same stop|next door/i.test(a.c.food || "") ? 1 : 0;
      var bSec = /same stop|next door/i.test(b.c.food || "") ? 1 : 0;
      if (aSec !== bSec) return aSec - bSec;
      var aPlan = a.e.planned ? 0 : 1, bPlan = b.e.planned ? 0 : 1;
      if (aPlan !== bPlan) return aPlan - bPlan;
      return a.e.km - b.e.km;
    });
    var out = [];
    candidates.forEach(function (item) {
      var c = item.c, e = item.e;
      var cleanN = cleanFoodStopName(c.name);
      var qKey = String(c.q || "").trim().toLowerCase();
      if (qKey && seenCoords[qKey]) return;
      if (/same stop|next door/i.test(c.food || "") && out.some(function (x) { return Math.abs(x.km - e.km) <= 3; })) return;
      var dedupeKey = cleanN.toLowerCase().slice(0, 18) + "-" + Math.round(e.km / 5);
      if (seenKeys[dedupeKey]) return;
      if (qKey) seenCoords[qKey] = true;
      seenKeys[dedupeKey] = true;
      out.push({
        id: "fs-" + c.id,
        name: cleanN,
        km: e.km,
        food: c.food,
        washroom: !!c.washroom,
        q: c.q,
        planned: !!e.planned,
        stopType: e.stopType === "meal" ? "meal" : "break",
        note: "",
        isCustom: false,
        hidden: !!state.hiddenFoodStops["fs-" + c.id]
      });
    });
    (state.customFoodStops || []).forEach(function (fs) {
      if (fs.legId === legId) {
        out.push(Object.assign({}, fs, { isCustom: true, hidden: !!state.hiddenFoodStops[fs.id] }));
      }
    });
    out.sort(function (a, b) { return a.km - b.km; });
    return includeHidden ? out : out.filter(function (x) { return !x.hidden; });
  }

  function getAllPlaces(includeHidden) {
    var list = [];
    (state.customPlaces || []).forEach(function (p) {
      list.push(Object.assign({ kind: "place", isCustom: true, isRouteSight: false }, p, { hidden: !!state.hiddenPlaces[p.id] }));
    });
    D.places.forEach(function (p) {
      var ov = state.placeOverrides[p.id] || {};
      list.push(Object.assign({ kind: "place", isCustom: false, isRouteSight: false }, p, ov, { hidden: !!state.hiddenPlaces[p.id] }));
    });
    BASE_ROUTE_SIGHTS.forEach(function (s) {
      var ov = state.placeOverrides[s.id] || {};
      list.push(Object.assign({ kind: "place", isCustom: false, isRouteSight: true }, s, ov, { hidden: !!state.hiddenPlaces[s.id] }));
    });
    list = applyOrder(list, state.placeOrder);
    return includeHidden ? list : list.filter(function (x) { return !x.hidden; });
  }

  function getAllRestaurants(includeHidden) {
    var list = [];
    (state.customFood || []).forEach(function (f) {
      list.push(Object.assign({ kind: "food", t: "food", easy: true, isCustom: true }, f, { hidden: !!state.hiddenFood[f.id] }));
    });
    D.food.forEach(function (f) {
      var ov = state.foodOverrides[f.id] || {};
      list.push(Object.assign({ kind: "food", t: "food", easy: true, isCustom: false }, f, ov, { hidden: !!state.hiddenFood[f.id] }));
    });
    list = applyOrder(list, state.foodOrder);
    return includeHidden ? list : list.filter(function (x) { return !x.hidden; });
  }

  function getGoaItemById(id) {
    var places = getAllPlaces(true);
    for (var i = 0; i < places.length; i++) if (places[i].id === id) return places[i];
    var foods = getAllRestaurants(true);
    for (var j = 0; j < foods.length; j++) if (foods[j].id === id) return foods[j];
    var evs = getAllEvents(true);
    for (var k = 0; k < evs.length; k++) if (evs[k].id === id) return Object.assign({ kind: "event", n: evs[k].title, loc: evs[k].venue || evs[k].area || "Goa", q: evs[k].q || evs[k].venue || evs[k].title }, evs[k]);
    return null;
  }

  function getAllEvents(includeHidden) {
    var list = (state.events || []).map(function (ev) {
      return Object.assign({}, ev, { hidden: !!state.hiddenEvents[ev.id] });
    });
    list = applyOrder(list, state.eventOrder);
    return includeHidden ? list : list.filter(function (x) { return !x.hidden; });
  }

  function getAllCustomStays(includeHidden) {
    var list = (state.customStays || []).map(function (st) {
      return Object.assign({}, st, { hidden: !!state.hiddenStays[st.id] });
    });
    list = applyOrder(list, state.stayOrder);
    return includeHidden ? list : list.filter(function (x) { return !x.hidden; });
  }

  function stayAreaMapsQuery(stayTypeKey, areaLabel) {
    var clean = String(areaLabel || "").replace(/^North Goa\s*\(|\)$|^South Goa\s*\(/gi, "").replace(/\)$/, "").split("/")[0].trim();
    if (stayTypeKey === "goa") return clean + ", Goa";
    if (stayTypeKey === "hampi") return clean + ", Karnataka";
    if (stayTypeKey === "gokarna") return "Gokarna, Karnataka";
    if (stayTypeKey === "dandeli") return clean + ", Dandeli, Karnataka";
    if (stayTypeKey === "shimoga") return "Shivamogga, Karnataka";
    if (stayTypeKey === "bhadra") return "The River Tern Lodge, Bhadra, Karnataka";
    if (stayTypeKey === "coast") return "Murudeshwar, Karnataka";
    return clean;
  }

  /* ── Backup & Gap Helpers (EV mode) ── */
  function findBackupCharger(legId, chargerId, km) {
    var pool = getLegChargers(legId, false).filter(function (x) {
      return x.c.id !== chargerId && x.c.status === "working" && x.e.km >= km - 70 && x.e.km <= km + 70;
    });
    if (!pool.length) return null;
    pool.sort(function (a, b) {
      var da = Math.abs(a.e.km - km), db = Math.abs(b.e.km - km);
      if (da !== db) return da - db;
      var aAhead = a.e.km >= km ? 0 : 1, bAhead = b.e.km >= km ? 0 : 1;
      if (aAhead !== bAhead) return aAhead - bAhead;
      return (b.c.kw || 0) - (a.c.kw || 0);
    });
    return pool[0];
  }
  function fmtBackupShort(bk, fromKm) {
    if (!bk) return "No nearby backup listed: leave the previous stop with enough charge to skip this one.";
    var distTag = "";
    if (typeof fromKm === "number") {
      var diff = Math.round(bk.e.km - fromKm);
      if (diff !== 0) distTag = " · " + Math.abs(diff) + " km " + (diff > 0 ? "ahead" : "behind");
    }
    return bk.c.name + " (km " + bk.e.km + ", " + kwText(bk.c) + " · working" + distTag + ")";
  }
  function computeLegGaps(leg, selectedEvents, rangeKm) {
    if (!isEV()) return { maxGap: 0, maxFrom: "", maxTo: "", flagged: [], warnKm: 9999, badKm: 9999 };
    var pts = [{ km: 0, label: leg.from.split(",")[0] }];
    selectedEvents.forEach(function (ev) {
      if (ev.kind === "charger") pts.push({ km: ev.km, label: ev.c.name.split(",")[0] });
    });
    pts.push({ km: leg.km, label: leg.to.split(",")[0] });
    var warnKm = Math.round(rangeKm * 0.70);
    var badKm = Math.round(rangeKm * 0.85);
    var maxGap = 0, maxFrom = "", maxTo = "";
    var flagged = [];
    for (var i = 0; i < pts.length - 1; i++) {
      var gap = Math.max(0, pts[i + 1].km - pts[i].km);
      if (gap > maxGap) { maxGap = gap; maxFrom = pts[i].label; maxTo = pts[i + 1].label; }
      if (gap > warnKm) {
        flagged.push({
          km: gap, from: pts[i].label, to: pts[i + 1].label,
          fromKm: pts[i].km, toKm: pts[i + 1].km,
          level: gap > badKm ? "bad" : "warn"
        });
      }
    }
    return { maxGap: maxGap, maxFrom: maxFrom, maxTo: maxTo, flagged: flagged, warnKm: warnKm, badKm: badKm };
  }

  /* ── Schedule & Timelines ── */
  function ensureLegDefaults(legId) {
    if (isEV()) {
      if (!isPlainObj(state.chargerPicks[legId])) {
        var m = {};
        getLegChargers(legId, false).forEach(function (x) {
          if (x.e.planned && x.c.status !== "closed") m[x.c.id] = x.e.stopType || "meal";
        });
        state.chargerPicks[legId] = m;
      } else {
        Object.keys(state.chargerPicks[legId]).forEach(function (cid) {
          var ch = getChargerById(cid);
          if (!ch || ch.status === "closed" || ch.hidden) delete state.chargerPicks[legId][cid];
        });
      }
    } else {
      if (!isPlainObj(state.foodStopPicks[legId])) {
        var fm = {};
        getLegFoodStops(legId, false).forEach(function (fs) {
          if (fs.planned) fm[fs.id] = fs.stopType === "meal" ? "meal" : "break";
        });
        state.foodStopPicks[legId] = fm;
      }
    }
  }
  function ensureGoaDay(idx) {
    if (!isPlainObj(state.goaDays[idx]) || !Array.isArray(state.goaDays[idx].items)) {
      state.goaDays[idx] = { area: idx % 2 === 0 ? "N" : "S", start: 9, items: [], manualOrder: false };
    }
    return state.goaDays[idx];
  }
  function ensureStay(stayKey, stayTypeKey, prevStay, preferredArea) {
    var def = D.stays[stayTypeKey];
    if (!def) return null;
    var defaultTierId = def.defaultTier && def.tiers.some(function (t) { return t.id === def.defaultTier; }) ? def.defaultTier : def.tiers[0].id;
    var cur = state.stays[stayKey];
    if (!isPlainObj(cur)) {
      cur = {
        tier: prevStay && def.tiers.some(function (t) { return t.id === prevStay.tier; }) ? prevStay.tier : defaultTierId,
        area: (preferredArea && def.areas.indexOf(preferredArea) >= 0) ? preferredArea : (prevStay && def.areas.indexOf(prevStay.area) >= 0 ? prevStay.area : def.areas[0])
      };
      state.stays[stayKey] = cur;
    } else if (preferredArea && (!state.stayAreaManual || !state.stayAreaManual[stayKey]) && def.areas.indexOf(preferredArea) >= 0) {
      cur.area = preferredArea;
    }
    if (!def.tiers.some(function (t) { return t.id === cur.tier; })) cur.tier = defaultTierId;
    if (def.areas.indexOf(cur.area) < 0) cur.area = def.areas[0];
    return cur;
  }
  function getActiveLegId(route, baseLegId) {
    if (route.altGoLegs && route.altGoLegs[baseLegId] && state.altLegs[baseLegId]) return route.altGoLegs[baseLegId];
    return baseLegId;
  }

  function buildSchedule() {
    var goR = ROUTE_BY_ID[state.goRoute] || D.routes[0];
    var backR = state.direction === "round" ? (ROUTE_BY_ID[state.backRoute] || D.routes[0]) : null;
    var goLegObjs = goR.goLegs.map(function (bid) { return { baseId: bid, leg: getEffectiveLeg(getActiveLegId(goR, bid)), route: goR, kind: "go" }; });
    var backLegObjs = backR ? backR.backLegs.map(function (bid) { return { baseId: bid, leg: getEffectiveLeg(bid), route: backR, kind: "back" }; }) : [];

    var minDriveDays = goLegObjs.length + backLegObjs.length;
    var effectiveTotal = Math.max(minDriveDays, Math.min(14, Number(state.totalDays) || minDriveDays));
    var goaDaysCount = effectiveTotal - minDriveDays;

    var schedule = [];
    var dayIdx = 0;
    var goaNightIdx = 0;
    var lastGoaStay = null;

    goLegObjs.forEach(function (obj) {
      ensureLegDefaults(obj.leg.id);
      var nightType = obj.leg.nightKey;
      var stayKey = null;
      if (nightType === "goa") {
        stayKey = "goa-" + goaNightIdx++;
        lastGoaStay = ensureStay(stayKey, "goa", lastGoaStay, obj.leg.arrivalArea || null);
      } else if (nightType) {
        stayKey = "go-" + nightType;
        ensureStay(stayKey, nightType, null, null);
      }
      schedule.push({
        type: "drive", kind: "go", dayNum: dayIdx + 1, dayKey: "leg-" + obj.leg.id,
        date: addDays(state.startDate, dayIdx), isoDate: toIso(addDays(state.startDate, dayIdx)),
        route: obj.route, leg: obj.leg, baseLegId: obj.baseId,
        nightType: nightType, stayKey: stayKey
      });
      dayIdx++;
    });

    for (var g = 0; g < goaDaysCount; g++) {
      var gDay = ensureGoaDay(g);
      var gStayKey = "goa-" + goaNightIdx++;
      var isLastGoaNight = (g === goaDaysCount - 1) && backLegObjs.length > 0;
      var dayZoneArea = gDay.area === "S" ? D.stays.goa.areas[2] : D.stays.goa.areas[0];
      var prefGoaArea = isLastGoaNight && backLegObjs[0].leg.departArea ? backLegObjs[0].leg.departArea : dayZoneArea;
      lastGoaStay = ensureStay(gStayKey, "goa", lastGoaStay, prefGoaArea);
      schedule.push({
        type: "goa", goaIdx: g, dayNum: dayIdx + 1, dayKey: "goa-" + g,
        date: addDays(state.startDate, dayIdx), isoDate: toIso(addDays(state.startDate, dayIdx)),
        nightType: "goa", stayKey: gStayKey
      });
      dayIdx++;
    }

    backLegObjs.forEach(function (obj) {
      ensureLegDefaults(obj.leg.id);
      var nightType = obj.leg.nightKey;
      var stayKey = nightType ? "back-" + nightType : null;
      if (stayKey) ensureStay(stayKey, nightType, state.stays["go-" + nightType] || null, null);
      schedule.push({
        type: "drive", kind: "back", dayNum: dayIdx + 1, dayKey: "leg-" + obj.leg.id,
        date: addDays(state.startDate, dayIdx), isoDate: toIso(addDays(state.startDate, dayIdx)),
        route: obj.route, leg: obj.leg, baseLegId: obj.baseId,
        nightType: nightType, stayKey: stayKey
      });
      dayIdx++;
    });

    return {
      days: schedule, goR: goR, backR: backR,
      goaDaysCount: goaDaysCount, goaNightCount: goaNightIdx,
      minDriveDays: minDriveDays, requestedDays: Number(state.totalDays) || minDriveDays, effectiveTotal: effectiveTotal
    };
  }

  function computeDriveTimeline(day) {
    var leg = day.leg;
    var userDep = state.depTimes[leg.id] != null ? Number(state.depTimes[leg.id]) : leg.defaultDep;
    var avgSpeed = leg.km / Math.max(0.5, leg.driveH);
    var selSightIds = state.legSights[day.route.id] || [];
    var beforeSights = [], onRouteSights = [], afterSights = [];

    (day.route.sights || []).forEach(function (s) {
      if (state.hiddenPlaces[s.id]) return;
      if (selSightIds.indexOf(s.id) < 0) return;
      var ov = state.placeOverrides[s.id] || {};
      var effS = Object.assign({}, s, { n: ov.n || s.n, durMin: ov.durMin || s.durMin, q: ov.q || s.q, w: ov.hrs || s.w });
      var pl = (s.placements || []).filter(function (p) { return p.legId === leg.id; })[0];
      if (!pl) return;
      var merged = {
        s: effS, km: pl.km, at: pl.at,
        startH: pl.startH != null ? pl.startH : s.startH,
        winStart: pl.winStart != null ? pl.winStart : s.winStart,
        winEnd: pl.winEnd != null ? pl.winEnd : s.winEnd
      };
      if (pl.at === "before") beforeSights.push(merged);
      else if (pl.at === "after") afterSights.push(merged);
      else if (typeof pl.km === "number") onRouteSights.push(merged);
    });

    // Include reader-added custom day stops on this drive day
    var customStops = (state.customDayStops[day.dayKey] || []).filter(function (st) { return !st.hidden; });
    beforeSights.sort(function (a, b) { return (a.startH || 7) - (b.startH || 7); });
    afterSights.sort(function (a, b) { return (a.startH || 14) - (b.startH || 14); });

    var timeline = [];
    var driveStart = userDep;

    if (beforeSights.length) {
      var cursor = Math.min(userDep, beforeSights[0].startH != null ? beforeSights[0].startH : userDep);
      beforeSights.forEach(function (m) {
        var s = m.s;
        var st = m.startH != null ? Math.max(cursor, m.startH) : cursor;
        var dur = (s.durMin || 60) / 60;
        var en = st + dur;
        var warn = "";
        if (m.winEnd != null && st >= m.winEnd) warn = "Past window (" + s.w + ")";
        else if (m.winStart != null && st < m.winStart - 0.01) warn = "Before opening (" + s.w + ")";
        else if (m.winEnd != null && en > m.winEnd + 0.01) warn = "Runs past " + fmtClock(m.winEnd);
        timeline.push({ kind: "sight", time: fmtClock(st) + "–" + fmtClock(en), stH: st, enH: en, title: s.n, sub: s.w + " · ~" + (s.durMin || 60) + " min", warn: warn, workWarn: overlapsWorkHours(st, en), q: s.q });
        cursor = en;
      });
      if (cursor > driveStart) driveStart = cursor;
    }

    customStops.filter(function (st) { return st.at === "before"; }).forEach(function (cs) {
      var stH = cs.timeH != null ? cs.timeH : driveStart;
      var enH = stH + (cs.durMin || 45) / 60;
      timeline.push({ kind: "custom", customId: cs.id, time: fmtClock(stH) + "–" + fmtClock(enH), stH: stH, enH: enH, title: cs.name, sub: "Custom stop · ~" + (cs.durMin || 45) + " min" + (cs.note ? " · " + cs.note : ""), workWarn: overlapsWorkHours(stH, enH), q: cs.q || cs.name });
      if (enH > driveStart) driveStart = enH;
    });

    var startSub = isEV()
      ? ((leg.startSoc || "Leave charged") + (beforeSights.length && driveStart > userDep ? " (shifted after morning visit)" : ""))
      : "Full tank recommended" + (beforeSights.length && driveStart > userDep ? " (shifted after morning visit)" : "");
    timeline.push({ kind: "start", time: fmtClock(driveStart), stH: driveStart, enH: driveStart, title: "Depart: " + leg.from.split(",")[0], sub: startSub, q: leg.from });

    var routeEvents = [];
    if (isEV()) {
      var picks = state.chargerPicks[leg.id] || {};
      getLegChargers(leg.id, false).forEach(function (x) {
        var mode = picks[x.c.id];
        if (!mode || x.c.status === "closed") return;
        var durMin = mode === "meal" ? D.mealChargeMin : D.topupMin;
        routeEvents.push({ kind: "charger", km: x.e.km, durMin: durMin, mode: mode, c: x.c, e: x.e, q: x.c.q });
      });
    } else {
      var fpicks = state.foodStopPicks[leg.id] || {};
      getLegFoodStops(leg.id, false).forEach(function (fs) {
        var mode = fpicks[fs.id];
        if (!mode) return;
        var durMin = mode === "meal" ? 45 : 20;
        routeEvents.push({ kind: "foodstop", km: fs.km, durMin: durMin, mode: mode, fs: fs, q: fs.q });
      });
    }

    onRouteSights.forEach(function (m) {
      routeEvents.push({ kind: "sight", km: m.km, durMin: m.s.durMin || 45, s: m.s, m: m, q: m.s.q });
    });
    customStops.filter(function (st) { return st.at === "enroute"; }).forEach(function (cs) {
      routeEvents.push({ kind: "custom", customId: cs.id, km: Number(cs.km) || Math.round(leg.km / 2), durMin: cs.durMin || 45, cs: cs, q: cs.q || cs.name });
    });
    routeEvents.sort(function (a, b) { return a.km - b.km; });

    var gapInfo = computeLegGaps(leg, routeEvents, state.evRangeKm);

    function isLunchEvent(ev, arrT, endT) {
      if (ev.kind === "charger" || ev.kind === "foodstop") {
        var ln = (ev.e && ev.e.legNote) ? ev.e.legNote.toLowerCase() : "";
        if (ln.indexOf("lunch") >= 0 || ln.indexOf("brunch") >= 0) return true;
        if (ev.mode === "meal" && endT >= 11.75 && arrT <= 15.5) return true;
      }
      return false;
    }

    var simT = driveStart, simKm = 0, hasLunchStop = false, mealStopCount = 0;
    routeEvents.forEach(function (ev) {
      simT += Math.max(0, ev.km - simKm) / avgSpeed;
      var simEnd = simT + ev.durMin / 60;
      if ((ev.kind === "charger" || ev.kind === "foodstop") && ev.mode === "meal") mealStopCount++;
      if (isLunchEvent(ev, simT, simEnd)) hasLunchStop = true;
      simKm = ev.km;
      simT = simEnd;
    });
    var simArrFinish = simT + Math.max(0, leg.km - simKm) / avgSpeed;
    var needLunch = !hasLunchStop && mealStopCount < 2 && (day.dayNum === 1 || (driveStart < 13.0 && simArrFinish > 12.25));
    var needEnRouteLunch = needLunch && simArrFinish > 13.75;
    var LUNCH_TARGET = 12.75, LUNCH_DUR = 0.75, lunchInserted = false;

    var curT = driveStart, curKm = 0;
    var ghatEndKm = typeof leg.ghatEndKm === "number" ? leg.ghatEndKm : null;
    var ghatEndT = null;
    function checkGhatSegment(fromKm, toKm, segStartT, lunchAtT) {
      if (ghatEndKm == null || ghatEndT != null) return;
      if (ghatEndKm <= fromKm) { ghatEndT = segStartT; return; }
      if (ghatEndKm <= toKm) {
        var t = segStartT + (ghatEndKm - fromKm) / avgSpeed;
        if (lunchAtT != null && t >= lunchAtT) t += LUNCH_DUR;
        ghatEndT = t;
      }
    }

    routeEvents.forEach(function (ev) {
      var drvH = Math.max(0, ev.km - curKm) / avgSpeed;
      var arrT = curT + drvH;
      var segStartT = curT, segLunchAtT = null;

      if (needEnRouteLunch && !lunchInserted && arrT >= LUNCH_TARGET) {
        var lSt = curT < LUNCH_TARGET ? LUNCH_TARGET : curT;
        var lEn = lSt + LUNCH_DUR;
        timeline.push({ kind: "meal", time: fmtClock(lSt) + "–" + fmtClock(lEn), stH: lSt, enH: lEn, title: "Lunch slot", sub: "Plan ~45 min for lunch en route (included in ETAs below)", workWarn: overlapsWorkHours(lSt, lEn), q: null });
        lunchInserted = true;
        if (curT < LUNCH_TARGET) { segLunchAtT = LUNCH_TARGET; arrT += LUNCH_DUR; }
        else { segStartT = lEn; arrT = lEn + drvH; }
      }

      checkGhatSegment(curKm, ev.km, segStartT, segLunchAtT);
      var endT = arrT + ev.durMin / 60;
      curKm = ev.km;

      if (ev.kind === "charger") {
        var ln2 = (ev.e && ev.e.legNote) ? ev.e.legNote.toLowerCase() : "";
        var mealTag = ln2.indexOf("breakfast") >= 0 && arrT < 11.5 ? "Breakfast · " : isLunchEvent(ev, arrT, endT) ? "Lunch · " : "";
        var bk = findBackupCharger(leg.id, ev.c.id, ev.km);
        timeline.push({
          kind: "charger", time: fmtClock(arrT) + "–" + fmtClock(endT), stH: arrT, enH: endT,
          title: ev.c.name,
          sub: mealTag + kwText(ev.c) + " · " + ev.c.app + " · " + ev.c.food + " · " + ev.durMin + "m",
          backup: fmtBackupShort(bk, ev.km), workWarn: overlapsWorkHours(arrT, endT), q: ev.c.q, c: ev.c
        });
      } else if (ev.kind === "foodstop") {
        var fTag = ev.mode === "meal" ? (arrT < 11.25 ? "Breakfast" : arrT < 15.5 ? "Lunch" : "Meal stop") : "Quick break";
        timeline.push({
          kind: "foodstop", time: fmtClock(arrT) + "–" + fmtClock(endT), stH: arrT, enH: endT,
          title: ev.fs.name,
          sub: "km " + ev.km + " · " + fTag + " · " + ev.fs.food + (ev.fs.washroom ? " · Washroom" : "") + " · ~" + ev.durMin + "m",
          workWarn: overlapsWorkHours(arrT, endT), q: ev.fs.q
        });
      } else if (ev.kind === "custom") {
        timeline.push({
          kind: "custom", customId: ev.customId, time: fmtClock(arrT) + "–" + fmtClock(endT), stH: arrT, enH: endT,
          title: ev.cs.name, sub: "km " + ev.km + " · Custom stop · ~" + ev.durMin + "m" + (ev.cs.note ? " · " + ev.cs.note : ""),
          workWarn: overlapsWorkHours(arrT, endT), q: ev.cs.q || ev.cs.name
        });
      } else {
        var wMsg = "";
        if (ev.m.winStart != null && arrT < ev.m.winStart - 0.01) wMsg = "Arrives before opening (" + fmtClock(ev.m.winStart) + ")";
        else if (ev.m.winEnd != null && (arrT >= ev.m.winEnd - 0.01 || endT > ev.m.winEnd + 0.01)) wMsg = "Arrives at/past closing (" + fmtClock(ev.m.winEnd) + ")";
        timeline.push({
          kind: "sight", time: fmtClock(arrT) + "–" + fmtClock(endT), stH: arrT, enH: endT,
          title: ev.s.n, sub: "km " + ev.km + " · ~" + ev.durMin + " min stop · " + ev.s.w,
          warn: wMsg, workWarn: overlapsWorkHours(arrT, endT), q: ev.s.q
        });
      }
      curT = endT;
    });

    var tailDrvH = Math.max(0, leg.km - curKm) / avgSpeed;
    var arrFinish = curT + tailDrvH;
    var tailSegStartT = curT, tailLunchAtT = null;
    if (needEnRouteLunch && !lunchInserted) {
      var lSt2 = curT < LUNCH_TARGET ? LUNCH_TARGET : curT;
      var lEn2 = lSt2 + LUNCH_DUR;
      timeline.push({ kind: "meal", time: fmtClock(lSt2) + "–" + fmtClock(lEn2), stH: lSt2, enH: lEn2, title: "Lunch slot", sub: "Plan ~45 min for lunch en route (included in arrival ETA)", workWarn: overlapsWorkHours(lSt2, lEn2), q: null });
      lunchInserted = true;
      if (curT < LUNCH_TARGET) { tailLunchAtT = LUNCH_TARGET; arrFinish += LUNCH_DUR; }
      else { tailSegStartT = lEn2; arrFinish = lEn2 + tailDrvH; }
    }
    checkGhatSegment(curKm, leg.km, tailSegStartT, tailLunchAtT);

    var ghatAfterDark = ghatEndT != null && ghatEndT > 18.25;
    var endWarn = ghatAfterDark
      ? "Still in ghat after ~6:15 pm (est. exit ~" + fmtClock(ghatEndT) + "; arrives ~" + fmtClock(arrFinish) + ")."
      : arrFinish >= 18.75 ? "Arrives after dark (~" + fmtClock(arrFinish) + ")" : "";
    timeline.push({
      kind: "end", time: fmtClock(arrFinish), stH: arrFinish, enH: arrFinish,
      title: "Arrive: " + leg.to.split(",")[0], sub: leg.km + " km · " + fmtDrive(leg.driveH) + " driving",
      warn: endWarn, workWarn: overlapsWorkHours(arrFinish, arrFinish + 0.01), q: leg.to
    });

    var postCursor = arrFinish;
    if (needLunch && !lunchInserted) {
      var lStart = Math.max(12.25, arrFinish), lEnd = lStart + LUNCH_DUR;
      timeline.push({ kind: "meal", time: fmtClock(lStart) + "–" + fmtClock(lEnd), stH: lStart, enH: lEnd, title: "Lunch slot", sub: "45 min lunch in " + leg.to.split(",")[0], workWarn: overlapsWorkHours(lStart, lEnd), q: leg.to });
      lunchInserted = true;
      postCursor = lEnd;
    }

    afterSights.forEach(function (m) {
      var s = m.s, st = m.startH != null ? Math.max(postCursor, m.startH) : postCursor;
      var dur = (s.durMin || 60) / 60, en = st + dur;
      var warn = (m.winEnd != null && (postCursor >= m.winEnd - 0.01 || en > m.winEnd + 0.01)) ? "Arrives at/past window (" + s.w + ")" : "";
      timeline.push({ kind: "sight", time: fmtClock(st) + "–" + fmtClock(en), stH: st, enH: en, title: s.n, sub: s.w + " · ~" + (s.durMin || 60) + " min", warn: warn, workWarn: overlapsWorkHours(st, en), q: s.q });
      postCursor = en;
    });

    customStops.filter(function (st) { return st.at === "after"; }).forEach(function (cs) {
      var stH = cs.timeH != null ? Math.max(postCursor, cs.timeH) : postCursor;
      var enH = stH + (cs.durMin || 45) / 60;
      timeline.push({ kind: "custom", customId: cs.id, time: fmtClock(stH) + "–" + fmtClock(enH), stH: stH, enH: enH, title: cs.name, sub: "Custom stop · ~" + (cs.durMin || 45) + " min" + (cs.note ? " · " + cs.note : ""), workWarn: overlapsWorkHours(stH, enH), q: cs.q || cs.name });
      postCursor = enH;
    });

    var arrGoaIds = (day.nightType === "goa" && state.arrivalGoaItems[leg.id]) || [];
    arrGoaIds.forEach(function (id) {
      var item = getGoaItemById(id);
      if (!item || item.hidden) return;
      timeline.push({ kind: item.kind, time: "After arrival", title: item.n, sub: (item.loc || "") + (item.hrs ? " · " + item.hrs : ""), q: item.q });
    });

    // Matching user-added events on this day's ISO date
    getAllEvents(false).forEach(function (ev) {
      if (ev.date === day.isoDate) {
        var stH = parseTimeToH(ev.startTime);
        var enH = parseTimeToH(ev.endTime) || (stH != null ? stH + 1.5 : null);
        timeline.push({
          kind: "event", eventId: ev.id,
          time: ev.startTime ? (ev.startTime + (ev.endTime ? "–" + ev.endTime : "")) : "Event",
          title: ev.title,
          sub: (ev.venue ? ev.venue + " · " : "") + (ev.category || "Event") + (ev.costPerPerson ? " · " + inr(ev.costPerPerson) + "/person" : ""),
          workWarn: stH != null && enH != null ? overlapsWorkHours(stH, enH) : false,
          q: ev.q || (ev.venue ? ev.venue + ", " + (ev.area || "Goa") : ev.title)
        });
      }
    });

    var waypoints = [];
    beforeSights.forEach(function (m) { waypoints.push(m.s.q); });
    routeEvents.forEach(function (ev) { waypoints.push(ev.q); });
    arrGoaIds.forEach(function (id) { var it = getGoaItemById(id); if (it) waypoints.push(it.q); });
    if (!waypoints.length && leg.via && leg.via.length) waypoints = leg.via.slice();

    return {
      dep: userDep, effectiveDep: driveStart, arr: arrFinish, timeline: timeline,
      gapInfo: gapInfo, ghatAfterDark: ghatAfterDark, ghatEndT: ghatEndT,
      routeLinks: splitRouteLinks(leg.from, leg.to, waypoints, MAX_MOBILE_WP)
    };
  }

  function goaSlotRank(x) {
    if (x.isDinner) return 4;
    if (x.isSunset) return 3;
    if (x.kind === "food") return (x.openH != null && x.openH >= 11) ? 2 : 1;
    if (x.bestWin && x.bestWin[1] <= 12.5) return 0;
    return 1;
  }

  function computeGoaTimeline(day) {
    var gDay = ensureGoaDay(day.goaIdx);
    var raw = (gDay.items || []).map(function (id, idx) { return { x: getGoaItemById(id), id: id, idx: idx }; })
      .filter(function (o) { return !!o.x && !o.x.hidden; });
    if (!gDay.manualOrder) {
      raw.sort(function (a, b) {
        var ra = goaSlotRank(a.x), rb = goaSlotRank(b.x);
        return ra !== rb ? ra - rb : a.idx - b.idx;
      });
    }
    var curT = gDay.start != null ? Number(gDay.start) : 9;
    var rows = [];
    var prevZone = null;
    var tMap = D.goaTransferMin || {};

    raw.forEach(function (entry, i) {
      var x = entry.x;
      var zone = x.zone || x.a || "N";
      var xferMin = 0;
      if (i > 0) {
        xferMin = tMap[prevZone + "-" + zone] != null ? tMap[prevZone + "-" + zone] : (prevZone !== zone ? D.goaTransferCrossZoneMin : D.goaTransferSameZoneMin);
        curT += xferMin / 60;
      }
      var durMin = Number(x.durMin) || 75;
      var st = curT;
      var freeNote = "";
      if (!gDay.manualOrder) {
        if (x.isSunset && st < 17) { freeNote = "Relax / break until 5:00 pm"; st = 17; }
        else if (x.isDinner && st < (x.openH || 19)) { var dOpen = x.openH || 19; freeNote = "Wait until opening (" + fmtClock(dOpen) + ")"; st = dOpen; }
        else if (x.openH != null && st < x.openH) { freeNote = "Opens at " + fmtClock(x.openH); st = x.openH; }
      }
      var en = st + durMin / 60;
      var warn = "";
      if (x.isSunset && st >= 18.25) warn = "Past sunset (" + (x.hrs || "Sunset") + ")";
      else if (x.isSunset && en < 16.5) warn = "Early for sunset (" + (x.hrs || "Sunset") + ")";
      else if (x.openH != null && x.closeH != null && (st >= x.closeH - 0.01 || en > x.closeH + 0.01)) warn = "Past closing (" + (x.hrs || fmtClock(x.closeH)) + ")";
      else if (x.bestWin && (st < x.bestWin[0] - 0.5 || st >= x.bestWin[1])) warn = "Outside best hours (" + (x.hrs || "") + ")";
      else if (x.hrs && /afternoon|evening/i.test(x.hrs) && en < 12.0) warn = "Earlier than suggested (" + x.hrs + ")";
      else if (!x.isSunset && !x.isDinner && x.kind !== "food" && x.kind !== "event" && st >= 18) warn = "After dark — better in daylight";

      rows.push({
        id: entry.id, item: x, time: fmtClock(st) + "–" + fmtClock(en), stH: st, enH: en,
        durMin: durMin, freeNote: freeNote, warn: warn, workWarn: overlapsWorkHours(st, en),
        xferLabel: i > 0 ? xferMin + "m drive" : ""
      });
      curT = en;
      prevZone = zone;
    });

    // Attach custom day stops
    (state.customDayStops[day.dayKey] || []).filter(function (st) { return !st.hidden; }).forEach(function (cs) {
      var stH = cs.timeH != null ? cs.timeH : curT;
      var enH = stH + (cs.durMin || 60) / 60;
      rows.push({
        id: cs.id, isCustomStop: true,
        item: { id: cs.id, n: cs.name, loc: cs.note || "Custom stop", q: cs.q || cs.name, kind: "custom" },
        time: fmtClock(stH) + "–" + fmtClock(enH), stH: stH, enH: enH,
        durMin: cs.durMin || 60, freeNote: "", warn: "", workWarn: overlapsWorkHours(stH, enH), xferLabel: ""
      });
      curT = Math.max(curT, enH);
    });

    // Attach dated events matching this day if not already in gDay.items
    getAllEvents(false).forEach(function (ev) {
      if (ev.date === day.isoDate && (gDay.items || []).indexOf(ev.id) < 0) {
        var stH = parseTimeToH(ev.startTime);
        var enH = parseTimeToH(ev.endTime) || (stH != null ? stH + 1.5 : null);
        rows.push({
          id: ev.id, isEvent: true,
          item: { id: ev.id, n: ev.title, loc: ev.venue || ev.area || "Goa", q: ev.q || ev.venue || ev.title, hrs: ev.category || "Event", kind: "event" },
          time: ev.startTime ? (ev.startTime + (ev.endTime ? "–" + ev.endTime : "")) : "Event",
          stH: stH, enH: enH, durMin: 90, freeNote: ev.costPerPerson ? inr(ev.costPerPerson) + "/person" : "",
          warn: "", workWarn: stH != null && enH != null ? overlapsWorkHours(stH, enH) : false, xferLabel: ""
        });
      }
    });

    var objs = rows.map(function (r) { return r.item; });
    var routeLinks = objs.length >= 2
      ? splitRouteLinks(objs[0].q, objs[objs.length - 1].q, objs.length > 2 ? objs.slice(1, -1).map(function (x) { return x.q; }) : [], MAX_MOBILE_WP)
      : null;

    return { rows: rows, finishT: curT, objs: objs, routeLinks: routeLinks };
  }

  /* ── Costs Calculation ── */
  function computeCosts(sched) {
    var ways = state.direction === "round" ? 2 : 1;
    var people = Math.max(1, Number(state.people) || 2);
    var rooms = Math.max(1, Number(state.rooms) || 1);
    var C = D.costs;

    var totalKm = 0, driveDaysCount = 0;
    sched.days.forEach(function (d) { if (d.type === "drive") { totalKm += d.leg.km; driveDaysCount++; } });

    var lines = [];
    var notes = [];
    var fuelNeedsInput = false;
    var evInfo = null;

    if (isEV()) {
      evInfo = calcEvCost(totalKm);
      lines.push({
        label: "EV DC charging",
        basis: totalKm + " km · ~" + evInfo.kwhLo + "–" + evInfo.kwhHi + " kWh @ ₹" + C.evPerKwh.lo + "–" + C.evPerKwh.hi + "/kWh",
        lo: evInfo.lo, hi: evInfo.hi
      });
    } else {
      var m = Number(state.fuelMileage);
      var p = Number(state.fuelPrice);
      var vLbl = VEHICLE_LABELS[state.vehicleType] || "Fuel";
      var u = fuelUnit();
      if (m > 0 && p > 0) {
        var units = totalKm / m;
        var fCost = Math.round(units * p);
        lines.push({
          label: vLbl + " fuel cost",
          basis: totalKm + " km ÷ " + m + " km/" + u + " = " + units.toFixed(1) + " " + u + " × " + inr(p) + "/" + u + " (reader-entered)",
          lo: fCost, hi: fCost
        });
      } else {
        fuelNeedsInput = true;
        lines.push({
          label: vLbl + " fuel cost",
          basis: "Enter your car's mileage (km/" + u + ") and fuel price (₹/" + u + ") in the calculator above to include",
          lo: 0, hi: 0, missingInput: true
        });
        notes.push("Fuel cost is not calculated yet — enter your mileage and fuel price so no price is guessed.");
      }
    }

    var tollLo = C.tollsOneWay.lo * ways, tollHi = C.tollsOneWay.hi * ways;
    lines.push({
      label: "Highway tolls (NH48 estimate)",
      basis: inr(C.tollsOneWay.lo) + "–" + inr(C.tollsOneWay.hi) + " one way × " + ways,
      lo: tollLo, hi: tollHi
    });

    var dayStayCosts = [];
    var peakNightsCount = 0;
    sched.days.forEach(function (d, i) {
      if (!d.nightType || !d.stayKey) { dayStayCosts[i] = null; return; }
      var stayDef = D.stays[d.nightType];
      var chosen = ensureStay(d.stayKey, d.nightType);
      var tier = stayDef.tiers.filter(function (t) { return t.id === chosen.tier; })[0] || stayDef.tiers[0];
      var hasPeakMul = (tier.peakLoMul && tier.peakLoMul > 1) || (tier.peakHiMul && tier.peakHiMul > 1);
      var dateInPeak = state.seasonMode === "peak" ? true : state.seasonMode === "regular" ? false : isPeakNight(d.date);
      var isPeak = !!(dateInPeak && hasPeakMul);
      if (isPeak) peakNightsCount++;

      if (tier.unknown) {
        dayStayCosts[i] = { label: stayDef.label, area: chosen.area, tierLabel: tier.label, unknown: true, note: tier.basis, isPeak: isPeak };
        var msg = stayDef.label + ": " + tier.basis + " (excluded from total).";
        if (notes.indexOf(msg) < 0) notes.push(msg);
      } else {
        var loMul = isPeak && tier.peakLoMul ? tier.peakLoMul : 1;
        var hiMul = isPeak && tier.peakHiMul ? tier.peakHiMul : 1;
        var sLo = tier.perPerson ? tier.lo * people * loMul : tier.lo * rooms * loMul;
        var sHi = tier.perPerson ? tier.hi * people * hiMul : tier.hi * rooms * hiMul;
        dayStayCosts[i] = {
          label: stayDef.label + " stay", area: chosen.area, tierLabel: tier.label,
          lo: sLo, hi: sHi, isPeak: isPeak,
          basis: (tier.perPerson ? plural(people, "person", "people") : plural(rooms, "room")) + (isPeak && loMul > 1 ? " · peak " + loMul + (hiMul !== loMul ? "–" + hiMul : "") + "×" : "") + (tier.isEstimate ? " · estimate" : "")
        };
      }
    });

    var stayAgg = {};
    dayStayCosts.forEach(function (sc) {
      if (!sc || sc.unknown) return;
      var key = sc.label + (sc.isPeak ? " [peak]" : "");
      if (!stayAgg[key]) stayAgg[key] = { label: sc.label + (sc.isPeak ? " (peak)" : ""), lo: 0, hi: 0, nights: 0, basis: sc.basis };
      stayAgg[key].lo += sc.lo; stayAgg[key].hi += sc.hi; stayAgg[key].nights++;
    });
    Object.keys(stayAgg).forEach(function (k) {
      var a = stayAgg[k];
      lines.push({ label: a.label + " × " + plural(a.nights, "night"), basis: a.basis, lo: a.lo, hi: a.hi });
    });

    var roadMeals = driveDaysCount * 2;
    lines.push({
      label: "Road food",
      basis: plural(roadMeals, "meal") + " × " + people + " @ " + inr(C.roadFoodPerMeal.lo) + "–" + inr(C.roadFoodPerMeal.hi) + " (est.)",
      lo: roadMeals * people * C.roadFoodPerMeal.lo, hi: roadMeals * people * C.roadFoodPerMeal.hi
    });

    var hasGoaDays = sched.goaDaysCount > 0;
    if (hasGoaDays) {
      var fTier = C.goaFoodPerMeal[state.foodTier] || C.goaFoodPerMeal.shack;
      var gMeals = sched.goaDaysCount * 3;
      lines.push({
        label: "Goa food (" + fTier.label + ")",
        basis: plural(gMeals, "meal") + " × " + people + " @ " + inr(fTier.lo) + "–" + inr(fTier.hi),
        lo: gMeals * people * fTier.lo, hi: gMeals * people * fTier.hi
      });
    } else {
      notes.push("Goa meals and Goa activities are excluded because this trip has 0 full Goa days.");
    }

    var routeIds = [state.goRoute];
    if (state.direction === "round") routeIds.push(state.backRoute);
    var actLo = 0, actHi = 0, actNames = [];
    C.activities.forEach(function (a) {
      if (a.onlyRoute && routeIds.indexOf(a.onlyRoute) < 0) return;
      if (!a.onlyRoute && !hasGoaDays) return;
      if (!state.acts[a.id]) return;
      actLo += a.lo * people; actHi += a.hi * people; actNames.push(a.label);
    });
    if (actNames.length) lines.push({ label: "Activities", basis: actNames.join(", ") + " × " + people, lo: actLo, hi: actHi });

    // Reader-added events with costPerPerson
    var evCost = 0, evCount = 0;
    getAllEvents(false).forEach(function (ev) {
      var cp = Number(ev.costPerPerson) || 0;
      if (cp > 0) { evCost += cp * people; evCount++; }
    });
    if (evCount > 0) {
      lines.push({ label: "Custom events (" + evCount + ")", basis: plural(people, "person", "people"), lo: evCost, hi: evCost });
    }

    // Reader-added custom extra cost items
    (state.customCosts || []).forEach(function (cc) {
      var lo = Number(cc.lo) || 0, hi = Number(cc.hi) || lo;
      if (cc.label && (lo > 0 || hi > 0)) {
        lines.push({ label: cc.label + " (custom)", basis: cc.note || "Added by you", lo: lo, hi: hi });
      }
    });

    return {
      totalKm: totalKm, evInfo: evInfo, fuelNeedsInput: fuelNeedsInput,
      lines: lines, notes: notes, dayStayCosts: dayStayCosts, peakNightsCount: peakNightsCount,
      totLo: lines.reduce(function (s, l) { return s + l.lo; }, 0),
      totHi: lines.reduce(function (s, l) { return s + l.hi; }, 0)
    };
  }

  /* ── SVG Tile Icons ── */
  var ICONS = {
    plan: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="3"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/><path d="M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01"/></svg>',
    route: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="6" cy="19" r="3"/><path d="M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15"/><circle cx="18" cy="5" r="3"/></svg>',
    restaurants: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2"/><path d="M7 2v20"/><path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7"/></svg>',
    places: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0Z"/><circle cx="12" cy="10" r="3"/></svg>',
    events: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>',
    stays: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 4v16"/><path d="M2 8h18a2 2 0 0 1 2 2v10"/><path d="M2 17h20"/><path d="M6 8v9"/></svg>',
    costs: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h12M6 8h12M6 13l8.5 8M6 13h3a4.5 4.5 0 0 0 0-9"/></svg>',
    ledger: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>'
  };

  /* ── Shared Top Bar Update ── */
  function updateTopBar() {
    var hubBtn = document.getElementById("btn-hub");
    var hubLbl = document.getElementById("btn-hub-label");
    if (hubBtn && hubLbl) {
      hubLbl.textContent = ui.view === "home" ? "All Sections" : "← Hub";
      hubBtn.setAttribute("aria-pressed", ui.view === "home" ? "true" : "false");
    }
    var pills = document.getElementById("top-nav-pills");
    if (pills) {
      var navItems = [
        ["plan", "Plan"],
        ["route", isEV() ? "Route & Chargers" : "Route & Stops"],
        ["places", "Places"],
        ["restaurants", "Restaurants"],
        ["stays", "Stays"],
        ["events", "Events"],
        ["costs", "Costs"],
        ["ledger", "Ledger"]
      ];
      pills.innerHTML = navItems.map(function (it) {
        return '<button type="button" class="nav-pill' + (ui.view === it[0] ? " active" : "") + '" data-nav-view="' + it[0] + '">' + esc(it[1]) + '</button>';
      }).join("");
    }
    var searchIn = document.getElementById("global-search");
    if (searchIn) {
      searchIn.placeholder = "Search your trip";
    }
    var fc = document.getElementById("foot-checked");
    if (fc) fc.textContent = LAST_CHECKED_FMT;
  }

  /* ── Global Search (Goal 6) ── */
  function buildSearchMatches(rawQ) {
    var q = String(rawQ || "").trim().toLowerCase();
    if (!q) return [];
    var sched = buildSchedule();
    var groups = [];

    // 1. Days
    var dayHits = [];
    sched.days.forEach(function (d) {
      var meta = state.dayMeta[d.dayKey] || {};
      var title = meta.title || (d.type === "drive" ? d.leg.title : ("Goa Day " + (d.goaIdx + 1) + " — " + (ensureGoaDay(d.goaIdx).area === "S" ? "South Goa" : "North Goa")));
      var hay = ("day " + d.dayNum + " " + title + " " + fmtDate(d.date) + " " + d.isoDate + " " + (meta.note || "")).toLowerCase();
      if (hay.indexOf(q) >= 0) {
        dayHits.push({ view: "plan", id: "day-card-" + d.dayNum, title: "Day " + d.dayNum + " · " + title, sub: fmtDate(d.date) });
      }
    });
    if (dayHits.length) groups.push({ label: "Days", items: dayHits.slice(0, 6) });

    // 2. Places & Sights
    var placeHits = [];
    getAllPlaces(true).forEach(function (p) {
      var hay = (p.n + " " + (p.loc || "") + " " + (p.note || "") + " " + (TYPE_LABELS[p.t] || "")).toLowerCase();
      if (hay.indexOf(q) >= 0) {
        placeHits.push({
          view: "places", id: "place-card-" + p.id, hidden: p.hidden,
          title: p.n + (p.hidden ? " (hidden)" : ""),
          sub: (p.isRouteSight ? p.routeName : (p.a === "N" ? "North Goa" : "South Goa")) + " · " + (p.loc || "")
        });
      }
    });
    if (placeHits.length) groups.push({ label: "Places & Sights", items: placeHits.slice(0, 8) });

    // 3. Restaurants
    var foodHits = [];
    getAllRestaurants(true).forEach(function (f) {
      var hay = (f.n + " " + (f.loc || "") + " " + (f.ord || "") + " " + (f.note || "")).toLowerCase();
      if (hay.indexOf(q) >= 0) {
        foodHits.push({
          view: "restaurants", id: "food-card-" + f.id, hidden: f.hidden,
          title: f.n + (f.hidden ? " (hidden)" : ""),
          sub: (f.a === "N" ? "North Goa" : "South Goa") + " · " + (f.loc || "") + (f.ord ? " · " + f.ord : "")
        });
      }
    });
    D.drinks.forEach(function (dr) {
      if ((dr[0] + " " + dr[2]).toLowerCase().indexOf(q) >= 0) {
        foodHits.push({ view: "restaurants", id: "drinks-section", title: dr[0] + " (local drink)", sub: dr[1] ? "Alcoholic" : "Zero alcohol" });
      }
    });
    if (foodHits.length) groups.push({ label: "Restaurants & Drinks", items: foodHits.slice(0, 8) });

    // 4. Chargers (EV mode) or Highway Food / Break Stops (non-EV mode)
    if (isEV()) {
      var legToRoute = {};
      D.routes.forEach(function (r) {
        r.goLegs.forEach(function (lid) {
          legToRoute[lid] = r;
          if (r.altGoLegs && r.altGoLegs[lid]) legToRoute[r.altGoLegs[lid]] = r;
        });
        r.backLegs.forEach(function (lid) { legToRoute[lid] = r; });
      });
      var chHits = [];
      getAllChargers(true).forEach(function (c) {
        var hay = (c.name + " " + (c.network || "") + " " + (c.app || "") + " " + (c.food || "") + " " + (c.note || "")).toLowerCase();
        if (hay.indexOf(q) >= 0) {
          var legsArr = c.legs || [];
          var firstLeg = legsArr[0] || { legId: "in-goa" };
          var firstRoute = legToRoute[firstLeg.legId] || null;
          var rNames = [];
          legsArr.forEach(function (le) {
            var rn = le.legId === "in-goa" ? "Inside Goa" : (legToRoute[le.legId] ? legToRoute[le.legId].short : "");
            if (rn && rNames.indexOf(rn) < 0) rNames.push(rn);
          });
          var stLbl = c.status === "closed" ? "Closed" : c.status === "working" ? "Working" : "Check live";
          chHits.push({
            view: "route", routeTab: "all-chargers",
            routeId: firstRoute ? firstRoute.id : "ingoa",
            legId: firstLeg.legId,
            chargerId: c.id,
            id: "ref-charger-" + firstLeg.legId + "-" + c.id,
            hidden: c.hidden,
            title: c.name + (c.hidden ? " (hidden)" : ""),
            sub: kwText(c) + " · " + stLbl + " · " + (c.network || "") + (rNames.length ? " · " + rNames.slice(0, 3).join(", ") + (rNames.length > 3 ? " +" + (rNames.length - 3) : "") : "")
          });
        }
      });
      if (chHits.length) groups.push({ label: "Chargers", items: chHits.slice(0, 8) });
    } else {
      var fsHits = [];
      var fsSeen = {};
      var activeLegSet = {};
      sched.days.forEach(function (d) { if (d.type === "drive") activeLegSet[d.leg.id] = d.dayNum; });
      D.routes.forEach(function (r) {
        r.goLegs.concat(r.backLegs).forEach(function (lid) {
          getLegFoodStops(lid, true).forEach(function (fs) {
            var hay = (fs.name + " " + (fs.food || "")).toLowerCase();
            if (hay.indexOf(q) < 0) return;
            var key = fs.name.toLowerCase();
            if (fsSeen[key] && !activeLegSet[lid]) return;
            if (fsSeen[key] && activeLegSet[fsSeen[key].legId]) return;
            fsSeen[key] = { legId: lid };
            var activeDay = activeLegSet[lid];
            fsHits.push({
              view: activeDay ? "plan" : "route",
              routeTab: activeDay ? undefined : "all-chargers",
              routeId: r.id,
              legId: lid,
              id: activeDay ? ("day-card-" + activeDay) : ("ref-fs-acc-" + r.id),
              hidden: fs.hidden,
              title: fs.name + (fs.hidden ? " (hidden)" : ""),
              sub: (activeDay ? "Day " + activeDay + " · " : r.short + " · ") + "km " + fs.km + " · " + fs.food
            });
          });
        });
      });
      var uniqueFs = [];
      var pushedNames = {};
      fsHits.sort(function (a, b) { return (a.view === "plan" ? 0 : 1) - (b.view === "plan" ? 0 : 1); });
      fsHits.forEach(function (h) {
        var k = h.title.toLowerCase();
        if (!pushedNames[k]) { pushedNames[k] = true; uniqueFs.push(h); }
      });
      if (uniqueFs.length) groups.push({ label: "Food / Break Stops", items: uniqueFs.slice(0, 8) });
    }

    // 5. Events
    var evHits = [];
    getAllEvents(true).forEach(function (ev) {
      var hay = (ev.title + " " + (ev.venue || "") + " " + (ev.area || "") + " " + (ev.category || "") + " " + (ev.note || "")).toLowerCase();
      if (hay.indexOf(q) >= 0) {
        evHits.push({
          view: "events", id: "event-card-" + ev.id, hidden: ev.hidden,
          title: ev.title + (ev.hidden ? " (hidden)" : ""),
          sub: (ev.date ? fmtDateShort(ev.date) + " · " : "") + (ev.venue || ev.area || ev.category || "Event")
        });
      }
    });
    if (evHits.length) groups.push({ label: "Events", items: evHits.slice(0, 6) });

    // 6. Stays
    var stayHits = [];
    sched.days.forEach(function (d, idx) {
      if (!d.nightType || !d.stayKey) return;
      var def = D.stays[d.nightType];
      var chosen = ensureStay(d.stayKey, d.nightType);
      var hay = (def.label + " " + chosen.area + " night " + (idx + 1) + " " + d.isoDate).toLowerCase();
      if (hay.indexOf(q) >= 0) {
        stayHits.push({ view: "stays", id: "stay-night-" + idx, title: def.label + " · Night " + (idx + 1), sub: chosen.area + " · " + fmtDateShort(d.isoDate) });
      }
    });
    getAllCustomStays(true).forEach(function (st) {
      var hay = (st.name + " " + (st.area || "") + " " + (st.note || "")).toLowerCase();
      if (hay.indexOf(q) >= 0) {
        stayHits.push({ view: "stays", id: "stay-custom-" + st.id, hidden: st.hidden, title: st.name + (st.hidden ? " (hidden)" : ""), sub: st.area || "Custom stay" });
      }
    });
    if (stayHits.length) groups.push({ label: "Stays", items: stayHits.slice(0, 6) });

    return groups;
  }

  function renderSearchDropdown() {
    var input = document.getElementById("global-search");
    var box = document.getElementById("search-results");
    var clearBtn = document.getElementById("search-clear");
    if (!input || !box) return;
    var q = input.value;
    clearBtn.hidden = !q;
    if (!q.trim()) {
      box.hidden = true;
      input.setAttribute("aria-expanded", "false");
      ui.searchActiveIdx = -1;
      return;
    }
    var groups = buildSearchMatches(q);
    if (!groups.length) {
      box.innerHTML = '<div class="sr-empty">No matches for “' + esc(q) + '”. Try another name, area, dish, or day number.</div>';
    } else {
      var idx = 0;
      box.innerHTML = groups.map(function (g) {
        return '<div class="sr-group-label">' + esc(g.label) + '</div>' + g.items.map(function (it) {
          var payload = esc(JSON.stringify(it));
          return '<button type="button" class="sr-item' + (idx++ === ui.searchActiveIdx ? " is-active" : "") + '" role="option" data-sr-jump="' + payload + '">' +
            '<div class="sr-item-main"><b>' + esc(it.title) + '</b><span>' + esc(it.sub) + '</span></div>' +
            '<span class="pill accent">Jump</span></button>';
        }).join("");
      }).join("");
    }
    box.hidden = false;
    input.setAttribute("aria-expanded", "true");
  }

  function handleSearchJump(it) {
    var box = document.getElementById("search-results");
    var input = document.getElementById("global-search");
    if (box) box.hidden = true;
    if (input) input.setAttribute("aria-expanded", "false");
    if (it.view === "places") {
      ui.placeFilter = { area: "all", kind: "all", easy: false, q: "", showHidden: !!it.hidden || ui.placeFilter.showHidden };
      var pList = getAllPlaces(true).filter(function (p) { return !p.hidden || ui.placeFilter.showHidden; });
      var pIdx = pList.findIndex(function (p) { return "place-card-" + p.id === it.id; });
      if (pIdx >= ui.placeLimit) ui.placeLimit = Math.ceil((pIdx + 1) / PAGE_BATCH) * PAGE_BATCH;
    } else if (it.view === "restaurants") {
      ui.foodFilter = { area: "all", q: "", showHidden: !!it.hidden || ui.foodFilter.showHidden };
      var fList = getAllRestaurants(true).filter(function (f) { return !f.hidden || ui.foodFilter.showHidden; });
      var fIdx = fList.findIndex(function (f) { return "food-card-" + f.id === it.id; });
      if (fIdx >= ui.foodLimit) ui.foodLimit = Math.ceil((fIdx + 1) / PAGE_BATCH) * PAGE_BATCH;
    } else if (it.view === "events") {
      ui.eventFilter = { q: "", showHidden: !!it.hidden || ui.eventFilter.showHidden };
    } else if (it.view === "stays" && it.hidden) {
      ui.stayFilter.showHidden = true;
    } else if (it.view === "route" && it.routeTab === "all-chargers") {
      ui.routeChargersId = null;
      if (it.routeId && it.legId) {
        var accKey = it.routeId === "ingoa" ? "ref-ingoa" : (isEV() ? "ref-" + it.routeId : "ref-fs-" + it.routeId);
        ui.openAccKeys[accKey] = true;
        if (isEV()) {
          ui.stripFilters["ref-" + it.legId] = { base: "all", fast60: false, hideClosed: false };
        }
      }
    } else if (it.view === "plan" && it.legId) {
      ui.openAccKeys["stops-" + it.legId] = true;
    }
    goToView(it.view, { routeTab: it.routeTab, flashId: it.id });
  }

  /* ── Shared Trip Setup Panel ── */
  function renderVehicleSwitcher() {
    return '<div class="vehicle-bar" role="group" aria-label="Vehicle type">' +
      '<span class="vehicle-label">Car type</span>' +
      '<div class="seg-group">' +
        VALID_VEHICLES.map(function (v) {
          return '<button type="button" class="seg-btn" data-set-vehicle="' + v + '" aria-pressed="' + (state.vehicleType === v) + '">' + esc(VEHICLE_LABELS[v]) + '</button>';
        }).join("") +
      '</div>' +
      (isEV()
        ? '<span class="pill ok">EV mode · Chargers, range gaps &amp; backup stops shown</span>'
        : '<span class="pill warm">' + esc(VEHICLE_LABELS[state.vehicleType]) + ' mode · Road food &amp; break stops shown</span>') +
    '</div>';
  }

  function renderTripSetupForm(compact) {
    var rOpts = D.routes.map(function (r) {
      return '<option value="' + r.id + '">' + esc(r.name) + ' (' + plural(r.days, "day") + ' · ' + esc(r.kmLabel) + ')</option>';
    }).join("");
    var u = fuelUnit();
    return '<div class="setup-grid">' +
      '<div class="field"><label for="f-start">Start date</label><input type="date" id="f-start" data-bind="startDate" value="' + esc(state.startDate) + '"></div>' +
      '<div class="field"><label for="f-days">Total trip days</label><input type="number" id="f-days" data-bind="totalDays" min="1" max="14" value="' + esc(state.totalDays) + '"></div>' +
      '<div class="field field-wide"><label for="f-dir">Journey</label><select id="f-dir" data-bind="direction">' +
        '<option value="round"' + (state.direction === "round" ? " selected" : "") + '>Round trip (BLR → Goa → BLR)</option>' +
        '<option value="go"' + (state.direction === "go" ? " selected" : "") + '>One way (BLR → Goa)</option>' +
      '</select></div>' +
      '<div class="field field-wide"><label for="f-go-route">Route going</label><select id="f-go-route" data-bind="goRoute">' + rOpts.replace('value="' + state.goRoute + '"', 'value="' + state.goRoute + '" selected') + '</select></div>' +
      (state.direction === "round" ? '<div class="field field-wide"><label for="f-back-route">Route returning</label><select id="f-back-route" data-bind="backRoute">' + rOpts.replace('value="' + state.backRoute + '"', 'value="' + state.backRoute + '" selected') + '</select></div>' : '') +
      (isEV()
        ? '<div class="field"><label for="f-range">EV highway range</label><select id="f-range" data-bind="evRangeKm">' +
            VALID_RANGES.map(function (rg) { return '<option value="' + rg + '"' + (state.evRangeKm === rg ? " selected" : "") + '>' + (rg >= 400 ? "400+ km" : "~" + rg + " km") + '</option>'; }).join("") +
          '</select></div>'
        : '<div class="field"><label for="f-mileage">Mileage (km/' + u + ')</label><input type="number" id="f-mileage" data-bind="fuelMileage" step="0.5" min="1" max="60" placeholder="Enter your car’s km/' + u + '" value="' + esc(state.fuelMileage) + '"></div>' +
          '<div class="field"><label for="f-fprice">Fuel price (₹/' + u + ')</label><input type="number" id="f-fprice" data-bind="fuelPrice" step="0.5" min="1" max="300" placeholder="Enter current ₹/' + u + '" value="' + esc(state.fuelPrice) + '"></div>') +
      '<div class="field"><label for="f-people">Travellers</label><input type="number" id="f-people" data-bind="people" min="1" max="20" value="' + esc(state.people) + '"></div>' +
      '<div class="field"><label for="f-rooms">Rooms <span class="field-hint">(' + (state.roomsManual ? "manual" : "auto") + ')</span></label><input type="number" id="f-rooms" data-bind="rooms" min="1" max="10" value="' + esc(state.rooms) + '"></div>' +
      '<div class="field"><label for="f-season">Season pricing</label><select id="f-season" data-bind="seasonMode">' +
        '<option value="auto"' + (state.seasonMode === "auto" ? " selected" : "") + '>Auto (peak ' + esc(PEAK_LABEL) + ')</option>' +
        '<option value="regular"' + (state.seasonMode === "regular" ? " selected" : "") + '>Force regular rates</option>' +
        '<option value="peak"' + (state.seasonMode === "peak" ? " selected" : "") + '>Force peak rates</option>' +
      '</select></div>' +
      '<div class="field"><label for="f-food">Goa meals style</label><select id="f-food" data-bind="foodTier">' +
        Object.keys(D.costs.goaFoodPerMeal).map(function (k) {
          var f = D.costs.goaFoodPerMeal[k];
          return '<option value="' + k + '"' + (state.foodTier === k ? " selected" : "") + '>' + esc(f.label) + ' (' + inr(f.lo) + '–' + inr(f.hi) + ')</option>';
        }).join("") +
      '</select></div>' +
    '</div>' +
    '<div style="margin-top:14px;padding-top:12px;border-top:1px dashed var(--line)">' +
      '<div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px">' +
        '<label class="check-row" style="font-weight:700"><input type="checkbox" data-bind-bool="workEnabled"' + (state.workEnabled ? " checked" : "") + '> Working hours check <small style="font-weight:400;margin-left:4px">(flags stops overlapping your work hours)</small></label>' +
      '</div>' +
      (state.workEnabled
        ? '<div class="setup-grid">' +
            '<div class="field"><label for="f-ws">Work starts</label><input type="time" id="f-ws" data-bind-time="workStartH" value="' + hToTimeInput(state.workStartH) + '"></div>' +
            '<div class="field"><label for="f-we">Work ends</label><input type="time" id="f-we" data-bind-time="workEndH" value="' + hToTimeInput(state.workEndH) + '"></div>' +
            '<div class="field"><label for="f-wn">Work note (optional)</label><input type="text" id="f-wn" data-bind="workNote" placeholder="e.g. Standup 10 am, Wi-Fi needed" value="' + esc(state.workNote) + '"></div>' +
          '</div>'
        : '') +
    '</div>';
  }

  function renderExportActionGrid() {
    return '<div class="action-grid">' +
      '<button type="button" class="action-card-btn primary" data-action="claude"><b>Continue in your own Claude</b><small>Copy a complete prompt with your plan</small></button>' +
      '<button type="button" class="action-card-btn" data-action="save"><b>Save in this browser</b><small>Keep edits on this device</small></button>' +
      '<button type="button" class="action-card-btn" data-action="export-json"><b>Export plan (.json)</b><small>Backup or move to another device</small></button>' +
      '<button type="button" class="action-card-btn" data-action="import-json"><b>Import plan (.json)</b><small>Restore a saved JSON file</small></button>' +
      '<button type="button" class="action-card-btn" data-action="download-html"><b>Download as HTML</b><small>Offline single-file trip copy</small></button>' +
      '<button type="button" class="action-card-btn" data-action="print"><b>Print / Save as PDF</b><small>Clean printable full-trip layout</small></button>' +
      '<button type="button" class="action-card-btn" data-action="copy-text"><b>Copy as plain text</b><small>Quick paste into Notes or WhatsApp</small></button>' +
      '<button type="button" class="action-card-btn" data-action="share"><b>Copy share link</b><small>URL containing your current plan</small></button>' +
      '<button type="button" class="action-card-btn danger" data-action="reset"><b>Reset to default</b><small>Restore Direct NH48 starter plan</small></button>' +
    '</div>';
  }

  /* ── Helper to compute trip-wide gap status for Hub KPI ── */
  function computeTripSummary(sched, costs) {
    var worstGap = { km: 0, from: "", to: "", level: "ok", dayNum: 0 };
    var totalFlagged = 0;
    var timelines = {};
    sched.days.forEach(function (d) {
      if (d.type === "drive") {
        var tl = computeDriveTimeline(d);
        timelines[d.dayNum] = tl;
        if (isEV()) {
          if (tl.gapInfo.maxGap > worstGap.km) {
            worstGap = {
              km: tl.gapInfo.maxGap, from: tl.gapInfo.maxFrom, to: tl.gapInfo.maxTo,
              level: tl.gapInfo.maxGap > tl.gapInfo.badKm ? "bad" : (tl.gapInfo.maxGap > tl.gapInfo.warnKm ? "warn" : "ok"),
              dayNum: d.dayNum
            };
          }
          totalFlagged += tl.gapInfo.flagged.length;
        }
      }
    });
    return { worstGap: worstGap, totalFlagged: totalFlagged, timelines: timelines };
  }

  /* ── VIEW 1: HUB (Main Page with Large Section Tiles) ── */
  function renderHubView(sched, costs, summary) {
    var placesCount = getAllPlaces(false).length;
    var restCount = getAllRestaurants(false).length;
    var eventsCount = getAllEvents(false).length;
    var staysNights = sched.days.filter(function (d) { return !!d.nightType; }).length;
    var customStaysCount = getAllCustomStays(false).length;
    var ledgerCount = (state.ledger || []).length;
    var ledgerSum = (state.ledger || []).reduce(function (s, e) { return s + (Number(e.amount) || 0); }, 0);
    var activeRouteChargers = {};
    sched.days.forEach(function (d) {
      if (d.type === "drive") {
        getLegChargers(d.leg.id, false).forEach(function (x) {
          if (x.c.status === "working") activeRouteChargers[x.c.id] = true;
        });
      }
    });
    var workingChargers = Object.keys(activeRouteChargers).length;

    var budgetText = costs.fuelNeedsInput
      ? "Enter fuel details"
      : (inr(costs.totLo) + "–" + inr(costs.totHi));

    var gapTileVal = isEV()
      ? ("≈" + summary.worstGap.km + " km")
      : VEHICLE_LABELS[state.vehicleType];
    var gapTileSub = isEV()
      ? (summary.totalFlagged ? plural(summary.totalFlagged, "gap") + " over 70% range" : "Fits " + (state.evRangeKm >= 400 ? "400+" : state.evRangeKm) + " km range")
      : "Fuel car mode";
    var gapClass = isEV() ? (summary.worstGap.level === "bad" ? " bad" : summary.worstGap.level === "warn" ? " warn" : "") : "";

    var tiles = [
      {
        view: "plan", cls: "tile-teal", icon: ICONS.plan,
        title: "Day-by-Day Plan",
        desc: "Editable timeline for every drive and Goa day with departure times, working-hours check, stops, and split Google Maps links.",
        badge: plural(sched.effectiveTotal, "day"),
        meta: fmtDateShort(state.startDate) + " → " + fmtDateShort(sched.days[sched.days.length - 1].isoDate)
      },
      {
        view: "route", cls: "tile-blue", icon: ICONS.route,
        title: isEV() ? "Route & Chargers" : "Route & Break Stops",
        desc: isEV()
          ? "Compare all 7 routes, pick working fast chargers with backups, view range gaps, ghat warnings, and EV basics."
          : "Compare all 7 routes, check ghat warnings, and pick normal food & washroom stops along your drive.",
        badge: isEV() ? (workingChargers + " working") : "7 routes",
        meta: sched.goR.short + (sched.backR ? " / " + sched.backR.short : " (1 way)")
      },
      {
        view: "restaurants", cls: "tile-warm", icon: ICONS.restaurants,
        title: "Restaurants",
        desc: "North and South Goa eateries, cafés, thalis, local drinks, and your own additions — every card with a Google Maps link.",
        badge: restCount + " spots",
        meta: D.drinks.length + " local drinks"
      },
      {
        view: "places", cls: "tile-indigo", icon: ICONS.places,
        title: "Places & Sights",
        desc: "Beaches, forts, temples, museums, waterfalls, and en-route sights across Goa and Karnataka. Add, edit, hide, or reorder.",
        badge: placesCount + " places",
        meta: "Goa + route sights"
      },
      {
        view: "events", cls: "tile-berry", icon: ICONS.events,
        title: "Events",
        desc: "New Year parties, music nights, ferries, shows, or dinner bookings you add yourself. Empty by default — no invented listings.",
        badge: eventsCount ? plural(eventsCount, "event") : "Empty · Add yours",
        meta: "New Year & more"
      },
      {
        view: "stays", cls: "tile-amber", icon: ICONS.stays,
        title: "Stays",
        desc: "Pick stay style and area for every night (with automatic peak-window pricing), plus add your own hotels or homestays.",
        badge: plural(staysNights, "night"),
        meta: customStaysCount ? ("+" + customStaysCount + " custom") : (costs.peakNightsCount ? plural(costs.peakNightsCount, "peak night") : "Regular season")
      },
      {
        view: "costs", cls: "tile-ok", icon: ICONS.costs,
        title: "Costs & Budget",
        desc: isEV()
          ? "EV charging, tolls, stays, food, activities, and custom items — calculated live from your plan with range bars."
          : "Fuel cost from your own mileage & price, tolls, stays, food, activities, and custom items.",
        badge: budgetText,
        meta: plural(state.people, "traveller") + " · " + plural(state.rooms, "room")
      },
      {
        view: "ledger", cls: "tile-slate", icon: ICONS.ledger,
        title: "Trip Ledger",
        desc: "Optional blank expense log to record spending as you go, with live category and daily charts plus CSV export.",
        badge: ledgerCount ? inr(ledgerSum) : "Empty · Optional",
        meta: ledgerCount ? plural(ledgerCount, "entry", "entries") : "Charts included"
      }
    ];

    return '<section class="hub-hero">' +
      '<div class="wrap">' +
        '<div class="hub-hero-grid">' +
          '<div>' +
            '<div class="hero-badges">' +
              '<span class="eyebrow">Bengaluru ↔ Goa · Checked ' + esc(LAST_CHECKED_FMT) + '</span>' +
              (IS_DATA_STALE ? '<span class="pill bad">Over 6 months old — verify live</span>' : '') +
              (state.workEnabled ? '<span class="pill warn">Work hours: ' + fmtClock(state.workStartH) + '–' + fmtClock(state.workEndH) + '</span>' : '') +
            '</div>' +
            '<h1>Bengaluru to Goa Road Trip Planner</h1>' +
            '<p class="dek">Pick a section tile below to plan your route, ' + (isEV() ? 'chargers, ' : 'food stops, ') + 'places, restaurants, stays, events, budget, or spending log — customize everything and save, export, print, or continue in Claude.</p>' +
            '<div class="hero-cta-row">' +
              '<button type="button" class="btn btn-primary" data-nav-view="plan">Open Day-by-Day Plan &rarr;</button>' +
              '<button type="button" class="btn btn-ghost" data-toggle-setup>' + (ui.setupOpen ? "Hide Trip Setup" : "Edit Dates &amp; Car") + '</button>' +
              '<a class="btn btn-ghost" href="./index.html">Read Article Guide</a>' +
            '</div>' +
            renderVehicleSwitcher() +
          '</div>' +
          '<aside class="snapshot-card" aria-label="Current trip summary">' +
            '<div class="snapshot-card-head"><span>Live trip snapshot</span><span class="pill accent">' + esc(sched.goR.name) + '</span></div>' +
            '<div class="snapshot-kpis">' +
              '<div class="skpi"><div class="k">Total drive</div><div class="v">' + costs.totalKm + ' km</div><div class="s">' + (state.direction === "round" ? "Round trip" : "One way") + '</div></div>' +
              '<div class="skpi"><div class="k">Trip length</div><div class="v">' + plural(sched.effectiveTotal, "day") + '</div><div class="s">' + plural(sched.goaDaysCount, "full Goa day") + '</div></div>' +
              '<div class="skpi"><div class="k">Budget est.</div><div class="v" style="font-size:clamp(14px,1.4vw,18px)">' + esc(budgetText) + '</div><div class="s">' + (costs.peakNightsCount ? plural(costs.peakNightsCount, "peak night") : "Typical ranges") + '</div></div>' +
              '<div class="skpi' + gapClass + '"><div class="k">' + (isEV() ? "Longest gap" : "Car mode") + '</div><div class="v">' + esc(gapTileVal) + '</div><div class="s">' + esc(gapTileSub) + '</div></div>' +
            '</div>' +
          '</aside>' +
        '</div>' +
      '</div>' +
    '</section>' +

    (ui.setupOpen
      ? '<section class="hub-section" id="trip-setup-panel" style="padding-bottom:0"><div class="wrap"><div class="panel">' +
          '<div style="display:flex;flex-wrap:nowrap;justify-content:space-between;align-items:center;gap:10px;margin-bottom:10px">' +
            '<h3 style="margin:0;font-size:17px">Trip Dates, Route, Car &amp; Working Hours</h3>' +
            '<button type="button" class="btn btn-ghost btn-sm" style="flex:none" data-toggle-setup>Done</button>' +
          '</div>' +
          '<div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:12px">' +
            '<span class="pill accent">' + plural(sched.goaDaysCount, "full Goa day") + '</span>' +
            (isEV()
              ? (summary.totalFlagged
                  ? '<span class="pill warn">' + plural(summary.totalFlagged, "range warning") + ' (over 70% of ~' + state.evRangeKm + ' km)</span>'
                  : '<span class="pill ok">Fits ~' + (state.evRangeKm >= 400 ? "400+" : state.evRangeKm) + ' km range</span>')
              : '<span class="pill">' + esc(VEHICLE_LABELS[state.vehicleType]) + ' mode</span>') +
          '</div>' +
          renderTripSetupForm(false) +
          (sched.requestedDays < sched.minDriveDays ? '<div class="callout warn"><div>These routes need at least <strong>' + plural(sched.minDriveDays, "driving day") + '</strong>, so your plan expanded to ' + plural(sched.effectiveTotal, "day") + '.</div></div>' : '') +
        '</div></div></section>'
      : '') +

    '<section class="hub-section">' +
      '<div class="wrap">' +
        '<div class="hub-section-head">' +
          '<div><h2>Explore sections</h2><p>Each section opens on its own focused page — tap any tile to dive in.</p></div>' +
        '</div>' +
        '<div class="tiles-grid">' +
          tiles.map(function (t) {
            return '<button type="button" class="hub-tile ' + t.cls + '" data-nav-view="' + t.view + '">' +
              '<div class="hub-tile-top">' +
                '<span class="tile-icon" aria-hidden="true">' + t.icon + '</span>' +
                '<span class="pill">' + esc(t.badge) + '</span>' +
              '</div>' +
              '<h3>' + esc(t.title) + '</h3>' +
              '<p>' + esc(t.desc) + '</p>' +
              '<div class="hub-tile-foot"><span class="meta">' + esc(t.meta) + '</span><span>Open &rarr;</span></div>' +
            '</button>';
          }).join("") +
        '</div>' +
      '</div>' +
    '</section>' +

    '<section class="hub-section" style="padding-top:0">' +
      '<div class="wrap">' +
        '<div class="hub-section-head">' +
          '<div><h2>Save, export &amp; continue</h2><p>Everything saves automatically in this browser. Export a backup, print to PDF, or hand your plan to Claude.</p></div>' +
        '</div>' +
        renderExportActionGrid() +
      '</div>' +
    '</section>';
  }

  /* ── Shared View Header ── */
  function viewHeader(kicker, title, dek, accentCss, actionsHtml) {
    return '<header class="view-header" style="--view-accent:' + accentCss + '">' +
      '<div class="wrap">' +
        '<div class="view-head-row">' +
          '<div>' +
            '<span class="view-kicker">' + esc(kicker) + '</span>' +
            '<h1>' + esc(title) + '</h1>' +
            '<p class="dek">' + dek + '</p>' +
          '</div>' +
          (actionsHtml ? '<div class="view-head-actions">' + actionsHtml + '</div>' : '') +
        '</div>' +
      '</div>' +
    '</header>';
  }

  /* ── Charger Picker (EV mode) & Food Stop Picker (non-EV mode) ── */
  function legendHtml() {
    return '<span class="leg-item"><span class="leg-dot ultra"></span>≥100 kW</span>' +
      '<span class="leg-item"><span class="leg-dot fast"></span>50–99</span>' +
      '<span class="leg-item"><span class="leg-dot std"></span>30–49</span>' +
      '<span class="leg-item"><span class="leg-dot slow"></span>Slow/AC</span>' +
      '<span class="leg-item"><span class="leg-dot dc"></span>DC (n/a)</span>' +
      '<span class="leg-item"><span class="leg-dot bad"></span>Closed</span>';
  }

  function getStripFilterObj(filterKey, defaultBase, workingCount) {
    var raw = ui.stripFilters[filterKey];
    if (raw && typeof raw === "object") return raw;
    if (typeof raw === "string") {
      return {
        base: raw === "working" ? "working" : "all",
        fast60: raw === "60",
        hideClosed: raw === "open"
      };
    }
    var base = defaultBase || (workingCount === 0 ? "all" : "working");
    return { base: base, fast60: false, hideClosed: false, autoFallback: !defaultBase && workingCount === 0 };
  }

  function applyStripFilter(list, fObj) {
    return list.filter(function (x) {
      if (fObj.base === "working" && x.c.status !== "working") return false;
      if (fObj.fast60 && !(x.c.kw != null && x.c.kw >= 60)) return false;
      if (fObj.hideClosed && x.c.status === "closed") return false;
      return true;
    });
  }

  function renderChargerPicker(leg, prefix, interactive, includeHidden, defaultFilter) {
    var list = getLegChargers(leg.id, !!includeHidden);
    var workingCount = list.filter(function (x) { return x.c.status === "working" && !x.c.hidden; }).length;
    var filterKey = prefix + "-" + leg.id;
    var fObj = getStripFilterObj(filterKey, defaultFilter, workingCount);
    var shown = applyStripFilter(list, fObj);
    var cntWorking = applyStripFilter(list, { base: "working", fast60: fObj.fast60, hideClosed: fObj.hideClosed }).length;
    var cntAll = applyStripFilter(list, { base: "all", fast60: fObj.fast60, hideClosed: fObj.hideClosed }).length;
    var cnt60 = applyStripFilter(list, { base: fObj.base, fast60: true, hideClosed: fObj.hideClosed }).length;
    var cntOpen = applyStripFilter(list, { base: fObj.base, fast60: fObj.fast60, hideClosed: true }).length;
    var picks = state.chargerPicks[leg.id] || {};
    var domId = "strip-" + prefix + "-" + leg.id;

    var toolbar = '<div class="strip-toolbar">' +
      '<div class="legend">' + legendHtml() + '</div>' +
      '<div style="display:flex;flex-wrap:wrap;gap:5px;align-items:center">' +
        '<button type="button" class="chip" data-sf-base="' + filterKey + '" data-sf-val="working" aria-pressed="' + (fObj.base === "working") + '">Working (' + cntWorking + ')</button>' +
        '<button type="button" class="chip" data-sf-base="' + filterKey + '" data-sf-val="all" aria-pressed="' + (fObj.base === "all") + '">All (' + cntAll + ')</button>' +
        '<button type="button" class="chip" data-sf-toggle="' + filterKey + '" data-sf-flag="fast60" data-cur-base="' + fObj.base + '" aria-pressed="' + (!!fObj.fast60) + '">≥60 kW (' + cnt60 + ')</button>' +
        '<button type="button" class="chip" data-sf-toggle="' + filterKey + '" data-sf-flag="hideClosed" data-cur-base="' + fObj.base + '" aria-pressed="' + (!!fObj.hideClosed) + '">Hide closed (' + cntOpen + ')</button>' +
        '<span style="font-size:11.5px;color:var(--muted);margin-left:2px">Showing ' + shown.length + ' of ' + list.length + '</span>' +
      '</div></div>' +
      (fObj.autoFallback && list.length ? '<div class="callout info" style="margin:0 0 8px"><div>No chargers on this leg are recently confirmed working — showing all listings so you can check live status.</div></div>' : '');

    if (!shown.length) {
      return toolbar + '<div class="empty-state" style="padding:18px"><p>No chargers match this filter on this leg (' + plural(list.length, "listing") + ' total).</p>' +
        '<button type="button" class="btn btn-ghost" data-sf-reset="' + filterKey + '">Reset filters (' + list.length + ')</button></div>';
    }

    var strip = '<div class="cstrip-wrap">' +
      '<div class="cstrip-hint"><span>' + plural(shown.length, "charger") + ' in order' + (interactive ? " · tick to include in timeline" : "") + ' · scroll sideways to see all</span>' +
      '<span class="cstrip-nav"><button type="button" data-scroll="' + domId + '" data-dir="-1" aria-label="Scroll left">‹</button><button type="button" data-scroll="' + domId + '" data-dir="1" aria-label="Scroll right">›</button></span></div>' +
      '<div class="cstrip" id="' + domId + '">' +
      '<div class="cs-endpoint"><div class="cs-axis"><span class="cs-km">0 km</span></div><div class="cs-card"><span class="pill accent">Start</span><b style="font-size:13px">' + esc(leg.from.split(",")[0]) + '</b><span style="font-size:11.5px;color:var(--muted)">' + esc(leg.startSoc || "Leave charged") + '</span></div></div>';

    shown.forEach(function (x, i) {
      var c = x.c, e = x.e, tier = kwTier(c), isClosed = c.status === "closed";
      var mode = (!isClosed && !c.hidden) ? picks[c.id] : null, isSel = !!mode;
      var statusLabel = isClosed ? "Closed" : c.status === "working" ? "Working" : "Check live";
      var bk = !isClosed ? findBackupCharger(leg.id, c.id, e.km) : null;
      var cardIdAttr = prefix === "ref" ? ' id="ref-charger-' + esc(leg.id) + '-' + esc(c.id) + '"' : '';

      strip += '<div class="cs-node"' + cardIdAttr + '><div class="cs-axis"><span class="cs-km' + (isClosed ? " closed" : isSel ? " selected" : "") + '">' + e.km + ' km</span></div>' +
        '<div class="cs-card' + (isClosed ? " is-closed" : isSel ? " is-selected" : "") + (c.hidden ? " is-hidden" : "") + '">' +
          '<div class="cs-top"><span class="kw-pill ' + tier + '">' + esc(kwText(c)) + '</span>' +
            (interactive ? '<label class="cs-pick' + (isClosed ? " disabled" : "") + '"><input type="checkbox" data-ch-leg="' + leg.id + '" data-ch-id="' + c.id + '"' + (isSel ? " checked" : "") + (isClosed ? " disabled" : "") + '>' + (isClosed ? "Closed" : "Use") + '</label>' : '') +
          '</div>' +
          '<div class="cs-name">' + esc(c.name) + '</div>' +
          '<div style="display:flex;flex-wrap:wrap;gap:4px">' +
            (c.isCustom ? '<span class="pill accent">Custom</span>' : '') +
            (c.hidden ? '<span class="pill bad">Hidden</span>' : '') +
            (e.planned ? '<span class="pill accent">Suggested</span>' : '<span class="pill">Backup</span>') +
            (e.offKm ? '<span class="pill warn">≈' + e.offKm + ' km off</span>' : '') +
          '</div>' +
          (interactive && isSel ? '<div class="cs-dur"><button type="button" data-ch-dur-leg="' + leg.id + '" data-ch-dur-id="' + c.id + '" data-ch-dur="meal" aria-pressed="' + (mode === "meal") + '">' + D.mealChargeMin + 'm meal</button><button type="button" data-ch-dur-leg="' + leg.id + '" data-ch-dur-id="' + c.id + '" data-ch-dur="topup" aria-pressed="' + (mode === "topup") + '">' + D.topupMin + 'm top-up</button></div>' : '') +
          '<div class="cs-meta"><div><b>Network:</b> ' + esc(c.network || "—") + '</div><div><b>App:</b> ' + esc(c.app || "—") + '</div><div><b>Food:</b> ' + esc(c.food || "—") + ' · ' + (c.washroom ? "Washroom" : "No washroom") + '</div></div>' +
          '<div class="cs-status ' + esc(c.status) + '">' + esc(statusLabel) + ' · ' + esc(fmtChargerCheck(c)) + '</div>' +
          (!isClosed ? '<div class="cs-backup"><b>Backup:</b> ' + esc(fmtBackupShort(bk, e.km)) + '</div>' : '') +
          (c.note ? '<div class="cs-note">' + esc(c.note) + '</div>' : '') +
          '<div class="cs-foot">' +
            '<div style="display:flex;gap:4px;flex-wrap:wrap">' +
              '<button type="button" class="btn-icon" data-edit-charger="' + esc(c.id) + '" title="Edit charger" aria-label="Edit charger">✎</button>' +
              '<button type="button" class="btn-icon" data-hide-charger="' + esc(c.id) + '" title="' + (c.hidden ? "Show" : "Hide") + '" aria-label="' + (c.hidden ? "Show" : "Hide") + '">' + (c.hidden ? "👁" : "✕") + '</button>' +
              '<button type="button" class="btn-icon" data-move-charger="' + esc(c.id) + '" data-move-leg="' + esc(leg.id) + '" data-move-dir="-1" title="Move earlier" aria-label="Move earlier"' + (i === 0 ? " disabled" : "") + '>←</button>' +
              '<button type="button" class="btn-icon" data-move-charger="' + esc(c.id) + '" data-move-leg="' + esc(leg.id) + '" data-move-dir="1" title="Move later" aria-label="Move later"' + (i === shown.length - 1 ? " disabled" : "") + '>→</button>' +
            '</div>' +
            '<a class="gmaps-btn alt" href="' + gmapsSearch(c.q) + '" target="_blank" rel="noopener">Maps ↗</a>' +
          '</div>' +
        '</div></div>';
    });

    strip += '<div class="cs-endpoint"><div class="cs-axis"><span class="cs-km">' + leg.km + ' km</span></div><div class="cs-card"><span class="pill ok">Finish</span><b style="font-size:13px">' + esc(leg.to.split(",")[0]) + '</b><span style="font-size:11.5px;color:var(--muted)">' + leg.km + ' km</span></div></div></div></div>';

    var mList = '<div class="ch-mobile-list">' + shown.map(function (x) {
      var c = x.c, e = x.e, tier = kwTier(c), isClosed = c.status === "closed";
      var mode = (!isClosed && !c.hidden) ? picks[c.id] : null, isSel = !!mode;
      var stTone = isClosed ? "bad" : c.status === "working" ? "ok" : "warn";
      var stWord = isClosed ? "Closed" : c.status === "working" ? "Working" : "Check live";
      var bk = !isClosed ? findBackupCharger(leg.id, c.id, e.km) : null;
      var mIdAttr = prefix === "ref" ? ' id="ref-charger-' + esc(leg.id) + '-' + esc(c.id) + '-m"' : '';
      return '<div class="ch-mrow' + (isClosed ? " is-closed" : isSel ? " is-selected" : "") + (c.hidden ? " is-hidden" : "") + '"' + mIdAttr + '>' +
        '<label class="ch-mrow-top">' +
          (interactive ? '<input type="checkbox" data-ch-leg="' + leg.id + '" data-ch-id="' + c.id + '"' + (isSel ? " checked" : "") + (isClosed ? " disabled" : "") + '>' : '') +
          '<span class="ch-mrow-km">' + e.km + ' km</span>' +
          '<span class="kw-pill ' + tier + '">' + esc(kwText(c).replace("DC kW n/a", "DC n/a")) + '</span>' +
          '<span class="pill ' + stTone + '" style="margin-left:auto">' + stWord + '</span>' +
        '</label>' +
        '<div class="ch-mrow-name">' + esc(c.name) + '</div>' +
        '<div style="display:flex;flex-wrap:wrap;gap:4px">' +
          (c.isCustom ? '<span class="pill accent">Custom</span>' : '') +
          (c.hidden ? '<span class="pill bad">Hidden</span>' : '') +
          (e.planned ? '<span class="pill accent">Suggested</span>' : '<span class="pill">Backup</span>') +
          (e.offKm ? '<span class="pill warn">≈' + e.offKm + ' km off</span>' : '') +
        '</div>' +
        '<div class="ch-mrow-sub"><span><b>Net:</b> ' + esc(c.network || "—") + '</span><span><b>App:</b> ' + esc(c.app || "—") + '</span><span><b>Food:</b> ' + esc(c.food || "—") + ' · ' + (c.washroom ? "Washroom" : "No washroom") + '</span></div>' +
        '<div class="cs-status ' + esc(c.status) + '">' + esc(stWord) + ' · ' + esc(fmtChargerCheck(c)) + '</div>' +
        (!isClosed ? '<div class="cs-backup"><b>Backup:</b> ' + esc(fmtBackupShort(bk, e.km)) + '</div>' : '') +
        (c.note ? '<div class="cs-note">' + esc(c.note) + '</div>' : '') +
        (interactive && isSel ? '<div class="cs-dur"><button type="button" data-ch-dur-leg="' + leg.id + '" data-ch-dur-id="' + c.id + '" data-ch-dur="meal" aria-pressed="' + (mode === "meal") + '">' + D.mealChargeMin + 'm meal</button><button type="button" data-ch-dur-leg="' + leg.id + '" data-ch-dur-id="' + c.id + '" data-ch-dur="topup" aria-pressed="' + (mode === "topup") + '">' + D.topupMin + 'm top-up</button></div>' : '') +
        '<div class="ch-mrow-foot">' +
          '<div style="display:flex;gap:4px">' +
            '<button type="button" class="btn-icon" data-edit-charger="' + esc(c.id) + '" aria-label="Edit">✎</button>' +
            '<button type="button" class="btn-icon" data-hide-charger="' + esc(c.id) + '" aria-label="' + (c.hidden ? "Show" : "Hide") + '">' + (c.hidden ? "👁" : "✕") + '</button>' +
          '</div>' +
          '<a class="gmaps-btn alt" href="' + gmapsSearch(c.q) + '" target="_blank" rel="noopener">Maps ↗</a>' +
        '</div>' +
      '</div>';
    }).join("") + '</div>';

    return toolbar + strip + mList;
  }

  function renderFoodStopPicker(leg) {
    var allList = getLegFoodStops(leg.id, true);
    var hiddenCount = allList.filter(function (x) { return x.hidden; }).length;
    var showHidden = !!ui.foodStopShowHidden[leg.id];
    var list = allList.filter(function (x) { return !x.hidden || showHidden; });
    var picks = state.foodStopPicks[leg.id] || {};
    var fMap = fuelStationMapsInfo(leg);
    var addBtn = '<div style="margin-bottom:10px;display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px">' +
      '<span style="font-size:12.5px;color:var(--muted)">Food &amp; break stops along this leg. Fuel pumps are not listed — use Maps to find one.</span>' +
      '<div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center">' +
        (hiddenCount ? '<button type="button" class="chip" data-toggle-fs-hidden="' + esc(leg.id) + '" aria-pressed="' + showHidden + '">Hidden (' + hiddenCount + ')</button>' : '') +
        '<a class="gmaps-btn alt" href="' + fMap.url + '" target="_blank" rel="noopener">' + esc(fMap.label) + '</a>' +
        '<button type="button" class="btn btn-ghost btn-sm" data-open-add-foodstop="' + esc(leg.id) + '">+ Add food / break stop</button>' +
      '</div>' +
    '</div>';
    if (!list.length) {
      return addBtn + '<div class="empty-state" style="padding:18px"><p>No food or break stops shown for this leg.' + (hiddenCount ? ' Toggle Hidden (' + hiddenCount + ') above to restore hidden stops.' : ' Add your own stop or use Maps above.') + '</p></div>';
    }
    return addBtn + '<div class="cards-grid">' + list.map(function (fs) {
      var mode = !fs.hidden ? picks[fs.id] : null;
      return '<div class="item-card' + (fs.isCustom ? " is-custom" : "") + (fs.hidden ? " is-hidden" : "") + '" style="padding:11px 12px">' +
        '<div class="item-card-top">' +
          '<label class="check-row" style="min-height:44px;margin:0"><input type="checkbox" data-fs-leg="' + esc(leg.id) + '" data-fs-id="' + esc(fs.id) + '"' + (mode ? " checked" : "") + (fs.hidden ? " disabled" : "") + '>' +
          '<span><b style="display:block;font-size:13.5px">' + esc(fs.name) + (fs.hidden ? ' <span class="pill bad">Hidden</span>' : '') + '</b><small>km ' + fs.km + ' · ' + esc(fs.food) + (fs.washroom ? " · Washroom" : "") + '</small></span></label>' +
        '</div>' +
        (mode ? '<div class="cs-dur"><button type="button" data-fs-dur-leg="' + esc(leg.id) + '" data-fs-dur-id="' + esc(fs.id) + '" data-fs-dur="meal" aria-pressed="' + (mode === "meal") + '">45m meal</button><button type="button" data-fs-dur-leg="' + esc(leg.id) + '" data-fs-dur-id="' + esc(fs.id) + '" data-fs-dur="break" aria-pressed="' + (mode === "break") + '">20m break</button></div>' : '') +
        '<div class="food-stop-foot">' +
          '<button type="button" class="btn btn-ghost btn-sm" data-hide-fs="' + esc(fs.id) + '" data-fs-name="' + esc(fs.name) + '">' + (fs.hidden ? "Restore" : "Hide") + '</button>' +
          '<a class="gmaps-btn alt" href="' + gmapsSearch(fs.q) + '" target="_blank" rel="noopener">Maps ↗</a>' +
        '</div>' +
      '</div>';
    }).join("") + '</div>';
  }

  /* ── VIEW 2: ROUTE & CHARGERS (or FUEL STOPS) ── */
  function renderRouteView(sched) {
    var tab = ui.routeTab || "picker";
    if (!isEV() && tab === "apps") tab = "picker";

    var header = viewHeader(
      isEV() ? "Route & Chargers" : "Route & Break Stops",
      isEV() ? "Routes, Charging Stops & Backups" : "Routes & Road Food Stops",
      isEV()
        ? "Choose your going and returning routes, compare all seven options, browse every charger in km order, and check EV apps &amp; beginner basics."
        : "Showing <strong>" + esc(VEHICLE_LABELS[state.vehicleType]) + " mode</strong>: compare all seven routes, check ghat warnings, and pick road food &amp; break stops. Fuel pumps are not listed — use Maps on each leg to find one.",
      "var(--blue)",
      isEV()
        ? '<button type="button" class="btn btn-primary" data-open-add-charger>+ Add charger</button>'
        : '<button type="button" class="btn btn-primary" data-set-vehicle="ev">Switch to EV mode</button>'
    );

    var tabs = '<div class="view-tabs" role="tablist">' +
      '<button type="button" class="chip" role="tab" data-route-tab="picker" aria-pressed="' + (tab === "picker") + '">Compare &amp; Pick Route</button>' +
      '<button type="button" class="chip" role="tab" id="tab-all-chargers" data-route-tab="all-chargers" aria-pressed="' + (tab === "all-chargers") + '">' + (isEV() ? "All Chargers Reference" : "Food & Break Stops") + '</button>' +
      (isEV() ? '<button type="button" class="chip" role="tab" data-route-tab="apps" aria-pressed="' + (tab === "apps") + '">Apps &amp; Basics</button>' : '') +
    '</div>';

    var content = "";
    if (tab === "picker") {
      content = '<div class="panel" style="margin-bottom:16px">' +
        '<h3>Your selected routes</h3>' +
        '<div class="setup-grid" style="margin-bottom:14px">' +
          '<div class="field"><label for="r-go">Going (BLR → Goa)</label><select id="r-go" data-bind="goRoute">' +
            D.routes.map(function (r) { return '<option value="' + r.id + '"' + (state.goRoute === r.id ? " selected" : "") + '>' + esc(r.name) + ' (' + esc(r.kmLabel) + ')</option>'; }).join("") +
          '</select></div>' +
          '<div class="field"><label for="r-dir">Journey type</label><select id="r-dir" data-bind="direction">' +
            '<option value="round"' + (state.direction === "round" ? " selected" : "") + '>Round trip</option>' +
            '<option value="go"' + (state.direction === "go" ? " selected" : "") + '>One way (to Goa)</option>' +
          '</select></div>' +
          (state.direction === "round" ? '<div class="field"><label for="r-bk">Returning (Goa → BLR)</label><select id="r-bk" data-bind="backRoute">' +
            D.routes.map(function (r) { return '<option value="' + r.id + '"' + (state.backRoute === r.id ? " selected" : "") + '>' + esc(r.name) + ' (' + esc(r.kmLabel) + ')</option>'; }).join("") +
          '</select></div>' : '') +
        '</div>' +
        '<div class="route-pick-grid">' + D.routes.map(function (r) {
          var isGo = state.goRoute === r.id, isBk = state.direction === "round" && state.backRoute === r.id;
          var chCount = isEV() ? countRouteChargers(r) : 0;
          return '<div class="route-card' + (isGo || isBk ? " is-selected" : "") + '">' +
            '<div class="route-card-head"><h3>' + esc(r.name) + '</h3>' +
              (isEV() ? '<span class="pill ' + esc(r.evTone) + '">EV: ' + esc(r.evLabel) + '</span>' : '<span class="pill">' + plural(r.days, "day") + '</span>') +
            '</div>' +
            '<div class="route-card-meta"><span>' + esc(r.kmLabel) + '</span><span>' + esc(r.hLabel) + '</span><span>' + esc(r.tag) + '</span></div>' +
            '<p>' + esc(r.road) + '</p>' +
            '<div><span class="pill ' + (r.ghatGood ? "ok" : "warn") + '">' + esc(r.ghatWarn) + '</span></div>' +
            '<div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:auto;padding-top:6px">' +
              '<button type="button" class="btn ' + (isGo ? "btn-primary" : "btn-ghost") + ' btn-sm" data-pick-go="' + r.id + '">' + (isGo ? "✓ Going" : "Use Going") + '</button>' +
              (state.direction === "round" ? '<button type="button" class="btn ' + (isBk ? "btn-primary" : "btn-ghost") + ' btn-sm" data-pick-bk="' + r.id + '">' + (isBk ? "✓ Return" : "Use Return") + '</button>' : '') +
              (isEV() ? '<a class="btn btn-outline btn-sm" href="#chargers-' + esc(r.id) + '" data-open-route-chargers="' + esc(r.id) + '">Chargers (' + chCount + ')</a>' : '') +
            '</div>' +
          '</div>';
        }).join("") + '</div>' +
      '</div>' +
      '<div class="callout info"><div>Want to customize every leg\'s distance, drive time, departure hour, or stops? Open <button type="button" class="btn btn-outline btn-sm" style="margin-left:6px" data-nav-view="plan">Day-by-Day Plan &rarr;</button></div></div>';
    } else if (tab === "all-chargers") {
      if (!isEV()) {
        content = '<div class="callout info" style="margin-bottom:14px"><div><strong>Food &amp; break stops</strong> for your <strong>' + esc(VEHICLE_LABELS[state.vehicleType]) + '</strong> drive. Fuel pumps are not listed — use the Google Maps link on each leg to find one.</div></div>' +
          '<div class="acc-list">' + D.routes.map(function (r) {
            var lids = r.goLegs.concat(r.backLegs);
            var ak = "ref-fs-" + r.id;
            return '<details class="acc" id="ref-fs-acc-' + esc(r.id) + '" data-acc-key="' + ak + '"' + (ui.openAccKeys[ak] ? " open" : "") + '>' +
              '<summary><span>' + esc(r.name) + '</span><small>' + esc(r.kmLabel) + '</small></summary>' +
              '<div class="acc-body">' + lids.map(function (lid) {
                var l = getEffectiveLeg(lid);
                return '<div class="acc-leg-box"><h4>' + esc(l.title) + ' (' + l.km + ' km)</h4>' + renderFoodStopPicker(l) + '</div>';
              }).join("") + '</div></details>';
          }).join("") + '</div>';
      } else {
        var focusedRoute = ui.routeChargersId && ROUTE_BY_ID[ui.routeChargersId] ? ROUTE_BY_ID[ui.routeChargersId] : null;
        var routeNavBar = '<nav class="route-charger-nav" aria-label="Chargers by route">' +
          '<span class="route-charger-nav-lbl">Chargers by route</span>' +
          '<a class="chip' + (!focusedRoute ? " active" : "") + '" href="#all-chargers" data-open-all-chargers>All routes</a>' +
          D.routes.map(function (r) {
            return '<a class="chip' + (focusedRoute && focusedRoute.id === r.id ? " active" : "") + '" href="#chargers-' + esc(r.id) + '" data-open-route-chargers="' + esc(r.id) + '">' + esc(r.name) + '</a>';
          }).join("") +
        '</nav>';

        if (focusedRoute) {
          var flids = [];
          focusedRoute.goLegs.forEach(function (lid) { flids.push(lid); if (focusedRoute.altGoLegs && focusedRoute.altGoLegs[lid]) flids.push(focusedRoute.altGoLegs[lid]); });
          focusedRoute.backLegs.forEach(function (lid) { flids.push(lid); });
          var isGoF = state.goRoute === focusedRoute.id, isBkF = state.direction === "round" && state.backRoute === focusedRoute.id;
          content = routeNavBar +
            (IS_DATA_STALE ? '<div class="callout bad" style="margin-bottom:12px"><div>Charger snapshot is over 6 months old — check PlugShare and operator apps live before driving.</div></div>' : '') +
            '<section class="focused-route-head" aria-label="' + esc(focusedRoute.name) + ' chargers">' +
              '<div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px">' +
                '<h2>' + esc(focusedRoute.name) + ' — Chargers (both directions)</h2>' +
                '<span class="pill ' + esc(focusedRoute.evTone) + '">EV: ' + esc(focusedRoute.evLabel) + '</span>' +
              '</div>' +
              '<div class="focused-route-meta"><span>' + esc(focusedRoute.kmLabel) + '</span><span>' + esc(focusedRoute.hLabel) + '</span><span>' + plural(flids.length, "leg") + '</span><span>' + esc(focusedRoute.ghatWarn) + '</span></div>' +
              '<p class="focused-route-road">' + esc(focusedRoute.road) + '</p>' +
              '<div class="focused-route-actions" style="display:flex;flex-wrap:wrap;gap:6px">' +
                '<a class="btn btn-ghost btn-sm" href="#all-chargers" data-open-all-chargers>&larr; All routes</a>' +
                '<button type="button" class="btn btn-ghost btn-sm" data-copy-route-chargers-url="' + esc(focusedRoute.id) + '">Copy direct link</button>' +
                '<button type="button" class="btn ' + (isGoF ? "btn-primary" : "btn-outline") + ' btn-sm" data-pick-go="' + esc(focusedRoute.id) + '">' + (isGoF ? "✓ Selected Going" : "Use Going") + '</button>' +
                (state.direction === "round" ? '<button type="button" class="btn ' + (isBkF ? "btn-primary" : "btn-outline") + ' btn-sm" data-pick-bk="' + esc(focusedRoute.id) + '">' + (isBkF ? "✓ Selected Return" : "Use Return") + '</button>' : '') +
              '</div>' +
            '</section>' +
            '<div style="display:flex;flex-direction:column;gap:14px">' + flids.map(function (lid, fIdx) {
              var l = getEffectiveLeg(lid);
              return '<section class="acc-leg-box"' + (fIdx === 0 ? ' id="focused-route-chargers"' : '') + '><h4>' + esc(l.dir === "go" ? "Going · " : l.dir === "back" ? "Return · " : "") + esc(l.title) + ' (' + l.km + ' km)</h4>' +
                (l.gap ? '<div class="callout warn" style="margin:6px 0 8px"><div><strong>Range gap:</strong> ' + esc(l.gap) + '</div></div>' : '') +
                renderChargerPicker(l, "ref", true, true, "all") + '</section>';
            }).join("") + '</div>';
        } else {
          var groups = [{ key: "ref-ingoa", title: "Inside Goa (Benaulim ↔ Candolim)", meta: getEffectiveLeg("in-goa").km + " km", legIds: ["in-goa"] }];
          D.routes.forEach(function (r) {
            var lids = [];
            r.goLegs.forEach(function (lid) { lids.push(lid); if (r.altGoLegs && r.altGoLegs[lid]) lids.push(r.altGoLegs[lid]); });
            r.backLegs.forEach(function (lid) { lids.push(lid); });
            groups.push({ key: "ref-" + r.id, routeId: r.id, title: r.name, meta: r.kmLabel + " · " + plural(lids.length, "leg"), legIds: lids });
          });
          content = routeNavBar +
            (IS_DATA_STALE ? '<div class="callout bad" style="margin-bottom:12px"><div>Charger snapshot is over 6 months old — check PlugShare and operator apps live before driving.</div></div>' : '') +
            '<div class="acc-list">' + groups.map(function (g, idx) {
              var isOpen = ui.openAccKeys[g.key] != null ? ui.openAccKeys[g.key] : (idx === 1);
              return '<details class="acc" data-acc-key="' + g.key + '"' + (isOpen ? " open" : "") + '>' +
                '<summary><span>' + esc(g.title) + '</span><small>' + esc(g.meta) + '</small></summary>' +
                '<div class="acc-body">' +
                  (g.routeId ? '<div><a class="btn btn-outline btn-sm" href="#chargers-' + esc(g.routeId) + '" data-open-route-chargers="' + esc(g.routeId) + '">Open just ' + esc(g.title) + ' chargers &rarr;</a></div>' : '') +
                  g.legIds.map(function (lid) {
                    var l = getEffectiveLeg(lid);
                    return '<div class="acc-leg-box"><h4>' + esc(l.dir === "go" ? "Going · " : l.dir === "back" ? "Return · " : "") + esc(l.title) + ' (' + l.km + ' km)</h4>' +
                      (l.gap ? '<div class="callout warn" style="margin:6px 0 8px"><div><strong>Range gap:</strong> ' + esc(l.gap) + '</div></div>' : '') +
                      renderChargerPicker(l, "ref", true, true) + '</div>';
                  }).join("") + '</div></details>';
            }).join("") + '</div>';
        }
      }
    } else if (tab === "apps" && isEV()) {
      content = '<h3 style="font-size:19px;margin-bottom:10px">Your first charge in 5 steps</h3>' +
        '<div class="steps5-grid">' +
          '<div class="step5-card"><span class="step5-num">1</span><b>Park &amp; switch off</b><p>Pull close enough for the cable to reach comfortably. Put the car in Park, switch off, and open the flap.</p></div>' +
          '<div class="step5-card"><span class="step5-num">2</span><b>Pick station in app</b><p>Open the app shown on the charger sticker, find the site, and select the matching gun number.</p></div>' +
          '<div class="step5-card"><span class="step5-num">3</span><b>Plug in CCS2 firmly</b><p>Push straight in until it clicks and locks (remove lower rubber flap for DC fast charging).</p></div>' +
          '<div class="step5-card"><span class="step5-num">4</span><b>Tap Start &amp; confirm</b><p>Start charging from your app wallet. Wait 15–30 seconds until the dashboard confirms power is flowing.</p></div>' +
          '<div class="step5-card"><span class="step5-num">5</span><b>Stop first, then unplug</b><p>Tap Stop in the app, wait for unlock click, pull the gun straight out, and hang it back neatly.</p></div>' +
        '</div>' +
        '<h3 style="font-size:19px;margin:16px 0 10px">Quick EV glossary</h3>' +
        '<dl class="glossary-grid" style="margin-bottom:18px">' +
          '<div class="gl-card"><dt>kW vs kWh</dt><dd><strong>kW</strong> is charging speed (flow). <strong>kWh</strong> is battery energy (tank size).</dd></div>' +
          '<div class="gl-card"><dt>DC / AC</dt><dd><strong>DC</strong> = fast highway stop (20–60+ min). <strong>AC</strong> = slow overnight hotel/home plug.</dd></div>' +
          '<div class="gl-card"><dt>Gun</dt><dd>The heavy cable &amp; plug; dual-gun chargers may share power when both are busy.</dd></div>' +
          '<div class="gl-card"><dt>CCS2</dt><dd>Standard DC fast-charging connector for most modern EVs in India.</dd></div>' +
          '<div class="gl-card"><dt>15A</dt><dd>Large 3-pin wall socket at hotels/homestays for slow overnight top-ups.</dd></div>' +
          '<div class="gl-card"><dt>Ghat</dt><dd>Steep winding Western Ghats hill road where speeds drop and chargers thin out.</dd></div>' +
          '<div class="gl-card"><dt>DC (n/a)</dt><dd>Fast charger whose exact kW rating is unlisted — check PlugShare for speed and leave extra time.</dd></div>' +
        '</dl>' +
        '<div class="split">' +
          '<div class="table-wrap"><table class="dt stack"><thead><tr><th>App / Network</th><th>Stops covered</th><th>Payment</th><th>Setup note</th></tr></thead><tbody>' +
            D.apps.map(function (a) { return '<tr><th>' + esc(a[0]) + '</th><td data-l="Stops">' + esc(a[1]) + '</td><td data-l="Payment">' + esc(a[2]) + '</td><td data-l="Note">' + esc(a[3]) + '</td></tr>'; }).join("") +
          '</tbody></table></div>' +
          '<div class="down-box" style="margin-top:0"><h3>If a charger is down or busy</h3><ol>' +
            '<li><strong>Use the backup shown under that stop.</strong></li>' +
            '<li><strong>Check PlugShare &amp; operator app</strong> for live gun status before moving on.</li>' +
            '<li><strong>Try the other gun or restart</strong> (wait 60 seconds, call app helpline).</li>' +
            '<li><strong>Slow down to 60–70 km/h</strong> and ease AC to stretch remaining km.</li>' +
            '<li><strong>Fall back to slow DC or a 15A socket</strong> at a hotel or homestay.</li>' +
            '<li><strong>Never enter a ghat low.</strong> Turn back to the previous town rather than risking Anmod, Chorla, Gersoppa or Sirsi–Kumta.</li>' +
          '</ol></div>' +
        '</div>';
    }

    var isFocusedRoute = isEV() && tab === "all-chargers" && !!(ui.routeChargersId && ROUTE_BY_ID[ui.routeChargersId]);
    return (isFocusedRoute ? '<div class="is-focused-route-view">' : '') +
      header + '<div class="wrap view-body">' + tabs + content + '</div>' +
      (isFocusedRoute ? '</div>' : '');
  }

  /* ── VIEW 3: DAY-BY-DAY PLAN ── */
  function timeOptions(selected) {
    var out = "";
    for (var h = 4; h <= 16; h += 0.5) {
      out += '<option value="' + h + '"' + (Math.abs(h - selected) < 0.01 ? " selected" : "") + '>' + fmtClock(h) + '</option>';
    }
    return out;
  }

  function renderPlanView(sched, costs, summary) {
    var header = viewHeader(
      "Itinerary",
      "Day-by-Day Plan",
      "Edit departure times, day titles, working hours, stops, sights, " + (isEV() ? "chargers" : "food breaks") + ", and stays. Every stop includes a Google Maps link.",
      "var(--accent)",
      '<button type="button" class="btn btn-ghost" data-nav-view="costs">See Budget &rarr;</button>' +
      '<button type="button" class="btn btn-primary" data-open-modal="export">Save &amp; Share</button>'
    );

    var bannerHtml = "";
    if (isEV() && summary.totalFlagged > 0) {
      var wg = summary.worstGap;
      bannerHtml += '<div class="callout ' + (wg.level === "bad" ? "bad" : "warn") + '" style="margin-bottom:12px"><div><strong>Range check:</strong> ' +
        plural(summary.totalFlagged, "stretch", "stretches") + ' exceed 70% of your EV range (~' + state.evRangeKm + ' km). Longest: <strong>' + esc(wg.from) + ' → ' + esc(wg.to) + ' (≈' + wg.km + ' km on Day ' + wg.dayNum + ')</strong>.</div></div>';
    }
    if (state.workEnabled) {
      bannerHtml += '<div class="callout info" style="margin-bottom:12px"><div><strong>Working hours active:</strong> ' + fmtClock(state.workStartH) + '–' + fmtClock(state.workEndH) + (state.workNote ? " · " + esc(state.workNote) : "") + '. Stops overlapping this window show an amber badge.</div></div>';
    }

    var jumpHtml = '<div class="day-jump">' + sched.days.map(function (d) {
      var lbl;
      if (d.type === "drive") {
        if (d.kind === "go" && d.nightType === "goa") lbl = "Day " + d.dayNum + " · To Goa";
        else if (d.kind === "back" && !d.nightType) lbl = "Day " + d.dayNum + " · Return";
        else lbl = "Day " + d.dayNum + " · " + d.route.short;
      } else {
        lbl = "Day " + d.dayNum + " · Goa";
      }
      return '<button type="button" data-jump-day="day-card-' + d.dayNum + '">' + esc(lbl) + '</button>';
    }).join("") + '</div>';

    var daysHtml = sched.days.map(function (day, idx) {
      var dateStr = fmtDate(day.date);
      var stayCost = costs.dayStayCosts[idx];
      var dayMeta = state.dayMeta[day.dayKey] || {};
      var accKey = "day-card-" + day.dayNum;
      var open = ui.openAccKeys[accKey] != null ? ui.openAccKeys[accKey] : (!isMobile() || idx === 0);

      if (day.type === "drive") {
        var leg = day.leg;
        var tl = summary.timelines[day.dayNum];
        var hasAlt = !!(day.route.altGoLegs && day.route.altGoLegs[day.baseLegId]);
        var dayTitle = dayMeta.title || leg.title;
        var selSights = state.legSights[day.route.id] || [];
        var stopCount = isEV() ? Object.keys(state.chargerPicks[leg.id] || {}).length : Object.keys(state.foodStopPicks[leg.id] || {}).length;

        return '<details class="day-acc ' + (day.kind === "go" ? "drive-go" : "drive-back") + '" id="' + accKey + '" data-acc-key="' + accKey + '"' + (open ? " open" : "") + '>' +
          '<summary>' +
            '<div class="day-sum-main">' +
              '<div class="day-kicker">' +
                '<span class="pill ' + (day.kind === "go" ? "blue" : "warm") + '">Day ' + day.dayNum + ' · ' + (day.kind === "go" ? "Going" : "Return") + '</span>' +
                '<span>' + esc(dateStr) + '</span>' +
                (stayCost && stayCost.isPeak ? '<span class="pill bad">Peak night</span>' : '') +
                (isEV() && tl.gapInfo.flagged.length ? '<span class="pill bad">Long gap</span>' : '') +
                (tl.ghatAfterDark ? '<span class="pill warn">Ghat after dark</span>' : '') +
              '</div>' +
              '<div class="day-title">' + esc(dayTitle) + '</div>' +
              '<div class="day-meta">' + leg.km + ' km · ' + fmtDrive(leg.driveH) + ' drive · ' + plural(stopCount, isEV() ? "charger" : "food stop") + ' · Finish ≈ ' + fmtClock(tl.arr) + '</div>' +
            '</div>' +
            '<span class="day-chev"></span>' +
          '</summary>' +
          '<div class="day-body">' +
            '<div class="day-controls-bar">' +
              '<label class="time-pick">Leave <select data-dep-leg="' + leg.id + '">' + timeOptions(tl.dep) + '</select></label>' +
              '<div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center">' +
                '<button type="button" class="btn btn-ghost btn-sm" data-edit-day="' + esc(day.dayKey) + '" data-edit-day-title="' + esc(dayTitle) + '" data-edit-leg-id="' + esc(leg.id) + '">Edit day / km</button>' +
                '<button type="button" class="btn btn-ghost btn-sm" data-add-day-stop="' + esc(day.dayKey) + '" data-is-drive="1">+ Add stop</button>' +
                '<span class="arr-pill">Finish ≈ ' + fmtClock(tl.arr) + '</span>' +
              '</div>' +
            '</div>' +
            '<p style="font-size:13.5px;color:var(--ink)">' + esc(isEV() ? leg.summary : (leg.summaryNonEv || "")) + (state.legOverrides[leg.id] ? ' <span class="pill warn" style="margin-left:4px">Baseline description · overridden to ' + leg.km + ' km / ' + fmtDrive(leg.driveH) + '</span>' : '') + (dayMeta.note ? ' <br><strong>Your note:</strong> ' + esc(dayMeta.note) : '') + '</p>' +
            (tl.ghatAfterDark ? '<div class="callout warn"><div><strong>Ghat after dark:</strong> Estimated exit around ' + fmtClock(tl.ghatEndT) + ' (after 6:15 pm). Leave earlier or skip optional stops to finish in daylight.</div></div>' : '') +
            (isEV() ? tl.gapInfo.flagged.map(function (fg) {
              var inGap = getLegChargers(leg.id, false).filter(function (x) {
                return x.c.status === "working" && x.e.km > fg.fromKm && x.e.km < fg.toKm;
              }).sort(function (a, b) { return (b.c.kw || 0) - (a.c.kw || 0); });
              var sug = inGap[0] || null;
              return '<div class="callout ' + (fg.level === "bad" ? "bad" : "warn") + '"><div><strong>Range warning (' + fg.km + ' km):</strong> ' + esc(fg.from) + ' → ' + esc(fg.to) + ' exceeds ' + (fg.level === "bad" ? "85%" : "70%") + ' of your ~' + state.evRangeKm + ' km range.' +
                '<div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:8px">' +
                  (sug ? '<button type="button" class="btn btn-primary btn-sm" data-quick-add-gap-charger="' + esc(leg.id) + '" data-charger-id="' + esc(sug.c.id) + '">+ Add ' + esc(sug.c.name.split(",")[0]) + ' (km ' + sug.e.km + ', ' + esc(kwText(sug.c)) + ')</button>' : '') +
                  '<button type="button" class="btn btn-ghost btn-sm" data-open-gap-picker="' + esc(leg.id) + '">Pick charger in gap</button>' +
                '</div></div></div>';
            }).join("") : '') +
            (isEV() && leg.gap ? '<div class="callout warn"><div><strong>EV gap note:</strong> ' + esc(leg.gap) + '</div></div>' : '') +
            (!isEV() && !day.route.ghatGood ? '<div class="callout warn"><div><strong>Ghat note:</strong> ' + esc(day.route.ghatWarn) + '</div></div>' : '') +
            (hasAlt ? '<div style="margin-top:8px"><button type="button" class="chip" data-tgl-alt="' + day.baseLegId + '" aria-pressed="' + (!!state.altLegs[day.baseLegId]) + '">' + (state.altLegs[day.baseLegId] ? "Switch back to Anmod route" : "Compare Yellapur–Karwar detour (+90 km)") + '</button></div>' : '') +

            '<div class="tl-box">' +
              '<div class="tl-head"><h4>Estimated timeline</h4><span style="font-size:11.5px;color:var(--muted)">' + (isEV() ? "Meal stop " + D.mealChargeMin + "m / Top-up " + D.topupMin + "m" : "Normal drive &amp; meal stops") + '</span></div>' +
              '<ul class="tl-list">' + tl.timeline.map(function (it) {
                return '<li class="tl-item"><span class="tl-time">' + esc(it.time) + '</span>' +
                  '<div class="tl-body"><b>' + esc(it.title) + '</b><div class="tl-sub">' + esc(it.sub) + '</div>' +
                    (it.backup ? '<div class="tl-backup"><strong>Backup:</strong> ' + esc(it.backup) + '</div>' : '') +
                    (it.warn ? '<div><span class="tl-warn">⚠ ' + esc(it.warn) + '</span></div>' : '') +
                    (it.workWarn ? '<div><span class="tl-work-warn">🕒 Overlaps work hours</span></div>' : '') +
                  '</div>' +
                  '<div class="tl-acts">' +
                    (it.c ? '<span class="kw-pill ' + kwTier(it.c) + '">' + esc(kwText(it.c)) + '</span>' : '') +
                    (it.customId ? '<button type="button" class="btn-icon" data-rm-custom-stop="' + esc(day.dayKey) + '" data-stop-id="' + esc(it.customId) + '" aria-label="Remove stop">×</button>' : '') +
                    (it.q ? '<a class="gmaps-btn alt" href="' + gmapsSearch(it.q) + '" target="_blank" rel="noopener">Maps ↗</a>' : '') +
                  '</div></li>';
              }).join("") + '</ul>' +
              '<div class="gmaps-row">' + tl.routeLinks.urls.map(function (u, i) {
                var stopTxt = u.wpCount > 0 ? plural(u.wpCount, "stop") : "final stretch";
                var lbl = tl.routeLinks.urls.length > 1
                  ? "Route part " + (i + 1) + "/" + tl.routeLinks.urls.length + " (" + stopTxt + ") ↗"
                  : "Open day in Google Maps (" + stopTxt + ") ↗";
                return '<a class="gmaps-btn" href="' + u.url + '" target="_blank" rel="noopener">' + lbl + '</a>';
              }).join("") +
              (!isEV() ? (function () { var fm = fuelStationMapsInfo(leg); return '<a class="gmaps-btn alt" href="' + fm.url + '" target="_blank" rel="noopener">' + esc(fm.label) + '</a>'; })() : '') +
              '</div>' +
            '</div>' +

            '<div class="day-subgrid">' +
              '<div class="sub-box"><h4>En-route sights</h4><div class="check-list">' +
                (day.route.sights || []).map(function (s) {
                  var on = selSights.indexOf(s.id) >= 0;
                  var pl = (s.placements || []).filter(function (p) { return p.legId === leg.id; })[0];
                  var noteLoc = pl ? (pl.at === "before" ? "Before departure" : pl.at === "after" ? "After arrival" : "En route ~km " + pl.km) : "On other leg";
                  return '<label class="check-row"><input type="checkbox" data-sight-route="' + day.route.id + '" data-sight-id="' + s.id + '"' + (on ? " checked" : "") + '>' +
                    '<span><b>' + esc(s.n) + '</b><small>' + esc(noteLoc) + ' · ' + esc(s.w) + '</small></span></label>';
                }).join("") +
              '</div></div>' +
              '<div class="sub-box"><h4>Overnight stay' + (stayCost && stayCost.isPeak ? ' <span class="pill bad">Peak</span>' : '') + '</h4>' +
                renderInlineStayPicker(day.stayKey, day.nightType) +
              '</div>' +
            '</div>' +

            '<details class="acc" style="margin-top:12px" data-acc-key="stops-' + leg.id + '"' + (ui.openAccKeys["stops-" + leg.id] ? " open" : "") + '>' +
              '<summary><span>' + (isEV() ? "Change chargers (" + stopCount + " selected)" : "Change food &amp; break stops (" + stopCount + " selected)") + '</span><small>km order</small></summary>' +
              '<div class="acc-body">' + (isEV() ? renderChargerPicker(leg, "p", true, false) : renderFoodStopPicker(leg)) + '</div>' +
            '</details>' +
          '</div></details>';
      } else {
        var gDay = ensureGoaDay(day.goaIdx);
        var gTl = computeGoaTimeline(day);
        var dayTitleG = dayMeta.title || ("Goa Day " + (day.goaIdx + 1) + " — " + (gDay.area === "S" ? "South Goa" : "North Goa"));

        return '<details class="day-acc goa-day" id="' + accKey + '" data-acc-key="' + accKey + '"' + (open ? " open" : "") + '>' +
          '<summary>' +
            '<div class="day-sum-main">' +
              '<div class="day-kicker"><span class="pill ok">Day ' + day.dayNum + ' · Goa</span><span>' + esc(dateStr) + '</span>' + (stayCost && stayCost.isPeak ? '<span class="pill bad">Peak night</span>' : '') + '</div>' +
              '<div class="day-title">' + esc(dayTitleG) + '</div>' +
              '<div class="day-meta">' + plural(gTl.rows.length, "stop") + (gTl.rows.length ? " · " + fmtClock(gDay.start) + "–" + fmtClock(gTl.finishT) : "") + '</div>' +
            '</div>' +
            '<span class="day-chev"></span>' +
          '</summary>' +
          '<div class="day-body">' +
            '<div class="day-controls-bar">' +
              '<div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center">' +
                '<select data-gday-area="' + day.goaIdx + '" style="min-height:44px;padding:6px 12px;border-radius:999px;border:1px solid var(--line);background:var(--surface-2);font-size:13px;font-weight:600">' +
                  '<option value="N"' + (gDay.area === "N" ? " selected" : "") + '>North Goa day</option>' +
                  '<option value="S"' + (gDay.area === "S" ? " selected" : "") + '>South Goa day</option>' +
                '</select>' +
                '<label class="time-pick">Start <select data-gday-start="' + day.goaIdx + '">' + timeOptions(gDay.start || 9) + '</select></label>' +
              '</div>' +
              '<div style="display:flex;flex-wrap:wrap;gap:6px">' +
                '<button type="button" class="btn btn-ghost btn-sm" data-edit-day="' + esc(day.dayKey) + '" data-edit-day-title="' + esc(dayTitleG) + '">Edit title / note</button>' +
                '<button type="button" class="btn btn-ghost btn-sm" data-add-day-stop="' + esc(day.dayKey) + '" data-is-drive="0">+ Add custom stop</button>' +
                (gDay.manualOrder ? '<button type="button" class="btn btn-ghost btn-sm" data-autosort-gday="' + day.goaIdx + '">Auto-sort by time</button>' : '') +
              '</div>' +
            '</div>' +
            (dayMeta.note ? '<p style="font-size:13px;color:var(--muted);margin-bottom:8px"><strong>Your note:</strong> ' + esc(dayMeta.note) + '</p>' : '') +

            '<div class="tl-box">' +
              '<div class="tl-head"><h4>Estimated Goa timeline</h4><span style="font-size:11.5px;color:var(--muted)">' + (gDay.manualOrder ? "Custom manual order" : "Auto-ordered by time of day") + '</span></div>' +
              (gTl.rows.length
                ? '<ul class="tl-list">' + gTl.rows.map(function (r, rIdx) {
                    var x = r.item;
                    var canMove = !r.isCustomStop && !r.isEvent;
                    return '<li class="tl-item"><span class="tl-time">' + esc(r.time) + '</span>' +
                      '<div class="tl-body"><b>' + esc(x.n) + '</b><div class="tl-sub">' + esc(x.loc || "") + (r.durMin ? " · ~" + r.durMin + "m" : "") + (r.xferLabel ? " · " + esc(r.xferLabel) : "") + (x.hrs ? " · " + esc(x.hrs) : "") + (r.freeNote ? " · " + esc(r.freeNote) : "") + (x.ord ? " · Try: " + esc(x.ord) : "") + '</div>' +
                        (r.warn ? '<div><span class="tl-warn">⚠ ' + esc(r.warn) + '</span></div>' : '') +
                        (r.workWarn ? '<div><span class="tl-work-warn">🕒 Overlaps work hours</span></div>' : '') +
                      '</div>' +
                      '<div class="tl-acts">' +
                        (canMove ? '<button type="button" class="btn-icon" data-gday-move="' + day.goaIdx + '" data-item-id="' + esc(r.id) + '" data-dir="-1" aria-label="Move up"' + (rIdx === 0 ? " disabled" : "") + '>↑</button>' +
                                   '<button type="button" class="btn-icon" data-gday-move="' + day.goaIdx + '" data-item-id="' + esc(r.id) + '" data-dir="1" aria-label="Move down"' + (rIdx === gTl.rows.length - 1 ? " disabled" : "") + '>↓</button>' : '') +
                        '<a class="gmaps-btn alt" href="' + gmapsSearch(x.q) + '" target="_blank" rel="noopener">Maps ↗</a>' +
                        (r.isCustomStop
                          ? '<button type="button" class="btn-icon" data-rm-custom-stop="' + esc(day.dayKey) + '" data-stop-id="' + esc(r.id) + '" aria-label="Remove">×</button>'
                          : (!r.isEvent ? '<button type="button" class="btn-icon" data-rm-gday-item="' + day.goaIdx + '" data-item-id="' + esc(r.id) + '" aria-label="Remove">×</button>' : '')) +
                      '</div></li>';
                  }).join("") + '</ul>'
                : '<div class="empty-state" style="padding:18px"><p>No stops added yet. Add spots from Places &amp; Sights or Restaurants, or tap "+ Add custom stop".</p><div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="btn btn-ghost btn-sm" data-nav-view="places">Browse Places</button><button type="button" class="btn btn-ghost btn-sm" data-nav-view="restaurants">Browse Restaurants</button></div></div>') +
              (gTl.routeLinks ? '<div class="gmaps-row">' + gTl.routeLinks.urls.map(function (u, i) {
                var lbl = gTl.routeLinks.urls.length > 1
                  ? "Goa route part " + (i + 1) + "/" + gTl.routeLinks.urls.length + " (" + plural(u.wpCount, "stop") + ") ↗"
                  : "Open day in Google Maps ↗";
                return '<a class="gmaps-btn" href="' + u.url + '" target="_blank" rel="noopener">' + lbl + '</a>';
              }).join("") + '</div>' : '') +
            '</div>' +

            '<div class="sub-box" style="margin-top:12px"><h4>Stay tonight (' + esc(dateStr) + ')' + (stayCost && stayCost.isPeak ? ' <span class="pill bad">Peak</span>' : '') + '</h4>' +
              renderInlineStayPicker(day.stayKey, "goa") +
            '</div>' +
          '</div></details>';
      }
    }).join("");

    return header + '<div class="wrap view-body">' + bannerHtml + jumpHtml + daysHtml +
      (isEV() ? '<div class="down-box"><h3>If a charger is down or busy</h3><ol>' +
        '<li><strong>Use the backup shown under that stop.</strong></li>' +
        '<li><strong>Check PlugShare &amp; operator app</strong> before leaving for the next town.</li>' +
        '<li><strong>Try the other gun or restart</strong> and wait 60 seconds.</li>' +
        '<li><strong>Slow down to 60–70 km/h</strong> and ease AC to stretch remaining range.</li>' +
        '<li><strong>Fall back to slow DC or a 15A socket</strong> at a hotel or homestay.</li>' +
        '<li><strong>Never enter a ghat low.</strong></li>' +
      '</ol></div>' : '') +
    '</div>';
  }

  function renderInlineStayPicker(stayKey, stayTypeKey) {
    var def = D.stays[stayTypeKey];
    if (!def) return '<p style="font-size:13px;color:var(--muted)">Home in Bengaluru.</p>';
    var cur = ensureStay(stayKey, stayTypeKey);
    return '<div class="setup-grid">' +
      '<div class="field"><label>Stay tier</label><select data-stay-tier="' + esc(stayKey) + '" data-stay-type="' + esc(stayTypeKey) + '">' +
        def.tiers.map(function (t) { return '<option value="' + esc(t.id) + '"' + (t.id === cur.tier ? " selected" : "") + '>' + esc(t.label) + '</option>'; }).join("") +
      '</select></div>' +
      '<div class="field"><label>Area</label><select data-stay-area="' + esc(stayKey) + '" data-stay-type="' + esc(stayTypeKey) + '">' +
        def.areas.map(function (a) { return '<option value="' + esc(a) + '"' + (a === cur.area ? " selected" : "") + '>' + esc(a) + '</option>'; }).join("") +
      '</select></div>' +
    '</div>' +
    '<div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:8px;align-items:center">' +
      '<a class="gmaps-btn alt" href="' + gmapsSearch(stayAreaMapsQuery(stayTypeKey, cur.area)) + '" target="_blank" rel="noopener">Area on Maps ↗</a>' +
      (stayTypeKey === "goa" ? '<button type="button" class="btn btn-ghost btn-sm" data-apply-all-goa="' + esc(stayKey) + '">Apply to all Goa nights</button>' : '') +
      (isEV() && (stayTypeKey === "dandeli" || stayTypeKey === "gokarna" || stayTypeKey === "bhadra") ? '<span class="pill warn">Ask stay for 15A socket</span>' : '') +
    '</div>';
  }

  /* ── VIEW 4: RESTAURANTS ── */
  function renderRestaurantsView(sched) {
    var flt = ui.foodFilter;
    var all = getAllRestaurants(true);
    var hiddenCount = all.filter(function (f) { return f.hidden; }).length;
    var q = flt.q.trim().toLowerCase();
    var shown = all.filter(function (f) {
      if (f.hidden && !flt.showHidden) return false;
      if (flt.area !== "all" && f.a !== flt.area) return false;
      if (q && (f.n + " " + (f.loc || "") + " " + (f.ord || "") + " " + (f.note || "")).toLowerCase().indexOf(q) < 0) return false;
      return true;
    });

    var header = viewHeader(
      "Food & Drinks",
      "Restaurants & Cafés",
      "Goan thalis, beach shacks, bakeries, heritage dining, and local drinks — add your own spots, edit, hide, or reorder any card.",
      "var(--warm)",
      '<button type="button" class="btn btn-primary" data-open-add-food>+ Add restaurant</button>'
    );

    var bar = '<div class="filter-bar">' +
      '<div class="seg-group">' +
        '<button type="button" class="seg-btn" data-food-area="all" aria-pressed="' + (flt.area === "all") + '">All</button>' +
        '<button type="button" class="seg-btn" data-food-area="N" aria-pressed="' + (flt.area === "N") + '">North Goa</button>' +
        '<button type="button" class="seg-btn" data-food-area="S" aria-pressed="' + (flt.area === "S") + '">South Goa</button>' +
      '</div>' +
      '<input type="search" id="food-q" placeholder="Search name, dish, or area…" value="' + esc(flt.q) + '" aria-label="Search restaurants">' +
      (hiddenCount ? '<button type="button" class="chip" data-toggle-food-hidden aria-pressed="' + flt.showHidden + '">Hidden (' + hiddenCount + ')</button>' : '') +
    '</div>';

    var hasQ = !!q;
    var visible = hasQ ? shown : shown.slice(0, ui.foodLimit);
    var remaining = shown.length - visible.length;

    var grid = visible.length
      ? '<div class="cards-grid">' + visible.map(function (f, i) {
          var addSel = sched.goaDaysCount > 0 && !f.hidden
            ? '<select class="quick-add-sel" data-quick-add="' + esc(f.id) + '" aria-label="Add to Goa day"><option value="">+ Day</option>' +
                Array.from({ length: sched.goaDaysCount }).map(function (_, di) { return '<option value="' + di + '">Goa Day ' + (di + 1) + '</option>'; }).join("") + '</select>'
            : '';
          return '<article class="item-card' + (f.hidden ? " is-hidden" : "") + (f.isCustom ? " is-custom" : "") + '" id="food-card-' + esc(f.id) + '">' +
            '<div class="item-card-top"><h3>' + esc(f.n) + '</h3><span class="loc">' + (f.a === "N" ? "North" : "South") + ' · ' + esc(f.loc || "") + '</span></div>' +
            '<div class="item-card-tags">' +
              (f.isCustom ? '<span class="pill accent">Custom</span>' : '') +
              (f.hidden ? '<span class="pill bad">Hidden</span>' : '') +
              (f.hrs ? '<span class="pill">' + esc(f.hrs) + '</span>' : '') +
            '</div>' +
            (f.note ? '<p>' + esc(f.note) + '</p>' : '') +
            (f.ord ? '<div class="item-highlight"><b>Try:</b> ' + esc(f.ord) + '</div>' : '') +
            '<div class="item-card-foot">' +
              '<span>' + (f.pa > 0 ? "≈" + inr(f.pa) + "/person" : "Price n/a") + '</span>' +
              '<div class="item-actions">' +
                '<button type="button" class="btn-icon" data-move-food="' + esc(f.id) + '" data-swap-id="' + esc(i > 0 ? visible[i - 1].id : "") + '" aria-label="Move up"' + (i === 0 ? " disabled" : "") + '>↑</button>' +
                '<button type="button" class="btn-icon" data-move-food="' + esc(f.id) + '" data-swap-id="' + esc(i < visible.length - 1 ? visible[i + 1].id : "") + '" aria-label="Move down"' + (i === visible.length - 1 ? " disabled" : "") + '>↓</button>' +
                '<button type="button" class="btn-icon" data-edit-food="' + esc(f.id) + '" aria-label="Edit">✎</button>' +
                '<button type="button" class="btn-icon" data-hide-food="' + esc(f.id) + '" aria-label="' + (f.hidden ? "Show" : "Hide") + '">' + (f.hidden ? "👁" : "✕") + '</button>' +
                addSel +
                '<a class="gmaps-btn alt" href="' + gmapsSearch(f.q || f.n) + '" target="_blank" rel="noopener">Maps ↗</a>' +
              '</div>' +
            '</div>' +
          '</article>';
        }).join("") + '</div>' +
        (remaining > 0
          ? '<div class="show-more-wrap">' +
              '<button type="button" class="btn btn-outline" data-show-more-food>Show more (' + remaining + ' left)</button>' +
              '<button type="button" class="btn btn-ghost" data-show-all-food>Show all</button>' +
            '</div>'
          : '')
      : '<div class="empty-state"><h3>No restaurants match</h3><p>Clear your filter or add your own restaurant.</p></div>';

    var drinks = '<div style="margin-top:28px" id="drinks-section">' +
      '<h2 style="font-size:21px;margin-bottom:4px">Local drinks to try</h2>' +
      '<p style="font-size:13.5px;color:var(--muted)">Never drink and drive.</p>' +
      '<div class="drinks-grid">' + D.drinks.map(function (d) {
        return '<div class="drink-card"><div class="drink-card-head"><b style="font-size:14px">' + esc(d[0]) + '</b>' +
          '<span class="pill ' + (d[1] ? "warm" : "ok") + '">' + (d[1] ? "Alcoholic" : "Zero alcohol") + '</span></div>' +
          '<p>' + esc(d[2]) + '</p></div>';
      }).join("") + '</div>' +
      '<div class="callout info" style="margin-top:14px"><div><strong>Visiting a floating casino?</strong> Goa bars anyone under 21 from gaming areas. See our <a href="../2026-12-25-goa-casino-games-guide/">simple first-timer’s guide to Goa casino games</a>.</div></div>' +
    '</div>';

    var countLabel = remaining > 0
      ? 'Showing ' + visible.length + ' of ' + plural(shown.length, "restaurant")
      : 'Showing ' + plural(shown.length, "restaurant");
    return header + '<div class="wrap view-body">' + bar + '<div style="font-size:12.5px;color:var(--muted);margin-bottom:8px">' + countLabel + '</div>' + grid + drinks + '</div>';
  }

  /* ── VIEW 5: PLACES & SIGHTS ── */
  function renderPlacesView(sched) {
    var flt = ui.placeFilter;
    var all = getAllPlaces(true);
    var hiddenCount = all.filter(function (p) { return p.hidden; }).length;
    var q = flt.q.trim().toLowerCase();
    var shown = all.filter(function (p) {
      if (p.hidden && !flt.showHidden) return false;
      if (flt.area !== "all" && p.a !== flt.area) return false;
      if (flt.kind !== "all" && p.t !== flt.kind) return false;
      if (flt.easy && !p.easy) return false;
      if (q && (p.n + " " + (p.loc || "") + " " + (p.note || "")).toLowerCase().indexOf(q) < 0) return false;
      return true;
    });

    var header = viewHeader(
      "Sightseeing",
      "Places & Sights",
      "Every Goa beach, fort, temple, waterfall, museum, and en-route Karnataka sight. Add your own spots, edit, hide, or reorder.",
      "var(--indigo)",
      '<button type="button" class="btn btn-primary" data-open-add-place>+ Add place</button>'
    );

    var bar = '<div class="filter-bar">' +
      '<div class="seg-group">' +
        '<button type="button" class="seg-btn" data-place-area="all" aria-pressed="' + (flt.area === "all") + '">All</button>' +
        '<button type="button" class="seg-btn" data-place-area="N" aria-pressed="' + (flt.area === "N") + '">North</button>' +
        '<button type="button" class="seg-btn" data-place-area="S" aria-pressed="' + (flt.area === "S") + '">South</button>' +
        '<button type="button" class="seg-btn" data-place-area="R" aria-pressed="' + (flt.area === "R") + '">En Route</button>' +
      '</div>' +
      '<select id="place-kind" aria-label="Filter by category">' +
        '<option value="all"' + (flt.kind === "all" ? " selected" : "") + '>All categories</option>' +
        Object.keys(TYPE_LABELS).filter(function (k) { return k !== "food"; }).map(function (k) {
          return '<option value="' + k + '"' + (flt.kind === k ? " selected" : "") + '>' + esc(TYPE_LABELS[k]) + '</option>';
        }).join("") +
      '</select>' +
      '<button type="button" class="chip" data-toggle-place-easy aria-pressed="' + flt.easy + '">Easy walk only</button>' +
      '<input type="search" id="place-q" placeholder="Search beach, fort, temple, area…" value="' + esc(flt.q) + '" aria-label="Search places">' +
      (hiddenCount ? '<button type="button" class="chip" data-toggle-place-hidden aria-pressed="' + flt.showHidden + '">Hidden (' + hiddenCount + ')</button>' : '') +
    '</div>';

    var hasQ = !!q;
    var visible = hasQ ? shown : shown.slice(0, ui.placeLimit);
    var remaining = shown.length - visible.length;

    var grid = visible.length
      ? '<div class="cards-grid">' + visible.map(function (p, i) {
          var addSel = "";
          if (!p.hidden && p.a !== "R" && sched.goaDaysCount > 0) {
            addSel = '<select class="quick-add-sel" data-quick-add="' + esc(p.id) + '" aria-label="Add to Goa day"><option value="">+ Day</option>' +
              Array.from({ length: sched.goaDaysCount }).map(function (_, di) { return '<option value="' + di + '">Goa Day ' + (di + 1) + '</option>'; }).join("") + '</select>';
          } else if (!p.hidden && p.isRouteSight && p.routeId) {
            var inRoute = (state.legSights[p.routeId] || []).indexOf(p.id) >= 0;
            addSel = '<button type="button" class="btn ' + (inRoute ? "btn-primary" : "btn-outline") + ' btn-sm" style="padding:0 8px;min-width:0;font-size:11.5px" data-toggle-route-sight="' + esc(p.id) + '" data-sight-route-id="' + esc(p.routeId) + '">' + (inRoute ? "✓ " + esc(p.routeName || "Route") : "+ " + esc(p.routeName || "Route")) + '</button>';
          } else if (!p.hidden && p.a === "R") {
            var driveDays = sched.days.filter(function (d) { return d.type === "drive"; });
            if (driveDays.length) {
              addSel = '<select class="quick-add-sel" data-quick-add-enroute="' + esc(p.id) + '" aria-label="Add to drive day"><option value="">+ Day</option>' +
                driveDays.map(function (d) { return '<option value="' + esc(d.dayKey) + '">Day ' + d.dayNum + ' · ' + esc(d.route.short) + '</option>'; }).join("") + '</select>';
            }
          }
          var locBadge = p.a === "R" ? esc(p.routeName || "En route") : ((p.a === "N" ? "North" : "South") + " · " + esc(p.loc || ""));
          return '<article class="item-card' + (p.hidden ? " is-hidden" : "") + (p.isCustom ? " is-custom" : "") + '" id="place-card-' + esc(p.id) + '">' +
            '<div class="item-card-top"><h3>' + esc(p.n) + '</h3><span class="loc">' + locBadge + '</span></div>' +
            '<div class="item-card-tags">' +
              '<span class="pill accent">' + esc(TYPE_LABELS[p.t] || p.t || "Place") + '</span>' +
              '<span class="pill ' + (p.easy ? "ok" : "warn") + '">' + (p.easy ? "Easy walk" : "Steps / rough") + '</span>' +
              (p.isCustom ? '<span class="pill indigo">Custom</span>' : '') +
              (p.hidden ? '<span class="pill bad">Hidden</span>' : '') +
              (p.warn ? '<span class="pill bad">' + esc(p.warn) + '</span>' : '') +
            '</div>' +
            (p.note ? '<p>' + esc(p.note) + '</p>' : '') +
            '<div class="item-card-foot">' +
              '<span>' + (p.pa > 0 ? "≈" + inr(p.pa) : "Free") + (p.hrs ? " · " + esc(p.hrs) : "") + '</span>' +
              '<div class="item-actions">' +
                '<button type="button" class="btn-icon" data-move-place="' + esc(p.id) + '" data-swap-id="' + esc(i > 0 ? visible[i - 1].id : "") + '" aria-label="Move up"' + (i === 0 ? " disabled" : "") + '>↑</button>' +
                '<button type="button" class="btn-icon" data-move-place="' + esc(p.id) + '" data-swap-id="' + esc(i < visible.length - 1 ? visible[i + 1].id : "") + '" aria-label="Move down"' + (i === visible.length - 1 ? " disabled" : "") + '>↓</button>' +
                '<button type="button" class="btn-icon" data-edit-place="' + esc(p.id) + '" aria-label="Edit">✎</button>' +
                '<button type="button" class="btn-icon" data-hide-place="' + esc(p.id) + '" aria-label="' + (p.hidden ? "Show" : "Hide") + '">' + (p.hidden ? "👁" : "✕") + '</button>' +
                addSel +
                '<a class="gmaps-btn alt" href="' + gmapsSearch(p.q || p.n) + '" target="_blank" rel="noopener">Maps ↗</a>' +
              '</div>' +
            '</div>' +
          '</article>';
        }).join("") + '</div>' +
        (remaining > 0
          ? '<div class="show-more-wrap">' +
              '<button type="button" class="btn btn-outline" data-show-more-places>Show more (' + remaining + ' left)</button>' +
              '<button type="button" class="btn btn-ghost" data-show-all-places>Show all</button>' +
            '</div>'
          : '')
      : '<div class="empty-state"><h3>No places match</h3><p>Adjust filters or add a custom sight.</p></div>';

    var countLabel = remaining > 0
      ? 'Showing ' + visible.length + ' of ' + plural(shown.length, "place")
      : 'Showing ' + plural(shown.length, "place");
    return header + '<div class="wrap view-body">' + bar + '<div style="font-size:12.5px;color:var(--muted);margin-bottom:8px">' + countLabel + '</div>' + grid + '</div>';
  }

  /* ── VIEW 6: EVENTS (Empty by default — readers add their own!) ── */
  function renderEventsView() {
    var flt = ui.eventFilter;
    var all = getAllEvents(true);
    var hiddenCount = all.filter(function (e) { return e.hidden; }).length;
    var q = flt.q.trim().toLowerCase();
    var shown = all.filter(function (ev) {
      if (ev.hidden && !flt.showHidden) return false;
      if (q && (ev.title + " " + (ev.venue || "") + " " + (ev.area || "") + " " + (ev.category || "") + " " + (ev.note || "")).toLowerCase().indexOf(q) < 0) return false;
      return true;
    });

    var header = viewHeader(
      "Events & New Year",
      "Events",
      "Track New Year’s Eve plans, live music, markets, shows, or reservations you confirm yourself. No unverified events are bundled.",
      "var(--berry)",
      '<button type="button" class="btn btn-primary" data-open-add-event>+ Add event</button>'
    );

    var caveat = '<div class="callout warn" style="margin-bottom:16px"><div><strong>New Year’s Eve note:</strong> Following the December 2025 Arpora club fire, North Goa restricted fireworks at hotels, shacks, and clubs — verify current local rules before booking any NYE event.</div></div>';

    if (!all.length) {
      return header + '<div class="wrap view-body">' + caveat +
        '<div class="empty-state">' +
          '<span class="tile-icon" style="--tile-bg:var(--berry-soft);--tile-color:var(--berry);width:56px;height:56px">' + ICONS.events + '</span>' +
          '<h3>No events added yet</h3>' +
          '<p>Because event lineups, New Year’s Eve venues, timings, and rules change constantly, this section starts empty with zero invented listings. Add your own events — each one gets a Google Maps link, shows up on its matching day in your itinerary, and counts in your Budget if you add a cost.</p>' +
          '<button type="button" class="btn btn-primary" data-open-add-event>+ Add your first event</button>' +
        '</div>' +
      '</div>';
    }

    var bar = '<div class="filter-bar">' +
      '<input type="search" id="event-q" placeholder="Search events, venue, area…" value="' + esc(flt.q) + '" aria-label="Search events">' +
      (hiddenCount ? '<button type="button" class="chip" data-toggle-event-hidden aria-pressed="' + flt.showHidden + '">Hidden (' + hiddenCount + ')</button>' : '') +
    '</div>';

    var grid = shown.length
      ? '<div class="cards-grid">' + shown.map(function (ev, i) {
          return '<article class="item-card is-custom' + (ev.hidden ? " is-hidden" : "") + '" id="event-card-' + esc(ev.id) + '">' +
            '<div class="item-card-top"><h3>' + esc(ev.title) + '</h3><span class="loc">' + esc(ev.date ? fmtDateShort(ev.date) : "Date tbd") + '</span></div>' +
            '<div class="item-card-tags">' +
              '<span class="pill berry">' + esc(ev.category || "Event") + '</span>' +
              (ev.startTime ? '<span class="pill">' + esc(ev.startTime + (ev.endTime ? "–" + ev.endTime : "")) + '</span>' : '') +
              (ev.hidden ? '<span class="pill bad">Hidden</span>' : '') +
            '</div>' +
            (ev.venue || ev.area ? '<p><strong>Where:</strong> ' + esc([ev.venue, ev.area].filter(Boolean).join(", ")) + '</p>' : '') +
            (ev.note ? '<p>' + esc(ev.note) + '</p>' : '') +
            '<div class="item-card-foot">' +
              '<span>' + (Number(ev.costPerPerson) > 0 ? inr(ev.costPerPerson) + "/person" : "No cost set") + '</span>' +
              '<div class="item-actions">' +
                '<button type="button" class="btn-icon" data-move-event="' + esc(ev.id) + '" data-swap-id="' + esc(i > 0 ? shown[i - 1].id : "") + '" aria-label="Move up"' + (i === 0 ? " disabled" : "") + '>↑</button>' +
                '<button type="button" class="btn-icon" data-move-event="' + esc(ev.id) + '" data-swap-id="' + esc(i < shown.length - 1 ? shown[i + 1].id : "") + '" aria-label="Move down"' + (i === shown.length - 1 ? " disabled" : "") + '>↓</button>' +
                '<button type="button" class="btn-icon" data-edit-event="' + esc(ev.id) + '" aria-label="Edit">✎</button>' +
                '<button type="button" class="btn-icon" data-hide-event="' + esc(ev.id) + '" aria-label="' + (ev.hidden ? "Show" : "Hide") + '">' + (ev.hidden ? "👁" : "✕") + '</button>' +
                '<a class="gmaps-btn alt" href="' + gmapsSearch(ev.q || [ev.venue, ev.area, ev.title].filter(Boolean).join(", ")) + '" target="_blank" rel="noopener">Maps ↗</a>' +
              '</div>' +
            '</div>' +
          '</article>';
        }).join("") + '</div>'
      : '<div class="empty-state"><p>No events match your search.</p></div>';

    return header + '<div class="wrap view-body">' + caveat + bar + grid + '</div>';
  }

  /* ── VIEW 7: STAYS ── */
  function renderStaysView(sched, costs) {
    var flt = ui.stayFilter;
    var nights = [];
    sched.days.forEach(function (d, idx) {
      if (d.nightType && d.stayKey) nights.push({ day: d, idx: idx, sc: costs.dayStayCosts[idx] });
    });
    var customStays = getAllCustomStays(true);
    var hiddenCount = customStays.filter(function (s) { return s.hidden; }).length;
    var shownCustom = customStays.filter(function (s) { return !s.hidden || flt.showHidden; });

    var header = viewHeader(
      "Accommodation",
      "Stays",
      "Choose typical stay tiers and areas for every night of your trip (peak window <strong>" + esc(PEAK_LABEL) + "</strong> applies automatically). Add your own hotel or homestay shortlist below.",
      "var(--amber)",
      '<button type="button" class="btn btn-primary" data-open-add-stay>+ Add stay option</button>'
    );

    var nightsHtml = '<h2 style="font-size:20px;margin-bottom:10px">Trip nights (' + nights.length + ')</h2>' +
      '<div class="cards-grid" style="margin-bottom:24px">' + nights.map(function (n) {
        var sc = n.sc;
        var priceTxt = !sc ? "—" : sc.unknown ? sc.note : (inr(sc.lo) + "–" + inr(sc.hi) + (sc.isPeak ? " (peak)" : ""));
        return '<article class="item-card" id="stay-night-' + n.idx + '">' +
          '<div class="item-card-top"><h3>Night ' + (n.idx + 1) + ' · ' + esc(D.stays[n.day.nightType].label) + '</h3><span class="loc">' + esc(fmtDateShort(n.day.isoDate)) + '</span></div>' +
          '<div class="item-card-tags">' +
            (sc && sc.isPeak ? '<span class="pill bad">Peak rate (' + esc(PEAK_LABEL) + ')</span>' : '<span class="pill ok">Regular rate</span>') +
            '<span class="pill">' + esc(priceTxt) + '</span>' +
          '</div>' +
          renderInlineStayPicker(n.day.stayKey, n.day.nightType) +
        '</article>';
      }).join("") + '</div>';

    var customHtml = '<div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;margin-bottom:10px">' +
      '<h2 style="font-size:20px">Your stay shortlist</h2>' +
      (hiddenCount ? '<button type="button" class="chip" data-toggle-stay-hidden aria-pressed="' + flt.showHidden + '">Hidden (' + hiddenCount + ')</button>' : '') +
    '</div>';

    if (!customStays.length) {
      customHtml += '<div class="empty-state" style="padding:26px"><h3>No custom stays saved</h3><p>Save hotels, villas, or homestays you are comparing — include Maps links, rates, and check-in notes.</p><button type="button" class="btn btn-primary" data-open-add-stay>+ Add a stay</button></div>';
    } else {
      customHtml += '<div class="cards-grid">' + shownCustom.map(function (st, i) {
        return '<article class="item-card is-custom' + (st.hidden ? " is-hidden" : "") + '" id="stay-custom-' + esc(st.id) + '">' +
          '<div class="item-card-top"><h3>' + esc(st.name) + '</h3><span class="loc">' + esc(st.area || "") + '</span></div>' +
          '<div class="item-card-tags">' +
            (st.nightlyRate > 0 ? '<span class="pill accent">' + inr(st.nightlyRate) + '/night</span>' : '') +
            (isEV() && st.has15A ? '<span class="pill ok">15A socket noted</span>' : '') +
            (st.hidden ? '<span class="pill bad">Hidden</span>' : '') +
          '</div>' +
          (st.note ? '<p>' + esc(st.note) + '</p>' : '') +
          '<div class="item-card-foot">' +
            '<span>' + esc(st.type || "Saved option") + '</span>' +
            '<div class="item-actions">' +
              '<button type="button" class="btn-icon" data-move-stay="' + esc(st.id) + '" data-swap-id="' + esc(i > 0 ? shownCustom[i - 1].id : "") + '" aria-label="Move up"' + (i === 0 ? " disabled" : "") + '>↑</button>' +
              '<button type="button" class="btn-icon" data-move-stay="' + esc(st.id) + '" data-swap-id="' + esc(i < shownCustom.length - 1 ? shownCustom[i + 1].id : "") + '" aria-label="Move down"' + (i === shownCustom.length - 1 ? " disabled" : "") + '>↓</button>' +
              '<button type="button" class="btn-icon" data-edit-stay="' + esc(st.id) + '" aria-label="Edit">✎</button>' +
              '<button type="button" class="btn-icon" data-hide-stay="' + esc(st.id) + '" aria-label="' + (st.hidden ? "Show" : "Hide") + '">' + (st.hidden ? "👁" : "✕") + '</button>' +
              '<a class="gmaps-btn alt" href="' + gmapsSearch(st.q || (st.name + ", " + (st.area || "Goa"))) + '" target="_blank" rel="noopener">Maps ↗</a>' +
            '</div>' +
          '</div>' +
        '</article>';
      }).join("") + '</div>';
    }

    return header + '<div class="wrap view-body">' + nightsHtml + customHtml + '</div>';
  }

  /* ── VIEW 8: COSTS & BUDGET ── */
  function renderCostsView(sched, costs) {
    var header = viewHeader(
      "Budget Estimator",
      "Estimated Costs",
      "Calculated live from your plan. All published figures are <strong>typical ranges and estimates</strong>, not quotes. Peak window (" + esc(PEAK_LABEL) + ") applies per night unless overridden.",
      "var(--ok)",
      '<button type="button" class="btn btn-primary" data-open-add-cost>+ Add custom item</button>'
    );

    var u = fuelUnit();
    var fuelBox = !isEV()
      ? '<div class="panel" style="margin-bottom:16px">' +
          '<h3>' + esc(VEHICLE_LABELS[state.vehicleType]) + ' fuel calculator</h3>' +
          '<p style="font-size:13.5px;color:var(--muted);margin-bottom:12px">Enter your own car’s highway mileage and current fuel price to calculate fuel cost (no prices are guessed).</p>' +
          '<div class="setup-grid">' +
            '<div class="field"><label for="c-mileage">Mileage (km/' + u + ')</label><input type="number" id="c-mileage" data-bind="fuelMileage" step="0.5" min="1" max="60" placeholder="e.g. 16" value="' + esc(state.fuelMileage) + '"></div>' +
            '<div class="field"><label for="c-fprice">Fuel price (₹/' + u + ')</label><input type="number" id="c-fprice" data-bind="fuelPrice" step="0.5" min="1" max="300" placeholder="e.g. 102" value="' + esc(state.fuelPrice) + '"></div>' +
          '</div>' +
        '</div>'
      : '';

    var maxHi = Math.max(1, costs.lines.reduce(function (m, l) { return Math.max(m, l.hi); }, 0));
    var barsHtml = '<div class="range-bars">' + costs.lines.map(function (l) {
      return '<div class="rbar-row"><div class="rbar-top"><b>' + esc(l.label) + '</b><span>' + (l.missingInput ? "Needs input" : (inr(l.lo) + (l.hi !== l.lo ? " – " + inr(l.hi) : ""))) + '</span></div>' +
        '<div class="rbar-track"><div class="rbar-hi" style="width:' + (l.hi ? Math.max(2, (l.hi / maxHi) * 100).toFixed(1) : 0) + '%"></div>' +
        '<div class="rbar-lo" style="width:' + (l.lo ? Math.max(1, (l.lo / maxHi) * 100).toFixed(1) : 0) + '%"></div></div></div>';
    }).join("") + '</div>';

    var tableHtml = '<div class="table-wrap"><table class="dt stack"><thead><tr><th>Item</th><th>Basis / note</th><th class="num">Low</th><th class="num">High</th></tr></thead><tbody>' +
      costs.lines.map(function (l) {
        return '<tr><th>' + esc(l.label) + '</th><td data-l="Basis">' + esc(l.basis) + '</td><td class="num" data-l="Low">' + (l.missingInput ? "—" : inr(l.lo)) + '</td><td class="num" data-l="High">' + (l.missingInput ? "—" : inr(l.hi)) + '</td></tr>';
      }).join("") +
      '<tr style="background:var(--surface-2);font-weight:700"><th>Total estimate</th><td data-l="Per person">' + inr(costs.totLo / state.people) + '–' + inr(costs.totHi / state.people) + ' / person</td><td class="num" data-l="Low">' + inr(costs.totLo) + '</td><td class="num" data-l="High">' + inr(costs.totHi) + '</td></tr>' +
    '</tbody></table></div>';

    var routeIds = [state.goRoute];
    if (state.direction === "round") routeIds.push(state.backRoute);
    var actsHtml = '<div class="panel" style="margin-top:16px"><h3>Adjust group, meals &amp; activities</h3>' +
      '<div class="setup-grid" style="margin-bottom:12px">' +
        '<div class="field"><label for="c-people">Travellers</label><input type="number" id="c-people" data-bind="people" min="1" max="20" value="' + esc(state.people) + '"></div>' +
        '<div class="field"><label for="c-rooms">Rooms</label><input type="number" id="c-rooms" data-bind="rooms" min="1" max="10" value="' + esc(state.rooms) + '"></div>' +
        '<div class="field"><label for="c-season">Season</label><select id="c-season" data-bind="seasonMode">' +
          '<option value="auto"' + (state.seasonMode === "auto" ? " selected" : "") + '>Auto (' + esc(PEAK_LABEL) + ')</option>' +
          '<option value="regular"' + (state.seasonMode === "regular" ? " selected" : "") + '>Regular</option>' +
          '<option value="peak"' + (state.seasonMode === "peak" ? " selected" : "") + '>Peak</option>' +
        '</select></div>' +
        '<div class="field"><label for="c-food">Goa meals style' + (sched.goaDaysCount === 0 ? ' <span class="field-hint">(no full Goa days)</span>' : '') + '</label><select id="c-food" data-bind="foodTier"' + (sched.goaDaysCount === 0 ? ' disabled' : '') + '>' +
          Object.keys(D.costs.goaFoodPerMeal).map(function (k) {
            var f = D.costs.goaFoodPerMeal[k];
            return '<option value="' + k + '"' + (state.foodTier === k ? " selected" : "") + '>' + esc(f.label) + '</option>';
          }).join("") +
        '</select></div>' +
      '</div>' +
      (sched.goaDaysCount === 0 ? '<p style="font-size:12.5px;color:var(--muted);margin:0 0 8px">Add a full Goa day in Trip Setup to enable Goa meals and Goa-only activities.</p>' : '') +
      '<div class="act-grid">' + D.costs.activities.filter(function (a) { return !a.onlyRoute || routeIds.indexOf(a.onlyRoute) >= 0; }).map(function (a) {
        var dis = !a.onlyRoute && sched.goaDaysCount === 0;
        return '<div class="act-item"' + (dis ? ' style="opacity:0.55"' : '') + '><label><input type="checkbox" data-act="' + a.id + '"' + (state.acts[a.id] ? " checked" : "") + (dis ? " disabled" : "") + '>' + esc(a.label) + '</label><span>' + (a.lo === a.hi ? "≈" + inr(a.lo) : inr(a.lo) + "–" + inr(a.hi)) + '</span></div>';
      }).join("") + '</div>' +
      ((state.customCosts || []).length
        ? '<div style="margin-top:14px"><h4>Custom cost items</h4><div class="check-list">' +
            state.customCosts.map(function (cc) {
              return '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:6px 0;border-bottom:1px dashed var(--line)">' +
                '<div><b>' + esc(cc.label) + '</b> <span style="font-size:12px;color:var(--muted)">' + inr(cc.lo) + (cc.hi !== cc.lo ? "–" + inr(cc.hi) : "") + (cc.note ? " · " + esc(cc.note) : "") + '</span></div>' +
                '<button type="button" class="btn-icon" data-rm-cost="' + esc(cc.id) + '" aria-label="Remove cost">×</button></div>';
            }).join("") +
          '</div></div>'
        : '') +
    '</div>';

    var C = D.costs;
    var refRows = [
      ["Tolls (NH48 estimate, one way)", inr(C.tollsOneWay.lo) + "–" + inr(C.tollsOneWay.hi), C.tollsOneWay.note],
      ["Road food", inr(C.roadFoodPerMeal.lo) + "–" + inr(C.roadFoodPerMeal.hi) + " / meal", "Per person, estimate"],
      ["Goa food (per meal)", Object.keys(C.goaFoodPerMeal).map(function (k) { var f = C.goaFoodPerMeal[k]; return f.label + " " + inr(f.lo) + "–" + inr(f.hi); }).join(" · "), "Per person"],
      ["Goa stays (regular)", D.stays.goa.tiers.map(function (t) { return t.label; }).join(" · "), "2–3× during " + PEAK_LABEL]
    ];
    if (isEV()) {
      var evRef = calcEvCost(C.evRefKm);
      refRows.unshift(["EV DC charging", inr(C.evPerKwh.lo) + "–" + inr(C.evPerKwh.hi) + " / kWh", C.evRefKm + " km ≈ " + evRef.kwhLo + "–" + evRef.kwhHi + " kWh (~" + inr(evRef.lo) + "–" + inr(evRef.hi) + " one way)"]);
    }

    var refAcc = '<details class="acc" style="margin-top:16px" data-acc-key="ref-unit-rates"' + (ui.openAccKeys["ref-unit-rates"] ? " open" : "") + '>' +
      '<summary><span>Reference unit rates &amp; tariff notes</span><small>Snapshot</small></summary>' +
      '<div class="acc-body"><div class="table-wrap"><table class="dt stack"><thead><tr><th>Category</th><th>Range</th><th>Note</th></tr></thead><tbody>' +
      refRows.map(function (r) { return '<tr><th>' + esc(r[0]) + '</th><td data-l="Range">' + esc(r[1]) + '</td><td data-l="Note">' + esc(r[2]) + '</td></tr>'; }).join("") +
      '</tbody></table></div></div></details>';

    return header + '<div class="wrap view-body">' + fuelBox +
      '<div class="split">' +
        '<div class="panel"><h3>Breakdown chart</h3>' + barsHtml + costs.notes.map(function (n) { return '<div class="callout warn" style="margin-top:8px"><div>' + esc(n) + '</div></div>'; }).join("") + '</div>' +
        '<div>' + tableHtml + '</div>' +
      '</div>' + actsHtml + refAcc +
    '</div>';
  }

  /* ── VIEW 9: TRIP LEDGER (Empty by default, SVG category & daily charts!) ── */
  function renderCategorySvg(byCat, total) {
    var entries = Object.keys(byCat).map(function (k) { return { cat: k, amt: byCat[k] }; }).sort(function (a, b) { return b.amt - a.amt; });
    if (!entries.length) return '<p style="font-size:13px;color:var(--muted)">Add an entry to see the category chart.</p>';
    var maxV = Math.max(1, entries[0].amt);
    var barH = 26, gap = 10, padL = 94, padR = 76, w = 420;
    var h = entries.length * (barH + gap) + 12;
    var palette = ["var(--accent)", "var(--blue)", "var(--warm)", "var(--indigo)", "var(--berry)", "var(--ok)", "var(--amber)", "var(--muted)"];
    var rows = entries.map(function (e, i) {
      var y = i * (barH + gap) + 6;
      var bw = Math.max(3, Math.round((e.amt / maxV) * (w - padL - padR)));
      var pct = total > 0 ? Math.round((e.amt / total) * 100) : 0;
      return '<text x="' + (padL - 8) + '" y="' + (y + 17) + '" text-anchor="end" class="chart-lbl">' + esc(e.cat) + '</text>' +
        '<rect x="' + padL + '" y="' + y + '" width="' + (w - padL - padR) + '" height="' + barH + '" rx="6" fill="var(--surface-2)"/>' +
        '<rect x="' + padL + '" y="' + y + '" width="' + bw + '" height="' + barH + '" rx="6" fill="' + palette[i % palette.length] + '"/>' +
        '<text x="' + (padL + bw + 6) + '" y="' + (y + 17) + '" class="chart-muted">' + esc(inr(e.amt) + " (" + pct + "%)") + '</text>';
    }).join("");
    return '<svg class="chart-svg" viewBox="0 0 ' + w + ' ' + h + '" role="img" aria-label="Spending by category chart">' + rows + '</svg>';
  }

  function renderDailySvg(byDay) {
    var keys = Object.keys(byDay).sort();
    if (!keys.length) return '<p style="font-size:13px;color:var(--muted)">Add an entry to see the daily chart.</p>';
    var maxV = Math.max.apply(null, keys.map(function (k) { return byDay[k]; }).concat([1]));
    var w = 420, h = 210, padL = 50, padR = 14, padT = 20, padB = 38;
    var plotW = w - padL - padR, plotH = h - padT - padB;
    var step = plotW / keys.length;
    var barW = Math.min(44, Math.max(12, step * 0.62));
    var grid = [0, 0.5, 1].map(function (f) {
      var y = padT + plotH - f * plotH;
      return '<line x1="' + padL + '" y1="' + y + '" x2="' + (w - padR) + '" y2="' + y + '" class="chart-grid"/>' +
        '<text x="' + (padL - 6) + '" y="' + (y + 4) + '" text-anchor="end" class="chart-muted">' + esc("₹" + Math.round((maxV * f) / 100) * 100) + '</text>';
    }).join("");
    var bars = keys.map(function (k, i) {
      var val = byDay[k];
      var bh = Math.max(3, (val / maxV) * plotH);
      var x = padL + i * step + (step - barW) / 2;
      var y = padT + plotH - bh;
      return '<rect x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + bh.toFixed(1) + '" rx="5" fill="var(--accent)"/>' +
        '<text x="' + (x + barW / 2).toFixed(1) + '" y="' + (y - 4).toFixed(1) + '" text-anchor="middle" class="chart-muted">' + esc(inr(val)) + '</text>' +
        '<text x="' + (x + barW / 2).toFixed(1) + '" y="' + (h - 14) + '" text-anchor="middle" class="chart-lbl">' + esc(fmtDateShort(k)) + '</text>';
    }).join("");
    return '<svg class="chart-svg" viewBox="0 0 ' + w + ' ' + h + '" role="img" aria-label="Daily spending chart">' + grid + bars + '</svg>';
  }

  function renderLedgerView() {
    var entries = state.ledger || [];
    var cats = isEV() ? LEDGER_CATS_EV : LEDGER_CATS_FUEL;
    var filtered = ui.ledgerFilter.cat === "all" ? entries : entries.filter(function (e) { return e.cat === ui.ledgerFilter.cat; });
    var total = entries.reduce(function (s, e) { return s + (Number(e.amount) || 0); }, 0);
    var byCat = {}, byDay = {};
    entries.forEach(function (e) {
      var amt = Number(e.amount) || 0;
      byCat[e.cat] = (byCat[e.cat] || 0) + amt;
      if (e.date) byDay[e.date] = (byDay[e.date] || 0) + amt;
    });
    var topCat = Object.keys(byCat).sort(function (a, b) { return byCat[b] - byCat[a]; })[0] || "—";

    var header = viewHeader(
      "Optional Spending Log",
      "Trip Ledger",
      "Starts completely blank — no sample or personal spending. Track real expenses during your drive, inspect category and daily charts, and export CSV anytime.",
      "var(--ink)",
      '<button type="button" class="btn btn-primary" data-open-add-ledger>+ Add expense</button>' +
      (entries.length ? '<button type="button" class="btn btn-ghost" data-export-ledger-csv>Export CSV</button>' : '')
    );

    if (!entries.length) {
      return header + '<div class="wrap view-body">' +
        '<div class="empty-state">' +
          '<span class="tile-icon" style="--tile-bg:var(--surface-2);--tile-color:var(--ink);width:56px;height:56px">' + ICONS.ledger + '</span>' +
          '<h3>Your ledger is empty</h3>' +
          '<p>Record tolls, ' + (isEV() ? "charging" : "fuel") + ', meals, stays, activities, or event tickets here. Category and daily SVG charts appear automatically as soon as you add an entry. Everything stays private inside your browser.</p>' +
          '<button type="button" class="btn btn-primary" data-open-add-ledger>+ Log your first expense</button>' +
        '</div>' +
      '</div>';
    }

    var kpis = '<div class="kpi-strip">' +
      '<div class="skpi"><div class="k">Total spent</div><div class="v">' + inr(total) + '</div><div class="s">' + plural(entries.length, "entry", "entries") + '</div></div>' +
      '<div class="skpi"><div class="k">Per person</div><div class="v">' + inr(total / Math.max(1, state.people)) + '</div><div class="s">' + plural(state.people, "traveller") + '</div></div>' +
      '<div class="skpi"><div class="k">Top category</div><div class="v">' + esc(topCat) + '</div><div class="s">' + (topCat !== "—" ? inr(byCat[topCat]) : "—") + '</div></div>' +
      '<div class="skpi"><div class="k">Days logged</div><div class="v">' + Object.keys(byDay).length + '</div><div class="s">Avg ' + inr(total / Math.max(1, Object.keys(byDay).length)) + '/day</div></div>' +
    '</div>';

    var charts = '<div class="split-even" style="margin-bottom:18px">' +
      '<div class="chart-box"><h4>Spending by category</h4>' + renderCategorySvg(byCat, total) + '</div>' +
      '<div class="chart-box"><h4>Daily spending</h4>' + renderDailySvg(byDay) + '</div>' +
    '</div>';

    var filterBar = '<div class="filter-bar"><select id="ledger-cat-filter" aria-label="Filter by category">' +
      '<option value="all"' + (ui.ledgerFilter.cat === "all" ? " selected" : "") + '>All categories</option>' +
      cats.map(function (c) { return '<option value="' + esc(c) + '"' + (ui.ledgerFilter.cat === c ? " selected" : "") + '>' + esc(c) + '</option>'; }).join("") +
    '</select></div>';

    var table = '<div class="table-wrap"><table class="dt stack"><thead><tr><th>Date</th><th>Category</th><th>Description</th><th>Paid by</th><th class="num">Amount</th><th>Actions</th></tr></thead><tbody>' +
      filtered.slice().sort(function (a, b) { return String(b.date || "").localeCompare(String(a.date || "")); }).map(function (e) {
        return '<tr><td data-l="Date">' + esc(e.date || "—") + '</td><td data-l="Category"><span class="pill">' + esc(e.cat) + '</span></td>' +
          '<th scope="row">' + esc(e.desc) + (e.note ? '<div style="font-weight:400;font-size:12px;color:var(--muted)">' + esc(e.note) + '</div>' : '') + '</th>' +
          '<td data-l="Paid by">' + esc(e.paidBy || "—") + '</td><td class="num" data-l="Amount">' + inr(e.amount) + '</td>' +
          '<td><div style="display:flex;gap:4px"><button type="button" class="btn-icon" data-edit-ledger="' + esc(e.id) + '" aria-label="Edit">✎</button><button type="button" class="btn-icon" data-del-ledger="' + esc(e.id) + '" aria-label="Delete">×</button></div></td></tr>';
      }).join("") +
    '</tbody></table></div>';

    return header + '<div class="wrap view-body">' + kpis + charts + filterBar + table + '</div>';
  }

  /* ── VIEW 10: SOURCES & CAVEATS ── */
  function renderSourcesView() {
    var dek = isEV()
      ? "Snapshot last checked <strong>" + esc(LAST_CHECKED_FMT) + "</strong>. Always verify live charger status, road conditions, and prices before travelling."
      : "Snapshot last checked <strong>" + esc(LAST_CHECKED_FMT) + "</strong>. Always verify live road conditions, timings, and prices before travelling.";
    var sourcesList = isEV() ? D.sources : D.sources.filter(function (s) {
      return !/statiq|jio-bp|ev auto/i.test(s.label);
    });
    var caveatsList = isEV() ? D.caveats : D.caveats.filter(function (c) {
      return !/^charger uptime|^closed chargers/i.test(c);
    });
    var header = viewHeader("References", "Sources & Caveats", dek, "var(--muted)");
    return header + '<div class="wrap view-body"><div class="split-even">' +
      '<div class="panel"><h3>Published sources</h3><ul class="tips-list">' + sourcesList.map(function (s) {
        return '<li><a href="' + s.url + '" target="_blank" rel="noopener">' + esc(s.label) + '</a></li>';
      }).join("") + '</ul></div>' +
      '<div class="panel"><h3>Important caveats</h3><ul class="tips-list">' + caveatsList.map(function (c) {
        return '<li>' + esc(String(c).replace("{PEAK_WINDOW}", PEAK_LABEL)) + '</li>';
      }).join("") + '</ul></div>' +
    '</div></div>';
  }

  /* ── Main Render ── */
  function render() {
    updateTopBar();
    var sched = buildSchedule();
    var costs = computeCosts(sched);
    var summary = computeTripSummary(sched, costs);

    var html = "";
    if (ui.view === "home") html = renderHubView(sched, costs, summary);
    else if (ui.view === "route") html = renderRouteView(sched);
    else if (ui.view === "plan") html = renderPlanView(sched, costs, summary);
    else if (ui.view === "restaurants") html = renderRestaurantsView(sched);
    else if (ui.view === "places") html = renderPlacesView(sched);
    else if (ui.view === "events") html = renderEventsView();
    else if (ui.view === "stays") html = renderStaysView(sched, costs);
    else if (ui.view === "costs") html = renderCostsView(sched, costs);
    else if (ui.view === "ledger") html = renderLedgerView();
    else if (ui.view === "sources") html = renderSourcesView();
    else html = renderHubView(sched, costs, summary);

    rootEl.innerHTML = html;
    saveLocal(false);
  }

  function rerenderPreserveFocus(sel) {
    var sy = window.scrollY;
    var stripScrolls = {};
    document.querySelectorAll(".cstrip[id]").forEach(function (el) { stripScrolls[el.id] = el.scrollLeft; });
    render();
    document.querySelectorAll(".cstrip[id]").forEach(function (el) {
      if (stripScrolls[el.id] != null) el.scrollLeft = stripScrolls[el.id];
    });
    if (sel) {
      var target = document.querySelector(sel);
      if (target) try { target.focus({ preventScroll: true }); } catch (e) {}
    }
    window.scrollTo({ top: sy, behavior: "instant" });
  }

  /* ── Exports: Plain Text, Claude Prompt, Download HTML, Print, JSON ── */
  function buildPlainText(forClaude) {
    var sched = buildSchedule(), costs = computeCosts(sched);
    var lines = [];
    if (forClaude) {
      lines.push("Help me review, refine, or update my Bengaluru to Goa road trip plan below.");
      lines.push("Keep all Google Maps links accurate, flag any timing/traffic issues, and ask before replacing my stops.");
      lines.push("");
    }
    lines.push("BENGALURU TO GOA ROAD TRIP PLAN");
    lines.push("Car: " + VEHICLE_LABELS[state.vehicleType] + (isEV() ? " (highway range ~" + (state.evRangeKm >= 400 ? "400+" : state.evRangeKm) + " km)" : (state.fuelMileage ? " (" + state.fuelMileage + " km/" + fuelUnit() + ", ₹" + state.fuelPrice + "/" + fuelUnit() + ")" : " (fuel mileage/price not set)")));
    lines.push("Dates: " + state.startDate + " · " + plural(sched.effectiveTotal, "day") + " · " + (state.direction === "round" ? "Round trip" : "One way") + " · " + plural(state.people, "traveller") + " · " + plural(state.rooms, "room"));
    lines.push("Routes: Going " + sched.goR.name + (sched.backR ? " | Returning " + sched.backR.name : ""));
    if (state.workEnabled) lines.push("Working hours: " + fmtClock(state.workStartH) + "–" + fmtClock(state.workEndH) + (state.workNote ? " (" + state.workNote + ")" : ""));
    lines.push("Data snapshot checked: " + LAST_CHECKED_FMT);
    lines.push("Budget estimate: " + (costs.fuelNeedsInput ? "Fuel details needed (excl. fuel: " : "") + inr(costs.totLo) + " – " + inr(costs.totHi) + (costs.fuelNeedsInput ? ")" : ""));
    lines.push("");

    sched.days.forEach(function (d, idx) {
      var stay = costs.dayStayCosts[idx];
      var meta = state.dayMeta[d.dayKey] || {};
      lines.push("DAY " + d.dayNum + " · " + fmtDate(d.date));
      if (d.type === "drive") {
        var tl = computeDriveTimeline(d);
        lines.push((meta.title || d.leg.title) + " (" + d.leg.km + " km, " + fmtDrive(d.leg.driveH) + " drive)");
        if (meta.note) lines.push("  Note: " + meta.note);
        if (isEV()) {
          tl.gapInfo.flagged.forEach(function (fg) { lines.push("  RANGE WARNING (" + fg.km + " km): " + fg.from + " → " + fg.to); });
          if (d.leg.gap) lines.push("  EV gap: " + d.leg.gap);
        }
        if (tl.ghatAfterDark) lines.push("  WARNING: Ghat after dark (~" + fmtClock(tl.ghatEndT) + ")");
        tl.timeline.forEach(function (it) {
          lines.push("  " + it.time + " — " + it.title + " | " + it.sub + (it.workWarn ? " [Overlaps work hours]" : "") + (it.warn ? " [" + it.warn + "]" : ""));
          if (it.backup) lines.push("    Backup: " + it.backup);
          if (it.q) lines.push("    Maps: " + gmapsSearch(it.q));
        });
      } else {
        var gDay = ensureGoaDay(d.goaIdx), gTl = computeGoaTimeline(d);
        lines.push(meta.title || ("Goa Day " + (d.goaIdx + 1) + " — " + (gDay.area === "S" ? "South Goa" : "North Goa")));
        if (meta.note) lines.push("  Note: " + meta.note);
        gTl.rows.forEach(function (r) {
          lines.push("  " + r.time + " — " + r.item.n + " (" + (r.item.loc || "") + ")" + (r.workWarn ? " [Overlaps work hours]" : "") + " — " + gmapsSearch(r.item.q));
        });
      }
      if (stay) lines.push("  Stay: " + stay.label + " · " + stay.area + (stay.unknown ? " (" + stay.note + ")" : " (~" + inr(stay.lo) + "–" + inr(stay.hi) + (stay.isPeak ? ", peak" : "") + ")"));
      lines.push("");
    });

    var evs = getAllEvents(false);
    if (evs.length) {
      lines.push("EVENTS");
      evs.forEach(function (ev) {
        lines.push("  - " + ev.title + (ev.date ? " (" + ev.date + (ev.startTime ? " " + ev.startTime : "") + ")" : "") + (ev.venue ? " @ " + ev.venue : "") + " — " + gmapsSearch(ev.q || ev.venue || ev.title));
      });
      lines.push("");
    }

    var cst = getAllCustomStays(false);
    if (cst.length) {
      lines.push("SAVED STAY OPTIONS");
      cst.forEach(function (st) {
        lines.push("  - " + st.name + (st.area ? " (" + st.area + ")" : "") + (st.nightlyRate ? " · " + inr(st.nightlyRate) + "/night" : "") + " — " + gmapsSearch(st.q || st.name));
      });
      lines.push("");
    }

    lines.push("BUDGET BREAKDOWN");
    costs.lines.forEach(function (l) {
      lines.push("  - " + l.label + ": " + (l.missingInput ? "Needs input" : (inr(l.lo) + " – " + inr(l.hi))) + " (" + l.basis + ")");
    });

    if ((state.ledger || []).length) {
      var lSum = state.ledger.reduce(function (s, e) { return s + (Number(e.amount) || 0); }, 0);
      lines.push("");
      lines.push("TRIP LEDGER (" + plural(state.ledger.length, "entry", "entries") + ", total " + inr(lSum) + ")");
      state.ledger.forEach(function (e) { lines.push("  - " + (e.date || "") + " [" + e.cat + "] " + e.desc + ": " + inr(e.amount)); });
    }
    return lines.join("\n");
  }

  function buildFullPrintableBody() {
    var sched = buildSchedule(), costs = computeCosts(sched);
    var daysHtml = sched.days.map(function (d, idx) {
      var stay = costs.dayStayCosts[idx];
      var stayLine = !stay ? "Finish in Bengaluru" : stay.unknown ? (stay.label + " · " + stay.area + " (" + stay.note + ")") : (stay.label + " · " + stay.area + " (est. " + inr(stay.lo) + "–" + inr(stay.hi) + (stay.isPeak ? ", peak" : "") + ")");
      var meta = state.dayMeta[d.dayKey] || {};

      if (d.type === "drive") {
        var tl = computeDriveTimeline(d);
        return '<section class="card"><div class="kicker">Day ' + d.dayNum + ' · ' + esc(fmtDate(d.date)) + ' · ' + (d.kind === "go" ? "Going" : "Return") + '</div>' +
          '<h2>' + esc(meta.title || d.leg.title) + '</h2><p class="muted">' + d.leg.km + ' km · ' + fmtDrive(d.leg.driveH) + ' driving</p>' +
          (isEV() ? tl.gapInfo.flagged.map(function (fg) { return '<div class="bad"><strong>Range warning (' + fg.km + ' km):</strong> ' + esc(fg.from) + ' → ' + esc(fg.to) + '</div>'; }).join("") : '') +
          (tl.ghatAfterDark ? '<div class="warn"><strong>Ghat after dark:</strong> est. exit ' + esc(fmtClock(tl.ghatEndT)) + '</div>' : '') +
          '<ul>' + tl.timeline.map(function (it) {
            return '<li><strong>' + esc(it.time) + '</strong> — ' + esc(it.title) + '<br><small>' + esc(it.sub) + '</small>' +
              (it.backup ? '<br><small><strong>Backup:</strong> ' + esc(it.backup) + '</small>' : '') +
              (it.q ? ' · <a href="' + gmapsSearch(it.q) + '" target="_blank" rel="noopener">Maps ↗</a>' : '') + '</li>';
          }).join("") + '</ul>' +
          '<p>' + tl.routeLinks.urls.map(function (u, i) { var stxt = u.wpCount > 0 ? plural(u.wpCount, "stop") : "final stretch"; return '<a class="btn" href="' + u.url + '" target="_blank" rel="noopener">Route ' + (tl.routeLinks.urls.length > 1 ? (i + 1) + "/" + tl.routeLinks.urls.length : "") + ' (' + stxt + ') ↗</a>'; }).join(" ") + '</p>' +
          '<p class="stay"><strong>Stay:</strong> ' + esc(stayLine) + '</p></section>';
      } else {
        var gDay = ensureGoaDay(d.goaIdx), gTl = computeGoaTimeline(d);
        return '<section class="card"><div class="kicker">Day ' + d.dayNum + ' · ' + esc(fmtDate(d.date)) + ' · Goa</div>' +
          '<h2>' + esc(meta.title || ("Goa Day " + (d.goaIdx + 1) + " — " + (gDay.area === "S" ? "South" : "North") + " Goa")) + '</h2>' +
          (gTl.rows.length ? '<ul>' + gTl.rows.map(function (r) {
            return '<li><strong>' + esc(r.time) + '</strong> — ' + esc(r.item.n) + ' (' + esc(r.item.loc || "") + ') · <a href="' + gmapsSearch(r.item.q) + '" target="_blank" rel="noopener">Maps ↗</a></li>';
          }).join("") + '</ul>' : '<p class="muted">Free day in Goa.</p>') +
          (gTl.routeLinks ? '<p>' + gTl.routeLinks.urls.map(function (u, i) { return '<a class="btn" href="' + u.url + '" target="_blank" rel="noopener">Goa route ' + (i + 1) + ' ↗</a>'; }).join(" ") + '</p>' : '') +
          '<p class="stay"><strong>Stay:</strong> ' + esc(stayLine) + '</p></section>';
      }
    }).join("");

    var evs = getAllEvents(false);
    var evHtml = evs.length ? '<section class="card"><h2>Events</h2><ul>' + evs.map(function (ev) {
      return '<li><strong>' + esc(ev.title) + '</strong>' + (ev.date ? ' · ' + esc(ev.date) : '') + (ev.venue ? ' · ' + esc(ev.venue) : '') + ' · <a href="' + gmapsSearch(ev.q || ev.venue || ev.title) + '" target="_blank" rel="noopener">Maps ↗</a></li>';
    }).join("") + '</ul></section>' : '';

    var costHtml = '<section class="card"><h2>Estimated budget</h2><table>' + costs.lines.map(function (l) {
      return '<tr><td>' + esc(l.label) + '<br><small>' + esc(l.basis) + '</small></td><td style="text-align:right;white-space:nowrap">' + (l.missingInput ? "Needs input" : (inr(l.lo) + " – " + inr(l.hi))) + '</td></tr>';
    }).join("") + '<tr><td><strong>Total estimate</strong></td><td style="text-align:right"><strong>' + inr(costs.totLo) + ' – ' + inr(costs.totHi) + '</strong></td></tr></table></section>';

    var led = state.ledger || [];
    var ledHtml = led.length ? '<section class="card"><h2>Trip ledger (' + plural(led.length, "entry", "entries") + ')</h2><table>' + led.map(function (e) {
      return '<tr><td>' + esc(e.date || "") + ' · ' + esc(e.cat) + ' — ' + esc(e.desc) + '</td><td style="text-align:right">' + inr(e.amount) + '</td></tr>';
    }).join("") + '</table></section>' : '';

    return '<h1>Bengaluru to Goa Road Trip Plan</h1>' +
      '<p class="muted">' + esc(state.startDate) + ' · ' + plural(sched.effectiveTotal, "day") + ' · ' + esc(VEHICLE_LABELS[state.vehicleType]) + ' · ' + plural(state.people, "traveller") + ' · Checked ' + esc(LAST_CHECKED_FMT) + '</p>' +
      daysHtml + evHtml + costHtml + ledHtml;
  }

  function buildDownloadHtml() {
    return '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<title>Bengaluru to Goa Plan (' + esc(state.startDate) + ')</title>' +
      '<style>body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;max-width:820px;margin:0 auto;padding:18px;background:#f6f5f9;color:#171c24;line-height:1.45}' +
      'h1{margin:0 0 6px;font-size:24px}h2{margin:4px 0;font-size:18px}.muted{color:#586173;font-size:13.5px;margin:0 0 10px}' +
      '.card{background:#fff;border:1px solid #dcdad0;border-radius:12px;padding:14px;margin:12px 0}.kicker{font-size:11px;font-weight:700;color:#0b6e69;text-transform:uppercase}' +
      '.warn{background:#fdf0d8;border-left:3px solid #945200;padding:7px 9px;border-radius:6px;font-size:12.5px;margin:8px 0}' +
      '.bad{background:#fdebec;border-left:3px solid #b4232c;padding:7px 9px;border-radius:6px;font-size:12.5px;margin:8px 0}' +
      'ul{padding-left:18px;margin:8px 0}li{margin-bottom:7px;font-size:13.5px}small{color:#586173}a{color:#0b6e69}' +
      '.btn{display:inline-block;padding:7px 12px;border:1px solid #0b6e69;border-radius:999px;text-decoration:none;font-size:12.5px;font-weight:600;margin:4px 4px 0 0}' +
      '.stay{border-top:1px solid #efedf5;padding-top:7px;margin:8px 0 0;font-size:13px}' +
      'table{width:100%;border-collapse:collapse;font-size:13.5px}td{padding:7px 4px;border-bottom:1px solid #efedf5}' +
      '@media(prefers-color-scheme:dark){body{background:#12111a;color:#ece9f6}.card{background:#1b1a26;border-color:#2f2c3d}.muted,small{color:#a19db6}.warn{background:#362610;color:#ece9f6}.bad{background:#38181b;color:#ece9f6}a{color:#45c4bc}.btn{border-color:#45c4bc}td,.stay{border-color:#2f2c3d}}</style></head><body>' +
      buildFullPrintableBody() +
      '<p class="muted">By ylnhari · Bengaluru to Goa Road Trip Planner</p></body></html>';
  }

  function downloadBlob(content, filename, mime) {
    var blob = new Blob([content], { type: mime });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
    showToast("Downloaded " + filename);
  }

  function runAction(action) {
    if (action === "save") {
      saveLocal(true);
    } else if (action === "export-json") {
      downloadBlob(JSON.stringify(state, null, 2), "goa-trip-plan-" + state.startDate + ".json", "application/json;charset=utf-8");
    } else if (action === "import-json") {
      var fin = document.getElementById("import-json-input");
      if (fin) { fin.value = ""; fin.click(); }
    } else if (action === "download-html") {
      downloadBlob(buildDownloadHtml(), "goa-plan-" + state.startDate + ".html", "text/html;charset=utf-8");
    } else if (action === "print") {
      closeModal();
      var pc = document.getElementById("print-all-container");
      if (pc) pc.innerHTML = buildFullPrintableBody();
      setTimeout(function () { window.print(); }, 80);
    } else if (action === "copy-text") {
      copyText(buildPlainText(false), "Plan copied as plain text");
    } else if (action === "claude") {
      var prompt = buildPlainText(true);
      copyText(prompt, "Claude prompt copied — paste it into your own Claude");
      openModal("Continue in your own Claude",
        '<p style="font-size:13.5px;color:var(--muted)">A prompt containing your full current plan has been copied to your clipboard. Paste it into your own Claude conversation to ask for tweaks, alternatives, or packing checklists.</p>' +
        '<div class="field"><label for="claude-prompt-box">Prompt preview</label><textarea id="claude-prompt-box" rows="12" readonly style="font-family:var(--f-mono);font-size:12px">' + esc(prompt) + '</textarea></div>',
        '<button type="button" class="btn btn-primary" data-copy-claude-box>Copy prompt again</button>' +
        '<button type="button" class="btn btn-ghost" data-close-modal>Close</button>'
      );
    } else if (action === "share") {
      var base = window.location.href.split("#")[0];
      var url = base + "#plan=" + encodeState(state);
      copyText(url, window.location.protocol === "file:" ? "Share link copied (local file:// link)" : "Share link copied");
    } else if (action === "reset") {
      openModal("Reset plan to default?",
        '<p style="font-size:14px">This will clear your custom stops, events, stays, edits, and ledger entries stored in this browser and restore the default Direct NH48 starter plan.</p>' +
        '<p style="font-size:13px;color:var(--muted)">Tip: Export a JSON backup first if you want to keep your changes.</p>',
        '<button type="button" class="btn btn-ghost" data-action="export-json">Export JSON first</button>' +
        '<button type="button" class="btn btn-danger" data-confirm-reset>Yes, reset everything</button>' +
        '<button type="button" class="btn btn-ghost" data-close-modal>Cancel</button>'
      );
    }
  }

  /* ── Accessible Modal System ── */
  var modalRoot = document.getElementById("modal-root");
  var modalSubmitHandler = null;

  function openModal(title, bodyHtml, footHtml, onSubmit) {
    hideToast();
    modalSubmitHandler = onSubmit || null;
    modalRoot.innerHTML = '<div class="modal-backdrop" data-modal-backdrop>' +
      '<div class="modal-sheet" role="dialog" aria-modal="true" aria-label="' + esc(title) + '">' +
        '<div class="modal-head"><h2>' + esc(title) + '</h2><button type="button" class="btn-icon" data-close-modal aria-label="Close">×</button></div>' +
        '<form id="modal-form" style="display:contents">' +
          '<div class="modal-body">' + bodyHtml + '</div>' +
          '<div class="modal-foot">' + (footHtml || '<button type="button" class="btn btn-ghost" data-close-modal>Close</button>') + '</div>' +
        '</form>' +
      '</div></div>';
    modalRoot.hidden = false;
    var first = modalRoot.querySelector("input, select, textarea, button");
    if (first && first.tagName !== "BUTTON") setTimeout(function () { try { first.focus(); } catch (e) {} }, 20);
  }

  function closeModal() {
    modalRoot.hidden = true;
    modalRoot.innerHTML = "";
    modalSubmitHandler = null;
  }

  function openExportModal() {
    openModal("Save, Export & Share",
      renderExportActionGrid() +
      '<div class="callout info" style="margin-top:4px"><div><strong>Privacy note:</strong> Your trip plan, custom events, stays, and optional ledger live only in this browser until you export or share them.</div></div>',
      '<button type="button" class="btn btn-ghost" data-close-modal>Close</button>'
    );
  }

  function findDuplicateMatches(kind, name, excludeId) {
    var q = String(name || "").trim().toLowerCase();
    if (q.length < 3) return [];
    var pool = kind === "food" ? getAllRestaurants(true) : getAllPlaces(true);
    return pool.filter(function (x) {
      if (excludeId && x.id === excludeId) return false;
      var xn = String(x.n || "").trim().toLowerCase();
      return xn === q || xn.indexOf(q) >= 0 || q.indexOf(xn) >= 0;
    }).slice(0, 3);
  }

  function wireModalDupCheck(kind, excludeId) {
    var inp = modalRoot.querySelector('input[name="n"]');
    var warn = modalRoot.querySelector('#modal-dup-warn');
    if (!inp || !warn) return;
    function update() {
      var hits = findDuplicateMatches(kind, inp.value, excludeId);
      if (!hits.length) { warn.hidden = true; warn.innerHTML = ""; return; }
      var h = hits[0];
      warn.hidden = false;
      warn.innerHTML = '<div><strong>Possible duplicate:</strong> “' + esc(h.n) + '”' + (h.loc ? ' (' + esc(h.loc) + ')' : '') + ' is already listed. ' +
        '<button type="button" class="btn btn-ghost btn-sm" style="margin-left:6px" data-edit-' + kind + '="' + esc(h.id) + '">Edit existing</button></div>';
    }
    inp.addEventListener("input", update);
    update();
  }

  /* ── Add / Edit Modals for every section ── */
  function openPlaceModal(editId) {
    var existing = editId ? getAllPlaces(true).filter(function (p) { return p.id === editId; })[0] : null;
    var p = existing || { n: "", a: "N", loc: "", t: "custom", easy: false, pa: 0, durMin: 90, hrs: "", note: "", q: "" };
    openModal(existing ? "Edit place" : "Add place / sight",
      '<div class="callout warn" id="modal-dup-warn" hidden style="margin:0"></div>' +
      '<div class="form-grid-2">' +
        '<div class="field"><label>Name *</label><input type="text" name="n" required value="' + esc(p.n) + '"></div>' +
        '<div class="field"><label>Area</label><select name="a"><option value="N"' + (p.a === "N" ? " selected" : "") + '>North Goa</option><option value="S"' + (p.a === "S" ? " selected" : "") + '>South Goa</option><option value="R"' + (p.a === "R" ? " selected" : "") + '>En Route</option></select></div>' +
        '<div class="field"><label>Location / town</label><input type="text" name="loc" value="' + esc(p.loc || "") + '"></div>' +
        '<div class="field"><label>Category</label><select name="t">' +
          Object.keys(TYPE_LABELS).filter(function (k) { return k !== "food"; }).map(function (k) { return '<option value="' + k + '"' + (p.t === k ? " selected" : "") + '>' + esc(TYPE_LABELS[k]) + '</option>'; }).join("") +
        '</select></div>' +
        '<div class="field"><label>Approx entry (₹)</label><input type="number" name="pa" min="0" value="' + esc(p.pa || 0) + '"></div>' +
        '<div class="field"><label>Duration (min)</label><input type="number" name="durMin" min="15" step="15" value="' + esc(p.durMin || 90) + '"></div>' +
      '</div>' +
      '<div class="field"><label>Best hours / timings</label><input type="text" name="hrs" value="' + esc(p.hrs || "") + '"></div>' +
      '<div class="field"><label>Google Maps search query or coordinates</label><input type="text" name="q" placeholder="Defaults to name + location" value="' + esc(p.q || "") + '"></div>' +
      '<div class="field"><label>Note</label><textarea name="note">' + esc(p.note || "") + '</textarea></div>' +
      '<label class="check-row"><input type="checkbox" name="easy"' + (p.easy ? " checked" : "") + '> Easy walking access</label>',
      (existing && existing.isCustom ? '<button type="button" class="btn btn-danger" style="margin-right:auto" data-del-custom-place="' + esc(existing.id) + '">Delete</button>' : '') +
      '<button type="button" class="btn btn-ghost" data-close-modal>Cancel</button><button type="submit" class="btn btn-primary">Save</button>',
      function (fd) {
        var obj = {
          n: String(fd.get("n") || "").trim(), a: fd.get("a") || "N",
          loc: String(fd.get("loc") || "").trim(), t: fd.get("t") || "custom",
          pa: Number(fd.get("pa")) || 0, durMin: Number(fd.get("durMin")) || 90,
          hrs: String(fd.get("hrs") || "").trim(),
          q: String(fd.get("q") || "").trim() || (String(fd.get("n") || "").trim() + ", " + (String(fd.get("loc") || "").trim() || "Goa")),
          note: String(fd.get("note") || "").trim(), easy: fd.get("easy") === "on"
        };
        if (!obj.n) return;
        if (existing && !existing.isCustom) {
          state.placeOverrides[existing.id] = Object.assign({}, state.placeOverrides[existing.id] || {}, obj);
        } else if (existing && existing.isCustom) {
          var idx = state.customPlaces.findIndex(function (x) { return x.id === existing.id; });
          if (idx >= 0) state.customPlaces[idx] = Object.assign({ id: existing.id }, obj);
        } else {
          var newPid = uid("cp");
          state.customPlaces.unshift(Object.assign({ id: newPid }, obj));
          if (state.placeOrder && state.placeOrder.length) state.placeOrder.unshift(newPid);
        }
        closeModal(); render(); showToast(existing ? "Place updated" : "Place added");
      }
    );
    wireModalDupCheck("place", existing ? existing.id : null);
  }

  function openFoodModal(editId) {
    var existing = editId ? getAllRestaurants(true).filter(function (f) { return f.id === editId; })[0] : null;
    var f = existing || { n: "", a: "N", loc: "", pa: 0, durMin: 75, hrs: "", ord: "", note: "", q: "" };
    openModal(existing ? "Edit restaurant" : "Add restaurant / café",
      '<div class="callout warn" id="modal-dup-warn" hidden style="margin:0"></div>' +
      '<div class="form-grid-2">' +
        '<div class="field"><label>Name *</label><input type="text" name="n" required value="' + esc(f.n) + '"></div>' +
        '<div class="field"><label>Area</label><select name="a"><option value="N"' + (f.a === "N" ? " selected" : "") + '>North Goa</option><option value="S"' + (f.a === "S" ? " selected" : "") + '>South Goa</option></select></div>' +
        '<div class="field"><label>Neighbourhood</label><input type="text" name="loc" value="' + esc(f.loc || "") + '"></div>' +
        '<div class="field"><label>Approx cost / person (₹)</label><input type="number" name="pa" min="0" value="' + esc(f.pa || 0) + '"></div>' +
      '</div>' +
      '<div class="field"><label>Hours</label><input type="text" name="hrs" value="' + esc(f.hrs || "") + '"></div>' +
      '<div class="field"><label>What to order</label><input type="text" name="ord" value="' + esc(f.ord || "") + '"></div>' +
      '<div class="field"><label>Google Maps search query</label><input type="text" name="q" placeholder="Defaults to name + neighbourhood" value="' + esc(f.q || "") + '"></div>' +
      '<div class="field"><label>Note</label><textarea name="note">' + esc(f.note || "") + '</textarea></div>',
      (existing && existing.isCustom ? '<button type="button" class="btn btn-danger" style="margin-right:auto" data-del-custom-food="' + esc(existing.id) + '">Delete</button>' : '') +
      '<button type="button" class="btn btn-ghost" data-close-modal>Cancel</button><button type="submit" class="btn btn-primary">Save</button>',
      function (fd) {
        var obj = {
          n: String(fd.get("n") || "").trim(), a: fd.get("a") || "N",
          loc: String(fd.get("loc") || "").trim(), pa: Number(fd.get("pa")) || 0,
          durMin: 75, hrs: String(fd.get("hrs") || "").trim(), ord: String(fd.get("ord") || "").trim(),
          q: String(fd.get("q") || "").trim() || (String(fd.get("n") || "").trim() + ", " + (String(fd.get("loc") || "").trim() || "Goa")),
          note: String(fd.get("note") || "").trim()
        };
        if (!obj.n) return;
        if (existing && !existing.isCustom) state.foodOverrides[existing.id] = Object.assign({}, state.foodOverrides[existing.id] || {}, obj);
        else if (existing && existing.isCustom) {
          var idx = state.customFood.findIndex(function (x) { return x.id === existing.id; });
          if (idx >= 0) state.customFood[idx] = Object.assign({ id: existing.id }, obj);
        } else {
          var newFid = uid("cf");
          state.customFood.unshift(Object.assign({ id: newFid }, obj));
          if (state.foodOrder && state.foodOrder.length) state.foodOrder.unshift(newFid);
        }
        closeModal(); render(); showToast(existing ? "Restaurant updated" : "Restaurant added");
      }
    );
    wireModalDupCheck("food", existing ? existing.id : null);
  }

  function openEventModal(editId) {
    var existing = editId ? getAllEvents(true).filter(function (e) { return e.id === editId; })[0] : null;
    var ev = existing || { title: "", date: state.startDate, startTime: "20:00", endTime: "23:30", category: "New Year / NYE", venue: "", area: "North Goa", costPerPerson: "", q: "", note: "" };
    openModal(existing ? "Edit event" : "Add event",
      '<div class="form-grid-2">' +
        '<div class="field"><label>Event title *</label><input type="text" name="title" required value="' + esc(ev.title) + '"></div>' +
        '<div class="field"><label>Category</label><select name="category">' +
          EVENT_CATS.map(function (c) { return '<option value="' + esc(c) + '"' + (ev.category === c ? " selected" : "") + '>' + esc(c) + '</option>'; }).join("") +
        '</select></div>' +
        '<div class="field"><label>Date</label><input type="date" name="date" value="' + esc(ev.date || "") + '"></div>' +
        '<div class="field"><label>Cost per person (₹, optional)</label><input type="number" name="costPerPerson" min="0" value="' + esc(ev.costPerPerson || "") + '"></div>' +
        '<div class="field"><label>Start time</label><input type="time" name="startTime" value="' + esc(ev.startTime || "") + '"></div>' +
        '<div class="field"><label>End time</label><input type="time" name="endTime" value="' + esc(ev.endTime || "") + '"></div>' +
        '<div class="field"><label>Venue</label><input type="text" name="venue" value="' + esc(ev.venue || "") + '"></div>' +
        '<div class="field"><label>Area</label><input type="text" name="area" value="' + esc(ev.area || "") + '"></div>' +
      '</div>' +
      '<div class="field"><label>Google Maps search query</label><input type="text" name="q" placeholder="Defaults to venue + area" value="' + esc(ev.q || "") + '"></div>' +
      '<div class="field"><label>Notes / booking rules</label><textarea name="note">' + esc(ev.note || "") + '</textarea></div>',
      (existing ? '<button type="button" class="btn btn-danger" style="margin-right:auto" data-del-event="' + esc(existing.id) + '">Delete</button>' : '') +
      '<button type="button" class="btn btn-ghost" data-close-modal>Cancel</button><button type="submit" class="btn btn-primary">Save</button>',
      function (fd) {
        var obj = {
          title: String(fd.get("title") || "").trim(), category: String(fd.get("category") || "Other"),
          date: String(fd.get("date") || ""), startTime: String(fd.get("startTime") || ""),
          endTime: String(fd.get("endTime") || ""), venue: String(fd.get("venue") || "").trim(),
          area: String(fd.get("area") || "").trim(), costPerPerson: Number(fd.get("costPerPerson")) || 0,
          q: String(fd.get("q") || "").trim(), note: String(fd.get("note") || "").trim()
        };
        if (!obj.title) return;
        if (existing) {
          var idx = state.events.findIndex(function (x) { return x.id === existing.id; });
          if (idx >= 0) state.events[idx] = Object.assign({ id: existing.id }, obj);
        } else {
          state.events.push(Object.assign({ id: uid("ev") }, obj));
        }
        closeModal(); render(); showToast(existing ? "Event updated" : "Event added");
      }
    );
  }

  function openStayModal(editId) {
    var existing = editId ? getAllCustomStays(true).filter(function (s) { return s.id === editId; })[0] : null;
    var st = existing || { name: "", area: "North Goa", type: "Hotel / Homestay", nightlyRate: "", has15A: false, q: "", note: "" };
    openModal(existing ? "Edit saved stay" : "Add stay option",
      '<div class="form-grid-2">' +
        '<div class="field"><label>Stay name *</label><input type="text" name="name" required value="' + esc(st.name) + '"></div>' +
        '<div class="field"><label>Area / town</label><input type="text" name="area" value="' + esc(st.area || "") + '"></div>' +
        '<div class="field"><label>Type</label><input type="text" name="type" placeholder="Hotel, villa, homestay…" value="' + esc(st.type || "") + '"></div>' +
        '<div class="field"><label>Rate / night (₹, optional)</label><input type="number" name="nightlyRate" min="0" value="' + esc(st.nightlyRate || "") + '"></div>' +
      '</div>' +
      '<div class="field"><label>Google Maps search query</label><input type="text" name="q" value="' + esc(st.q || "") + '"></div>' +
      '<div class="field"><label>Notes</label><textarea name="note">' + esc(st.note || "") + '</textarea></div>' +
      (isEV() ? '<label class="check-row"><input type="checkbox" name="has15A"' + (st.has15A ? " checked" : "") + '> 15A charging socket confirmed / available</label>' : ''),
      (existing ? '<button type="button" class="btn btn-danger" style="margin-right:auto" data-del-stay="' + esc(existing.id) + '">Delete</button>' : '') +
      '<button type="button" class="btn btn-ghost" data-close-modal>Cancel</button><button type="submit" class="btn btn-primary">Save</button>',
      function (fd) {
        var obj = {
          name: String(fd.get("name") || "").trim(), area: String(fd.get("area") || "").trim(),
          type: String(fd.get("type") || "").trim(), nightlyRate: Number(fd.get("nightlyRate")) || 0,
          q: String(fd.get("q") || "").trim(), note: String(fd.get("note") || "").trim(),
          has15A: fd.get("has15A") === "on"
        };
        if (!obj.name) return;
        if (existing) {
          var idx = state.customStays.findIndex(function (x) { return x.id === existing.id; });
          if (idx >= 0) state.customStays[idx] = Object.assign({ id: existing.id }, obj);
        } else {
          state.customStays.push(Object.assign({ id: uid("st") }, obj));
        }
        closeModal(); render(); showToast(existing ? "Stay updated" : "Stay saved");
      }
    );
  }

  function openChargerModal(editId) {
    var existing = editId ? getChargerById(editId) : null;
    var legOptionsArr = [];
    D.routes.forEach(function (r) {
      r.goLegs.forEach(function (lid) {
        if (D.legs[lid]) legOptionsArr.push('<option value="' + esc(lid) + '">' + esc(r.name) + ' · Going · ' + esc(D.legs[lid].title) + '</option>');
        if (r.altGoLegs && r.altGoLegs[lid] && D.legs[r.altGoLegs[lid]]) {
          var alid = r.altGoLegs[lid];
          legOptionsArr.push('<option value="' + esc(alid) + '">' + esc(r.name) + ' · Going (Alt) · ' + esc(D.legs[alid].title) + '</option>');
        }
      });
      r.backLegs.forEach(function (lid) {
        if (D.legs[lid]) legOptionsArr.push('<option value="' + esc(lid) + '">' + esc(r.name) + ' · Return · ' + esc(D.legs[lid].title) + '</option>');
      });
    });
    if (D.legs["in-goa"]) legOptionsArr.push('<option value="in-goa">Inside Goa · ' + esc(D.legs["in-goa"].title) + '</option>');
    var legOptions = legOptionsArr.join("");
    var c = existing || { name: "", network: "", app: "", kw: 60, isAC: false, food: "", washroom: true, status: "working", q: "", note: "" };
    var firstLeg = existing && existing.legs && existing.legs[0] ? existing.legs[0] : { legId: "dir-go-1", km: 100 };

    openModal(existing ? "Edit charger" : "Add custom charger",
      '<div class="form-grid-2">' +
        '<div class="field"><label>Station name *</label><input type="text" name="name" required value="' + esc(c.name) + '"></div>' +
        '<div class="field"><label>Status</label><select name="status">' +
          '<option value="working"' + (c.status === "working" ? " selected" : "") + '>Working</option>' +
          '<option value="doubtful"' + (c.status === "doubtful" ? " selected" : "") + '>Check live</option>' +
          '<option value="closed"' + (c.status === "closed" ? " selected" : "") + '>Closed</option>' +
        '</select></div>' +
        '<div class="field"><label>Power (kW) <span class="field-hint">(leave blank for DC kW n/a)</span></label><input type="number" name="kw" min="1" value="' + esc(c.kw != null ? c.kw : "") + '"></div>' +
        '<div class="field"><label>Network / App</label><input type="text" name="app" value="' + esc(c.app || "") + '"></div>' +
        (!existing ? '<div class="field field-wide"><label>Route leg</label><select name="legId">' + legOptions + '</select></div>' +
                     '<div class="field"><label>Position (km)</label><input type="number" name="km" min="0" value="' + esc(firstLeg.km) + '"></div>' +
                     '<div class="field" style="justify-content:center"><label class="check-row"><input type="checkbox" name="addReturn"> Also add to matching return/reverse leg</label></div>' : '') +
      '</div>' +
      '<label class="check-row"><input type="checkbox" name="isAC"' + (c.isAC ? " checked" : "") + '> AC (Type-2) slow charger</label>' +
      '<div class="field"><label>Food nearby</label><input type="text" name="food" value="' + esc(c.food || "") + '"></div>' +
      '<div class="field"><label>Google Maps query / coordinates</label><input type="text" name="q" value="' + esc(c.q || "") + '"></div>' +
      '<div class="field"><label>Note</label><textarea name="note">' + esc(c.note || "") + '</textarea></div>' +
      '<label class="check-row"><input type="checkbox" name="washroom"' + (c.washroom ? " checked" : "") + '> Washroom available</label>',
      (existing && existing.isCustom ? '<button type="button" class="btn btn-danger" style="margin-right:auto" data-del-charger="' + esc(existing.id) + '">Delete</button>' : '') +
      '<button type="button" class="btn btn-ghost" data-close-modal>Cancel</button><button type="submit" class="btn btn-primary">Save</button>',
      function (fd) {
        var obj = {
          name: String(fd.get("name") || "").trim(), status: String(fd.get("status") || "working"),
          kw: fd.get("kw") ? Number(fd.get("kw")) : null,
          isAC: fd.get("isAC") === "on",
          app: String(fd.get("app") || "").trim(), network: String(fd.get("app") || "").trim(),
          food: String(fd.get("food") || "").trim(), washroom: fd.get("washroom") === "on",
          q: String(fd.get("q") || "").trim() || String(fd.get("name") || "").trim(),
          note: String(fd.get("note") || "").trim()
        };
        if (!obj.name) return;
        if (existing && !existing.isCustom) {
          state.chargerOverrides[existing.id] = Object.assign({}, state.chargerOverrides[existing.id] || {}, obj);
        } else if (existing && existing.isCustom) {
          var idx = state.customChargers.findIndex(function (x) { return x.id === existing.id; });
          if (idx >= 0) state.customChargers[idx] = Object.assign({}, state.customChargers[idx], obj);
        } else {
          var newId = uid("cch");
          var chosenLegId = String(fd.get("legId") || "dir-go-1");
          var chosenKm = Number(fd.get("km")) || 0;
          var legsList = [{ legId: chosenLegId, km: chosenKm, planned: false }];
          if (fd.get("addReturn") === "on") {
            var revMap = {
              "dir-go-1": "dir-bk-1", "dir-bk-1": "dir-go-1",
              "hmp-go-1": "hmp-bk-2", "hmp-bk-2": "hmp-go-1", "hmp-go-2": "hmp-bk-1", "hmp-bk-1": "hmp-go-2",
              "gok-go-1": "gok-bk-2", "gok-bk-2": "gok-go-1", "gok-go-2": "gok-bk-1", "gok-bk-1": "gok-go-2",
              "dan-go-1": "dan-bk-2", "dan-bk-2": "dan-go-1", "dan-go-2": "dan-bk-1", "dan-bk-1": "dan-go-2",
              "smg-go-1": "smg-bk-2", "smg-bk-2": "smg-go-1", "smg-go-2": "smg-bk-1", "smg-bk-1": "smg-go-2",
              "bhd-go-1": "bhd-bk-2", "bhd-bk-2": "bhd-go-1", "bhd-go-2": "bhd-bk-1", "bhd-bk-1": "bhd-go-2",
              "cst-go-1": "cst-bk-2", "cst-bk-2": "cst-go-1", "cst-go-2": "cst-bk-1", "cst-bk-1": "cst-go-2"
            };
            var revId = revMap[chosenLegId];
            if (revId && D.legs[revId]) {
              legsList.push({ legId: revId, km: Math.max(0, Math.round(D.legs[revId].km - chosenKm)), planned: false });
            }
          }
          obj.id = newId;
          obj.checkedDate = toIso(new Date());
          obj.checkedSource = "Added by you";
          obj.legs = legsList;
          state.customChargers.push(obj);
        }
        closeModal(); render(); showToast(existing ? "Charger updated" : "Charger added");
      }
    );
  }

  function openAddFoodStopModal(legId) {
    openModal("Add road food / break stop",
      '<div class="form-grid-2">' +
        '<div class="field"><label>Stop name *</label><input type="text" name="name" required placeholder="e.g. Highway café or dhaba"></div>' +
        '<div class="field"><label>Position on leg (km)</label><input type="number" name="km" min="0" value="150"></div>' +
      '</div>' +
      '<div class="field"><label>Food / facility note</label><input type="text" name="food" placeholder="e.g. Breakfast, clean washrooms"></div>' +
      '<div class="field"><label>Google Maps query</label><input type="text" name="q"></div>' +
      '<label class="check-row"><input type="checkbox" name="washroom" checked> Washroom available</label>',
      '<button type="button" class="btn btn-ghost" data-close-modal>Cancel</button><button type="submit" class="btn btn-primary">Add stop</button>',
      function (fd) {
        var name = String(fd.get("name") || "").trim();
        if (!name) return;
        var id = uid("cfs");
        state.customFoodStops.push({
          id: id, legId: legId, name: name, km: Number(fd.get("km")) || 0,
          food: String(fd.get("food") || "Food / break stop").trim(),
          q: String(fd.get("q") || "").trim() || name,
          washroom: fd.get("washroom") === "on", planned: false
        });
        if (!state.foodStopPicks[legId]) state.foodStopPicks[legId] = {};
        state.foodStopPicks[legId][id] = "meal";
        closeModal(); render(); showToast("Food stop added");
      }
    );
  }

  function openDayEditModal(dayKey, curTitle, legId) {
    var meta = state.dayMeta[dayKey] || {};
    var legOv = legId ? (state.legOverrides[legId] || {}) : null;
    var baseLeg = legId ? D.legs[legId] : null;
    openModal("Edit day details",
      '<div class="field"><label>Custom day title</label><input type="text" name="title" value="' + esc(meta.title || curTitle || "") + '"></div>' +
      '<div class="field"><label>Day note</label><textarea name="note" placeholder="Reminders, reservations, timings…">' + esc(meta.note || "") + '</textarea></div>' +
      (baseLeg
        ? '<div class="form-grid-2">' +
            '<div class="field"><label>Distance override (km)</label><input type="number" name="km" min="1" value="' + esc(legOv.km != null ? legOv.km : baseLeg.km) + '"></div>' +
            '<div class="field"><label>Drive time override (hours)</label><input type="number" name="driveH" step="0.25" min="0.5" value="' + esc(legOv.driveH != null ? legOv.driveH : baseLeg.driveH) + '"></div>' +
          '</div>'
        : ''),
      '<button type="button" class="btn btn-ghost" data-close-modal>Cancel</button><button type="submit" class="btn btn-primary">Save</button>',
      function (fd) {
        state.dayMeta[dayKey] = {
          title: String(fd.get("title") || "").trim(),
          note: String(fd.get("note") || "").trim()
        };
        if (legId) {
          state.legOverrides[legId] = {
            km: Number(fd.get("km")) || baseLeg.km,
            driveH: Number(fd.get("driveH")) || baseLeg.driveH
          };
        }
        closeModal(); render(); showToast("Day updated");
      }
    );
  }

  function openAddDayStopModal(dayKey, isDrive) {
    openModal("Add custom stop to day",
      '<div class="form-grid-2">' +
        '<div class="field"><label>Stop name *</label><input type="text" name="name" required></div>' +
        '<div class="field"><label>Duration (min)</label><input type="number" name="durMin" min="10" step="5" value="45"></div>' +
        (isDrive
          ? '<div class="field"><label>When</label><select name="at"><option value="before">Before departure</option><option value="enroute" selected>En route (by km)</option><option value="after">After arrival</option></select></div>' +
            '<div class="field"><label>Km mark (if en route)</label><input type="number" name="km" min="0" value="120"></div>'
          : '<div class="field"><label>Start time (optional)</label><input type="time" name="time"></div>') +
      '</div>' +
      '<div class="field"><label>Google Maps query</label><input type="text" name="q"></div>' +
      '<div class="field"><label>Note</label><input type="text" name="note"></div>',
      '<button type="button" class="btn btn-ghost" data-close-modal>Cancel</button><button type="submit" class="btn btn-primary">Add stop</button>',
      function (fd) {
        var name = String(fd.get("name") || "").trim();
        if (!name) return;
        if (!state.customDayStops[dayKey]) state.customDayStops[dayKey] = [];
        state.customDayStops[dayKey].push({
          id: uid("cds"), name: name, durMin: Number(fd.get("durMin")) || 45,
          at: isDrive ? String(fd.get("at") || "enroute") : "goa",
          km: Number(fd.get("km")) || 0,
          timeH: fd.get("time") ? parseTimeToH(String(fd.get("time"))) : null,
          q: String(fd.get("q") || "").trim() || name,
          note: String(fd.get("note") || "").trim()
        });
        closeModal(); render(); showToast("Stop added to day");
      }
    );
  }

  function openAddCostModal() {
    openModal("Add custom budget item",
      '<div class="field"><label>Item label *</label><input type="text" name="label" required placeholder="e.g. Parking, scooter rental, ferry"></div>' +
      '<div class="form-grid-2">' +
        '<div class="field"><label>Low estimate (₹)</label><input type="number" name="lo" min="0" required value="500"></div>' +
        '<div class="field"><label>High estimate (₹)</label><input type="number" name="hi" min="0" placeholder="Same as low if fixed"></div>' +
      '</div>' +
      '<div class="field"><label>Note</label><input type="text" name="note"></div>',
      '<button type="button" class="btn btn-ghost" data-close-modal>Cancel</button><button type="submit" class="btn btn-primary">Add</button>',
      function (fd) {
        var label = String(fd.get("label") || "").trim();
        var lo = Number(fd.get("lo")) || 0;
        var hi = fd.get("hi") !== "" ? (Number(fd.get("hi")) || lo) : lo;
        if (!label) return;
        state.customCosts.push({ id: uid("cc"), label: label, lo: lo, hi: Math.max(lo, hi), note: String(fd.get("note") || "").trim() });
        closeModal(); render(); showToast("Budget item added");
      }
    );
  }

  function openLedgerModal(editId) {
    var existing = editId ? (state.ledger || []).filter(function (e) { return e.id === editId; })[0] : null;
    var cats = isEV() ? LEDGER_CATS_EV : LEDGER_CATS_FUEL;
    var e = existing || { date: state.startDate, cat: cats[0], desc: "", amount: "", paidBy: "", note: "" };
    openModal(existing ? "Edit expense" : "Log expense",
      '<div class="form-grid-2">' +
        '<div class="field"><label>Date</label><input type="date" name="date" value="' + esc(e.date || state.startDate) + '"></div>' +
        '<div class="field"><label>Category</label><select name="cat">' +
          cats.map(function (c) { return '<option value="' + esc(c) + '"' + (e.cat === c ? " selected" : "") + '>' + esc(c) + '</option>'; }).join("") +
        '</select></div>' +
        '<div class="field"><label>Description *</label><input type="text" name="desc" required value="' + esc(e.desc) + '"></div>' +
        '<div class="field"><label>Amount (₹) *</label><input type="number" name="amount" min="0" step="1" required value="' + esc(e.amount) + '"></div>' +
      '</div>' +
      '<div class="field"><label>Paid by (optional)</label><input type="text" name="paidBy" value="' + esc(e.paidBy || "") + '"></div>' +
      '<div class="field"><label>Note (optional)</label><input type="text" name="note" value="' + esc(e.note || "") + '"></div>',
      '<button type="button" class="btn btn-ghost" data-close-modal>Cancel</button><button type="submit" class="btn btn-primary">Save</button>',
      function (fd) {
        var obj = {
          date: String(fd.get("date") || state.startDate),
          cat: String(fd.get("cat") || "Other"),
          desc: String(fd.get("desc") || "").trim(),
          amount: Number(fd.get("amount")) || 0,
          paidBy: String(fd.get("paidBy") || "").trim(),
          note: String(fd.get("note") || "").trim()
        };
        if (!obj.desc || obj.amount <= 0) return;
        if (existing) {
          var idx = state.ledger.findIndex(function (x) { return x.id === existing.id; });
          if (idx >= 0) state.ledger[idx] = Object.assign({ id: existing.id }, obj);
        } else {
          state.ledger.push(Object.assign({ id: uid("led") }, obj));
        }
        closeModal(); render(); showToast(existing ? "Expense updated" : "Expense added");
      }
    );
  }

  /* ── Global Event Delegation ── */
  document.getElementById("btn-hub").addEventListener("click", function () { goToView("home"); });
  document.getElementById("btn-open-export").addEventListener("click", openExportModal);
  document.getElementById("foot-sources-link").addEventListener("click", function (e) { e.preventDefault(); goToView("sources"); });

  document.getElementById("m-btn-hub").addEventListener("click", function () { goToView("home"); });
  document.getElementById("m-btn-plan").addEventListener("click", function () { goToView("plan"); });
  document.getElementById("m-btn-export").addEventListener("click", openExportModal);
  document.getElementById("m-btn-search").addEventListener("click", function () {
    var si = document.getElementById("global-search");
    if (si) { si.focus(); si.scrollIntoView({ behavior: "smooth", block: "center" }); }
  });

  // Search box events
  var searchInput = document.getElementById("global-search");
  var searchClear = document.getElementById("search-clear");
  var searchResults = document.getElementById("search-results");
  searchInput.addEventListener("input", function () { ui.searchActiveIdx = -1; renderSearchDropdown(); });
  searchInput.addEventListener("focus", function () { if (searchInput.value.trim()) renderSearchDropdown(); });
  searchInput.addEventListener("keydown", function (e) {
    var items = Array.from(searchResults.querySelectorAll(".sr-item"));
    if (e.key === "Escape") { searchResults.hidden = true; return; }
    if (!items.length) return;
    if (e.key === "ArrowDown") { e.preventDefault(); ui.searchActiveIdx = Math.min(items.length - 1, ui.searchActiveIdx + 1); renderSearchDropdown(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); ui.searchActiveIdx = Math.max(0, ui.searchActiveIdx - 1); renderSearchDropdown(); }
    else if (e.key === "Enter" && ui.searchActiveIdx >= 0 && items[ui.searchActiveIdx]) {
      e.preventDefault();
      try { handleSearchJump(JSON.parse(items[ui.searchActiveIdx].getAttribute("data-sr-jump"))); } catch (err) {}
    }
  });
  searchClear.addEventListener("click", function () { searchInput.value = ""; renderSearchDropdown(); searchInput.focus(); });
  document.addEventListener("click", function (e) {
    if (!e.target.closest("#global-search-wrap")) searchResults.hidden = true;
  });

  // JSON Import file handler
  document.getElementById("import-json-input").addEventListener("change", function (e) {
    var file = e.target.files && e.target.files[0];
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var parsed = JSON.parse(String(reader.result || ""));
        state = sanitizeState(parsed);
        closeModal(); render(); showToast("Imported plan from " + file.name);
      } catch (err) {
        showToast("Could not read JSON file — check format");
      }
    };
    reader.readAsText(file);
  });

  // Modal form submit
  document.addEventListener("submit", function (e) {
    if (e.target && e.target.id === "modal-form") {
      e.preventDefault();
      if (modalSubmitHandler) modalSubmitHandler(new FormData(e.target));
    }
  });

  // Track <details> open state
  document.addEventListener("toggle", function (e) {
    var d = e.target;
    if (d && d.hasAttribute && d.hasAttribute("data-acc-key")) {
      ui.openAccKeys[d.getAttribute("data-acc-key")] = d.open;
    }
  }, true);

  // Print handler populates full trip HTML before printing from ANY view
  window.addEventListener("beforeprint", function () {
    var pc = document.getElementById("print-all-container");
    if (pc) pc.innerHTML = buildFullPrintableBody();
  });

  // Hash navigation (Back/Forward + direct link)
  window.addEventListener("hashchange", function () {
    var parsed = parseHash(window.location.hash);
    if (parsed.sharePayload) {
      var shared = decodeState(parsed.sharePayload);
      if (shared) {
        state = sanitizeState(shared);
        saveLocal(false);
        showToast("Loaded shared plan (saved locally)");
      }
      goToView("home");
      return;
    }
    ui.view = parsed.view || "home";
    if (parsed.routeTab) ui.routeTab = parsed.routeTab;
    ui.routeChargersId = parsed.routeChargersId || null;
    if (ui.routeChargersId) state.vehicleType = "ev";
    if (parsed.openSetup) ui.setupOpen = true;
    render();
    if (ui.routeChargersId) scrollToFocusedFirstCharger();
  });

  // Global click delegation
  document.addEventListener("click", function (e) {
    var el = e.target;

    var srBtn = el.closest("button[data-sr-jump]");
    if (srBtn) {
      try { handleSearchJump(JSON.parse(srBtn.getAttribute("data-sr-jump"))); } catch (err) {}
      return;
    }

    if (el.hasAttribute("data-modal-backdrop") || el.closest("[data-close-modal]")) { closeModal(); return; }
    if (el.closest("[data-copy-claude-box]")) {
      var ta = document.getElementById("claude-prompt-box");
      if (ta) copyText(ta.value, "Claude prompt copied");
      return;
    }
    if (el.closest("[data-confirm-reset]")) {
      state = buildDefaultState();
      ui.openAccKeys = {}; ui.stripFilters = {};
      try { localStorage.removeItem(STORE_KEY); localStorage.removeItem(LEGACY_STORE_KEY); } catch (err) {}
      closeModal(); render(); showToast("Reset to default plan");
      return;
    }

    var actBtn = el.closest("[data-action]");
    if (actBtn) { runAction(actBtn.getAttribute("data-action")); return; }

    var navBtn = el.closest("[data-nav-view]");
    if (navBtn) { goToView(navBtn.getAttribute("data-nav-view")); return; }

    if (el.closest("[data-open-modal='export']")) { openExportModal(); return; }
    if (el.closest("[data-toggle-setup]")) {
      ui.setupOpen = !ui.setupOpen;
      render();
      if (ui.setupOpen) {
        requestAnimationFrame(function () {
          var sp = document.getElementById("trip-setup-panel");
          if (sp) sp.scrollIntoView({ behavior: "instant", block: "start" });
        });
      }
      return;
    }

    var vehBtn = el.closest("[data-set-vehicle]");
    if (vehBtn) {
      var v = vehBtn.getAttribute("data-set-vehicle");
      if (VALID_VEHICLES.indexOf(v) >= 0) {
        state.vehicleType = v;
        if (!isEV() && ui.routeTab === "apps") ui.routeTab = "picker";
        render();
        showToast("Switched to " + VEHICLE_LABELS[v] + " mode");
      }
      return;
    }

    var rtTab = el.closest("[data-route-tab]");
    if (rtTab) {
      goToView("route", { routeTab: rtTab.getAttribute("data-route-tab"), routeChargersId: null });
      return;
    }

    var openRouteCh = el.closest("[data-open-route-chargers]");
    if (openRouteCh) {
      e.preventDefault();
      var rcid = openRouteCh.getAttribute("data-open-route-chargers");
      state.vehicleType = "ev";
      goToView("route", { routeTab: "all-chargers", routeChargersId: rcid });
      return;
    }

    var openAllCh = el.closest("[data-open-all-chargers]");
    if (openAllCh) {
      e.preventDefault();
      goToView("route", { routeTab: "all-chargers", routeChargersId: null });
      return;
    }

    var copyChUrl = el.closest("[data-copy-route-chargers-url]");
    if (copyChUrl) {
      var crid2 = copyChUrl.getAttribute("data-copy-route-chargers-url");
      var baseUrl = window.location.href.split("#")[0];
      copyText(baseUrl + "#chargers-" + crid2, "Direct link copied");
      return;
    }

    var pickGo = el.closest("[data-pick-go]");
    if (pickGo) { state.goRoute = pickGo.getAttribute("data-pick-go"); render(); showToast("Going route updated"); return; }
    var pickBk = el.closest("[data-pick-bk]");
    if (pickBk) { state.backRoute = pickBk.getAttribute("data-pick-bk"); render(); showToast("Return route updated"); return; }

    var sfBase = el.closest("[data-sf-base]");
    if (sfBase) {
      var sfk = sfBase.getAttribute("data-sf-base");
      var curF = getStripFilterObj(sfk, null, 1);
      ui.stripFilters[sfk] = { base: sfBase.getAttribute("data-sf-val"), fast60: !!curF.fast60, hideClosed: !!curF.hideClosed };
      rerenderPreserveFocus(); return;
    }
    var sfTog = el.closest("[data-sf-toggle]");
    if (sfTog) {
      var sfk2 = sfTog.getAttribute("data-sf-toggle");
      var flag = sfTog.getAttribute("data-sf-flag");
      var curBase = sfTog.getAttribute("data-cur-base") || "working";
      var curF2 = getStripFilterObj(sfk2, curBase, 1);
      var nextF2 = { base: curF2.base, fast60: !!curF2.fast60, hideClosed: !!curF2.hideClosed };
      nextF2[flag] = !nextF2[flag];
      ui.stripFilters[sfk2] = nextF2;
      rerenderPreserveFocus(); return;
    }
    var sfRst = el.closest("[data-sf-reset]");
    if (sfRst) {
      ui.stripFilters[sfRst.getAttribute("data-sf-reset")] = { base: "all", fast60: false, hideClosed: false };
      rerenderPreserveFocus(); return;
    }

    var sc = el.closest("[data-scroll]");
    if (sc) {
      var sEl = document.getElementById(sc.getAttribute("data-scroll"));
      if (sEl) sEl.scrollBy({ left: Number(sc.getAttribute("data-dir")) * Math.max(290, sEl.clientWidth - 60), behavior: "smooth" });
      return;
    }

    var durBtn = el.closest("[data-ch-dur-leg]");
    if (durBtn) {
      var lid = durBtn.getAttribute("data-ch-dur-leg"), cid = durBtn.getAttribute("data-ch-dur-id");
      if (!state.chargerPicks[lid]) state.chargerPicks[lid] = {};
      state.chargerPicks[lid][cid] = durBtn.getAttribute("data-ch-dur");
      rerenderPreserveFocus(); return;
    }

    var fsDurBtn = el.closest("[data-fs-dur-leg]");
    if (fsDurBtn) {
      var flid = fsDurBtn.getAttribute("data-fs-dur-leg"), fid = fsDurBtn.getAttribute("data-fs-dur-id");
      if (!state.foodStopPicks[flid]) state.foodStopPicks[flid] = {};
      state.foodStopPicks[flid][fid] = fsDurBtn.getAttribute("data-fs-dur");
      rerenderPreserveFocus(); return;
    }

    var altBtn = el.closest("[data-tgl-alt]");
    if (altBtn) { state.altLegs[altBtn.getAttribute("data-tgl-alt")] = !state.altLegs[altBtn.getAttribute("data-tgl-alt")]; rerenderPreserveFocus(); return; }

    var jmp = el.closest("[data-jump-day]");
    if (jmp) {
      var target = document.getElementById(jmp.getAttribute("data-jump-day"));
      if (target) {
        target.open = true;
        ui.openAccKeys[target.id] = true;
        requestAnimationFrame(function () { target.scrollIntoView({ behavior: "instant", block: "start" }); });
      }
      return;
    }

    var qag = el.closest("[data-quick-add-gap-charger]");
    if (qag) {
      var glid = qag.getAttribute("data-quick-add-gap-charger"), gcid = qag.getAttribute("data-charger-id");
      if (!state.chargerPicks[glid]) state.chargerPicks[glid] = {};
      state.chargerPicks[glid][gcid] = "meal";
      var gch = getChargerById(gcid);
      rerenderPreserveFocus();
      showToast("Added " + (gch ? gch.name.split(",")[0] : "charger") + " to timeline");
      return;
    }
    var ogp = el.closest("[data-open-gap-picker]");
    if (ogp) {
      var plid = ogp.getAttribute("data-open-gap-picker");
      ui.openAccKeys["stops-" + plid] = true;
      rerenderPreserveFocus();
      requestAnimationFrame(function () {
        var box = document.querySelector('[data-acc-key="stops-' + plid + '"]');
        if (box) { box.open = true; box.scrollIntoView({ behavior: "instant", block: "start" }); }
      });
      return;
    }
    var trs = el.closest("[data-toggle-route-sight]");
    if (trs) {
      var sId = trs.getAttribute("data-toggle-route-sight"), rId = trs.getAttribute("data-sight-route-id");
      var sArr = state.legSights[rId] ? state.legSights[rId].slice() : [];
      var sIdx = sArr.indexOf(sId);
      if (sIdx >= 0) { sArr.splice(sIdx, 1); showToast("Removed from route plan"); }
      else { sArr.push(sId); showToast("Added to route plan"); }
      state.legSights[rId] = sArr;
      render();
      return;
    }

    var applyGoa = el.closest("[data-apply-all-goa]");
    if (applyGoa) {
      var srcKey = applyGoa.getAttribute("data-apply-all-goa"), src = state.stays[srcKey];
      if (src) {
        buildSchedule().days.forEach(function (d) {
          if (d.nightType === "goa" && d.stayKey) {
            state.stays[d.stayKey] = { tier: src.tier, area: src.area };
            state.stayAreaManual[d.stayKey] = true;
          }
        });
        render(); showToast("Applied stay to all Goa nights");
      }
      return;
    }

    // Add/Edit/Hide/Delete/Move modals & actions
    if (el.closest("[data-open-add-place]")) { openPlaceModal(null); return; }
    var ep = el.closest("[data-edit-place]"); if (ep) { openPlaceModal(ep.getAttribute("data-edit-place")); return; }
    var hp = el.closest("[data-hide-place]"); if (hp) { var pid = hp.getAttribute("data-hide-place"); state.hiddenPlaces[pid] = !state.hiddenPlaces[pid]; if (!state.hiddenPlaces[pid]) delete state.hiddenPlaces[pid]; render(); return; }
    var dp = el.closest("[data-del-custom-place]"); if (dp) { state.customPlaces = state.customPlaces.filter(function (x) { return x.id !== dp.getAttribute("data-del-custom-place"); }); closeModal(); render(); showToast("Place deleted"); return; }
    var mp = el.closest("[data-move-place]"); if (mp) {
      var swapP = mp.getAttribute("data-swap-id");
      if (swapP) {
        var curP = getAllPlaces(true).map(function (x) { return x.id; });
        state.placeOrder = swapInOrder(curP, state.placeOrder, mp.getAttribute("data-move-place"), swapP);
        render();
      }
      return;
    }

    if (el.closest("[data-open-add-food]")) { openFoodModal(null); return; }
    var ef = el.closest("[data-edit-food]"); if (ef) { openFoodModal(ef.getAttribute("data-edit-food")); return; }
    var hf = el.closest("[data-hide-food]"); if (hf) { var fid2 = hf.getAttribute("data-hide-food"); state.hiddenFood[fid2] = !state.hiddenFood[fid2]; if (!state.hiddenFood[fid2]) delete state.hiddenFood[fid2]; render(); return; }
    var df = el.closest("[data-del-custom-food]"); if (df) { state.customFood = state.customFood.filter(function (x) { return x.id !== df.getAttribute("data-del-custom-food"); }); closeModal(); render(); showToast("Restaurant deleted"); return; }
    var mf = el.closest("[data-move-food]"); if (mf) {
      var swapF = mf.getAttribute("data-swap-id");
      if (swapF) {
        var curF = getAllRestaurants(true).map(function (x) { return x.id; });
        state.foodOrder = swapInOrder(curF, state.foodOrder, mf.getAttribute("data-move-food"), swapF);
        render();
      }
      return;
    }

    if (el.closest("[data-open-add-event]")) { openEventModal(null); return; }
    var ee = el.closest("[data-edit-event]"); if (ee) { openEventModal(ee.getAttribute("data-edit-event")); return; }
    var he = el.closest("[data-hide-event]"); if (he) { var eid = he.getAttribute("data-hide-event"); state.hiddenEvents[eid] = !state.hiddenEvents[eid]; if (!state.hiddenEvents[eid]) delete state.hiddenEvents[eid]; render(); return; }
    var de = el.closest("[data-del-event]"); if (de) { state.events = state.events.filter(function (x) { return x.id !== de.getAttribute("data-del-event"); }); closeModal(); render(); showToast("Event deleted"); return; }
    var me = el.closest("[data-move-event]"); if (me) {
      var swapE = me.getAttribute("data-swap-id");
      if (swapE) {
        var curE = getAllEvents(true).map(function (x) { return x.id; });
        state.eventOrder = swapInOrder(curE, state.eventOrder, me.getAttribute("data-move-event"), swapE);
        render();
      }
      return;
    }

    if (el.closest("[data-open-add-stay]")) { openStayModal(null); return; }
    var es = el.closest("[data-edit-stay]"); if (es) { openStayModal(es.getAttribute("data-edit-stay")); return; }
    var hs = el.closest("[data-hide-stay]"); if (hs) { var sid = hs.getAttribute("data-hide-stay"); state.hiddenStays[sid] = !state.hiddenStays[sid]; if (!state.hiddenStays[sid]) delete state.hiddenStays[sid]; render(); return; }
    var ds = el.closest("[data-del-stay]"); if (ds) { state.customStays = state.customStays.filter(function (x) { return x.id !== ds.getAttribute("data-del-stay"); }); closeModal(); render(); showToast("Stay deleted"); return; }
    var ms = el.closest("[data-move-stay]"); if (ms) {
      var swapS = ms.getAttribute("data-swap-id");
      if (swapS) {
        var curS = getAllCustomStays(true).map(function (x) { return x.id; });
        state.stayOrder = swapInOrder(curS, state.stayOrder, ms.getAttribute("data-move-stay"), swapS);
        render();
      }
      return;
    }

    if (el.closest("[data-open-add-charger]")) { openChargerModal(null); return; }
    var ec = el.closest("[data-edit-charger]"); if (ec) { openChargerModal(ec.getAttribute("data-edit-charger")); return; }
    var hc = el.closest("[data-hide-charger]"); if (hc) { var chid = hc.getAttribute("data-hide-charger"); state.hiddenChargers[chid] = !state.hiddenChargers[chid]; if (!state.hiddenChargers[chid]) delete state.hiddenChargers[chid]; render(); return; }
    var dc = el.closest("[data-del-charger]"); if (dc) { state.customChargers = state.customChargers.filter(function (x) { return x.id !== dc.getAttribute("data-del-charger"); }); closeModal(); render(); showToast("Charger deleted"); return; }
    var mc = el.closest("[data-move-charger]"); if (mc) {
      var mleg = mc.getAttribute("data-move-leg"), mid = mc.getAttribute("data-move-charger"), mdir = Number(mc.getAttribute("data-move-dir"));
      var curC = getLegChargers(mleg, true).map(function (x) { return x.c.id; });
      state.chargerOrder[mleg] = moveInArray(curC, mid, mdir);
      rerenderPreserveFocus(); return;
    }

    var addFs = el.closest("[data-open-add-foodstop]"); if (addFs) { openAddFoodStopModal(addFs.getAttribute("data-open-add-foodstop")); return; }
    var tfsH = el.closest("[data-toggle-fs-hidden]"); if (tfsH) { var hleg = tfsH.getAttribute("data-toggle-fs-hidden"); ui.foodStopShowHidden[hleg] = !ui.foodStopShowHidden[hleg]; rerenderPreserveFocus(); return; }
    var hideFs = el.closest("[data-hide-fs]"); if (hideFs) {
      var fsid = hideFs.getAttribute("data-hide-fs");
      var fsName = hideFs.getAttribute("data-fs-name") || "Stop";
      if (state.hiddenFoodStops[fsid]) {
        delete state.hiddenFoodStops[fsid];
        rerenderPreserveFocus();
        showToast("Restored " + fsName);
      } else {
        state.hiddenFoodStops[fsid] = true;
        rerenderPreserveFocus();
        showToast("Hidden " + fsName, "Undo", function () {
          delete state.hiddenFoodStops[fsid];
          rerenderPreserveFocus();
        });
      }
      return;
    }

    var ed = el.closest("[data-edit-day]"); if (ed) { openDayEditModal(ed.getAttribute("data-edit-day"), ed.getAttribute("data-edit-day-title"), ed.getAttribute("data-edit-leg-id")); return; }
    var ads = el.closest("[data-add-day-stop]"); if (ads) { openAddDayStopModal(ads.getAttribute("data-add-day-stop"), ads.getAttribute("data-is-drive") === "1"); return; }
    var rcs = el.closest("[data-rm-custom-stop]"); if (rcs) {
      var dkey = rcs.getAttribute("data-rm-custom-stop"), stid = rcs.getAttribute("data-stop-id");
      state.customDayStops[dkey] = (state.customDayStops[dkey] || []).filter(function (x) { return x.id !== stid; });
      render(); return;
    }

    var gdm = el.closest("[data-gday-move]"); if (gdm) {
      var gi = Number(gdm.getAttribute("data-gday-move")), iid = gdm.getAttribute("data-item-id"), gdir = Number(gdm.getAttribute("data-dir"));
      var gd = ensureGoaDay(gi);
      if (!gd.manualOrder) {
        // Freeze current auto-sorted order before swapping
        var curOrder = computeGoaTimeline({ goaIdx: gi, dayKey: "goa-" + gi, isoDate: "" }).rows.filter(function (r) { return !r.isCustomStop && !r.isEvent; }).map(function (r) { return r.id; });
        gd.items = curOrder;
        gd.manualOrder = true;
      }
      gd.items = moveInArray(gd.items, iid, gdir);
      render(); return;
    }
    var rgi = el.closest("[data-rm-gday-item]"); if (rgi) {
      var gi2 = Number(rgi.getAttribute("data-rm-gday-item")), iid2 = rgi.getAttribute("data-item-id");
      ensureGoaDay(gi2).items = ensureGoaDay(gi2).items.filter(function (x) { return x !== iid2; });
      render(); return;
    }
    var asg = el.closest("[data-autosort-gday]"); if (asg) { ensureGoaDay(Number(asg.getAttribute("data-autosort-gday"))).manualOrder = false; render(); return; }

    if (el.closest("[data-open-add-cost]")) { openAddCostModal(); return; }
    var rc = el.closest("[data-rm-cost]"); if (rc) { state.customCosts = state.customCosts.filter(function (x) { return x.id !== rc.getAttribute("data-rm-cost"); }); render(); return; }

    if (el.closest("[data-open-add-ledger]")) { openLedgerModal(null); return; }
    var elg = el.closest("[data-edit-ledger]"); if (elg) { openLedgerModal(elg.getAttribute("data-edit-ledger")); return; }
    var dlg = el.closest("[data-del-ledger]"); if (dlg) { state.ledger = state.ledger.filter(function (x) { return x.id !== dlg.getAttribute("data-del-ledger"); }); render(); return; }
    if (el.closest("[data-export-ledger-csv]")) {
      var csvRows = [["Date", "Category", "Description", "Amount (INR)", "Paid by", "Note"].join(",")];
      (state.ledger || []).forEach(function (x) {
        csvRows.push([x.date, x.cat, x.desc, x.amount, x.paidBy || "", x.note || ""].map(function (v) { return '"' + String(v || "").replace(/"/g, '""') + '"'; }).join(","));
      });
      downloadBlob(csvRows.join("\n"), "goa-trip-ledger-" + state.startDate + ".csv", "text/csv;charset=utf-8");
      return;
    }

    // Filters & Pagination
    var fa = el.closest("[data-food-area]"); if (fa) { ui.foodFilter.area = fa.getAttribute("data-food-area"); ui.foodLimit = PAGE_BATCH; render(); return; }
    if (el.closest("[data-toggle-food-hidden]")) { ui.foodFilter.showHidden = !ui.foodFilter.showHidden; ui.foodLimit = PAGE_BATCH; render(); return; }
    if (el.closest("[data-show-more-food]")) { ui.foodLimit += PAGE_BATCH; rerenderPreserveFocus(); return; }
    if (el.closest("[data-show-all-food]")) { ui.foodLimit = 9999; rerenderPreserveFocus(); return; }
    var pa = el.closest("[data-place-area]"); if (pa) { ui.placeFilter.area = pa.getAttribute("data-place-area"); ui.placeLimit = PAGE_BATCH; render(); return; }
    if (el.closest("[data-toggle-place-easy]")) { ui.placeFilter.easy = !ui.placeFilter.easy; ui.placeLimit = PAGE_BATCH; render(); return; }
    if (el.closest("[data-toggle-place-hidden]")) { ui.placeFilter.showHidden = !ui.placeFilter.showHidden; ui.placeLimit = PAGE_BATCH; render(); return; }
    if (el.closest("[data-show-more-places]")) { ui.placeLimit += PAGE_BATCH; rerenderPreserveFocus(); return; }
    if (el.closest("[data-show-all-places]")) { ui.placeLimit = 9999; rerenderPreserveFocus(); return; }
    if (el.closest("[data-toggle-event-hidden]")) { ui.eventFilter.showHidden = !ui.eventFilter.showHidden; render(); return; }
    if (el.closest("[data-toggle-stay-hidden]")) { ui.stayFilter.showHidden = !ui.stayFilter.showHidden; render(); return; }
  });

  // Change delegation
  document.addEventListener("change", function (e) {
    var t = e.target;
    if (t.hasAttribute("data-bind")) {
      var key = t.getAttribute("data-bind");
      if (key === "startDate" && isValidIso(t.value)) state.startDate = t.value;
      else if (key === "totalDays") state.totalDays = Math.max(1, Math.min(14, Number(t.value) || 1));
      else if (key === "people") {
        var ppl = Math.max(1, Math.min(20, Number(t.value) || 1));
        state.people = ppl;
        if (!state.roomsManual) state.rooms = Math.max(1, Math.ceil(ppl / 2));
      } else if (key === "rooms") {
        state.rooms = Math.max(1, Math.min(10, Number(t.value) || 1));
        state.roomsManual = true;
      } else if (key === "evRangeKm") state.evRangeKm = Number(t.value) || 400;
      else if (key === "fuelMileage") state.fuelMileage = t.value === "" ? "" : Math.max(0.5, Number(t.value) || "");
      else if (key === "fuelPrice") state.fuelPrice = t.value === "" ? "" : Math.max(1, Number(t.value) || "");
      else state[key] = t.value;
      rerenderPreserveFocus(t.id ? "#" + t.id : null);
      return;
    }
    if (t.hasAttribute("data-bind-bool")) {
      state[t.getAttribute("data-bind-bool")] = !!t.checked;
      rerenderPreserveFocus();
      return;
    }
    if (t.hasAttribute("data-bind-time")) {
      var hv = parseTimeToH(t.value);
      if (hv != null) state[t.getAttribute("data-bind-time")] = hv;
      rerenderPreserveFocus(t.id ? "#" + t.id : null);
      return;
    }
    if (t.hasAttribute("data-act")) { state.acts[t.getAttribute("data-act")] = t.checked; rerenderPreserveFocus(); return; }
    if (t.hasAttribute("data-dep-leg")) { state.depTimes[t.getAttribute("data-dep-leg")] = Number(t.value); rerenderPreserveFocus(); return; }
    if (t.hasAttribute("data-ch-leg")) {
      var lid = t.getAttribute("data-ch-leg"), cid = t.getAttribute("data-ch-id");
      var chObj = getChargerById(cid);
      if (!chObj || chObj.status === "closed") { t.checked = false; return; }
      if (!state.chargerPicks[lid]) state.chargerPicks[lid] = {};
      if (t.checked) state.chargerPicks[lid][cid] = "meal";
      else delete state.chargerPicks[lid][cid];
      rerenderPreserveFocus(); return;
    }
    if (t.hasAttribute("data-fs-leg")) {
      var flid = t.getAttribute("data-fs-leg"), fid = t.getAttribute("data-fs-id");
      if (!state.foodStopPicks[flid]) state.foodStopPicks[flid] = {};
      if (t.checked) state.foodStopPicks[flid][fid] = "meal";
      else delete state.foodStopPicks[flid][fid];
      rerenderPreserveFocus(); return;
    }
    if (t.hasAttribute("data-sight-route")) {
      var rid = t.getAttribute("data-sight-route"), sid = t.getAttribute("data-sight-id");
      var arr = state.legSights[rid] ? state.legSights[rid].slice() : [];
      if (t.checked && arr.indexOf(sid) < 0) arr.push(sid);
      if (!t.checked) arr = arr.filter(function (x) { return x !== sid; });
      state.legSights[rid] = arr;
      rerenderPreserveFocus(); return;
    }
    if (t.hasAttribute("data-stay-tier")) {
      ensureStay(t.getAttribute("data-stay-tier"), t.getAttribute("data-stay-type")).tier = t.value;
      rerenderPreserveFocus(); return;
    }
    if (t.hasAttribute("data-stay-area")) {
      var sk = t.getAttribute("data-stay-area");
      ensureStay(sk, t.getAttribute("data-stay-type")).area = t.value;
      state.stayAreaManual[sk] = true;
      rerenderPreserveFocus(); return;
    }
    if (t.hasAttribute("data-gday-area")) { ensureGoaDay(Number(t.getAttribute("data-gday-area"))).area = t.value; rerenderPreserveFocus(); return; }
    if (t.hasAttribute("data-gday-start")) { ensureGoaDay(Number(t.getAttribute("data-gday-start"))).start = Number(t.value); rerenderPreserveFocus(); return; }
    if (t.hasAttribute("data-quick-add") && t.value !== "") {
      var gi = Number(t.value), iid = t.getAttribute("data-quick-add");
      var gd = ensureGoaDay(gi);
      if (gd.items.indexOf(iid) < 0) gd.items.push(iid);
      var item = getGoaItemById(iid);
      t.value = "";
      saveLocal(false);
      showToast("Added " + (item ? item.n : "spot") + " to Goa Day " + (gi + 1));
      return;
    }
    if (t.hasAttribute("data-quick-add-enroute") && t.value !== "") {
      var dkeyEn = t.value, pidEn = t.getAttribute("data-quick-add-enroute");
      var pEn = getAllPlaces(true).filter(function (x) { return x.id === pidEn; })[0];
      if (pEn) {
        if (!state.customDayStops[dkeyEn]) state.customDayStops[dkeyEn] = [];
        state.customDayStops[dkeyEn].push({
          id: uid("cds"), name: pEn.n, durMin: Number(pEn.durMin) || 60,
          at: "enroute", km: 150, q: pEn.q || pEn.n, note: pEn.note || ""
        });
        saveLocal(false);
        showToast("Added " + pEn.n + " to drive day");
      }
      t.value = "";
      return;
    }
    if (t.id === "place-kind") { ui.placeFilter.kind = t.value; ui.placeLimit = PAGE_BATCH; render(); return; }
    if (t.id === "ledger-cat-filter") { ui.ledgerFilter.cat = t.value; render(); return; }
  });

  // Live filter input delegation
  document.addEventListener("input", function (e) {
    var t = e.target;
    if (t.id === "food-q") {
      ui.foodFilter.q = t.value;
      var pos1 = t.selectionStart;
      render();
      var ni1 = document.getElementById("food-q");
      if (ni1) { ni1.focus(); try { ni1.setSelectionRange(pos1, pos1); } catch (err) {} }
    } else if (t.id === "place-q") {
      ui.placeFilter.q = t.value;
      var pos2 = t.selectionStart;
      render();
      var ni2 = document.getElementById("place-q");
      if (ni2) { ni2.focus(); try { ni2.setSelectionRange(pos2, pos2); } catch (err) {} }
    } else if (t.id === "event-q") {
      ui.eventFilter.q = t.value;
      var pos3 = t.selectionStart;
      render();
      var ni3 = document.getElementById("event-q");
      if (ni3) { ni3.focus(); try { ni3.setSelectionRange(pos3, pos3); } catch (err) {} }
    }
  });

  render();
  if (ui.view === "route" && ui.routeTab === "all-chargers" && ui.routeChargersId) {
    scrollToFocusedFirstCharger();
  }
})();
