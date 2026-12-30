/*
  Bengaluru to Goa EV Road Trip Planner — Data File
  ================================================================
  All route distances, drive times, chargers, sights, stays, Goa
  places, food spots, drinks, cost ranges and sources live here so
  updates are data-only edits.

  HOW TO ADD A CHARGER:
    1. Append an object to `chargers` with a unique `id` (e.g. "my-stop").
    2. Set `status` to "working", "doubtful", or "closed".
    3. Fill `checkedDate` (ISO "YYYY-MM-DD", "YYYY-MM", or null if undated),
       `checkedSource` (where that status/date came from), `kw` (number, or
       null if DC power unlisted), `isAC` (true for AC Type-2), `network`,
       `app`, `food`, `washroom`, `q` (Google Maps search text or lat,lng),
       and `note`.
    4. Add `{ legId, km, planned, stopType, offKm, legNote }` entries
       to `legs` for every route leg this charger serves.

  HOW TO RETIRE / MARK A CHARGER CLOSED:
    - Set `status: "closed"` and update `checkedDate`, `checkedSource` and `note`.
      Closed chargers still show on strips with a warning, and the
      planner prevents selecting them.
    - To remove a charger completely, delete its entry from `chargers`.

  HOW TO UPDATE A ROUTE TIME, DISTANCE OR START CHARGE:
    - Edit the matching entry in `legs` (`km`, `driveH`, `startSoc`,
      `summary`, `gap`).
    - Update `lastChecked` (ISO "YYYY-MM-DD") below when you refresh data.

  MUTABLE vs FIXED DATA SPLIT:
    - Mutable (re-check regularly): `lastChecked`, `peakWindow`, `routes`
      times/conditions, `legs`, `chargers`, `apps`, `stays`, `costs`,
      `sources`, `caveats`.
    - Fixed reference (rarely changes): `places`, `food`, `drinks` at the
      bottom of this file (Goa sights, restaurants and local drinks).
*/

window.TRIP_DATA = {
  lastChecked: "2026-12-28",
  rangeAssumptionKm: 300,
  mealChargeMin: 45,
  topupMin: 30,
  goaTransferSameZoneMin: 25,
  goaTransferCrossZoneMin: 45,
  goaTransferMin: {
    "N-N": 25, "S-S": 25, "FS-FS": 20,
    "N-S": 45, "S-N": 45,
    "S-FS": 55, "FS-S": 55,
    "N-FS": 90, "FS-N": 90
  },
  peakWindow: {
    startMonth: 12, startDay: 20,
    endMonth: 1, endDay: 2,
    label: "20 Dec–2 Jan"
  },

  routes: [
    {
      id: "direct",
      name: "Direct NH48",
      short: "Direct NH48",
      tag: "Fastest · 1 day",
      days: 1,
      nights: 0,
      kmLabel: "596–621 km",
      calcKm: 621,
      hLabel: "11½–12¼ h",
      evLabel: "Best",
      evTone: "ok",
      ghatWarn: "Anmod / Chorla ghats in poor repair",
      ghatGood: false,
      road: "Four/six-lane NH48 for about 430 km to Dharwad, then the Anmod or Chorla ghat, both reported in poor repair.",
      goLegs: ["dir-go-1"],
      backLegs: ["dir-bk-1"],
      sights: [
        {
          id: "rs-ctd-fort", n: "Chitradurga Fort", w: "En route · ~1½ h", durMin: 90, easy: false,
          q: "Chitradurga Fort, Karnataka",
          p: "Huge stone fort right off the highway; rocky steps.",
          winStart: 6, winEnd: 18,
          placements: [
            { legId: "dir-go-1", km: 200 },
            { legId: "dir-bk-1", km: 396 }
          ]
        },
        {
          id: "rs-dwd-pedha", n: "Thakur’s pedha, Dharwad", w: "En route · quick snack", durMin: 15, easy: true,
          q: "Thakur Pedha, Dharwad, Karnataka",
          p: "The famous Dharwad sweet.",
          winStart: 8, winEnd: 21,
          placements: [
            { legId: "dir-go-1", km: 430 },
            { legId: "dir-bk-1", km: 166 }
          ]
        }
      ]
    },
    {
      id: "hampi",
      name: "Via Hampi",
      short: "Hampi",
      tag: "UNESCO ruins · 2 days",
      days: 2,
      nights: 1,
      stopKey: "hampi",
      stopLabel: "Hampi",
      kmLabel: "683 km",
      calcKm: 683,
      hLabel: "13½ h",
      evLabel: "Good",
      evTone: "ok",
      ghatWarn: "Anmod ghat & NH widening in progress",
      ghatGood: false,
      road: "NH48 and 4-lane NH50 to Hampi; Hosapete–Hubballi widening still in progress; Khanapur–Anmod has unfinished 4-lane stretches (Jul 2026 reports).",
      goLegs: ["hmp-go-1", "hmp-go-2"],
      altGoLegs: { "hmp-go-2": "hmp-go-2-alt" },
      backLegs: ["hmp-bk-1", "hmp-bk-2"],
      sights: [
        {
          id: "rs-virupaksha", n: "Virupaksha temple", w: "Afternoon (after arrival)", durMin: 60, easy: true,
          q: "Virupaksha Temple, Hampi, Karnataka",
          p: "Living temple in Hampi Bazaar.",
          winStart: 13, winEnd: 17.5,
          placements: [
            { legId: "hmp-go-1", at: "after" },
            { legId: "hmp-bk-1", at: "after" }
          ]
        },
        {
          id: "rs-hemakuta", n: "Hemakuta Hill", w: "Sunset (~5:15–6:15 pm)", durMin: 60, easy: false,
          q: "Hemakuta Hill, Hampi, Karnataka",
          p: "Short rock climb above the bazaar.",
          startH: 17.25, winStart: 17, winEnd: 18.5,
          placements: [
            { legId: "hmp-go-1", at: "after" },
            { legId: "hmp-bk-1", at: "after" }
          ]
        },
        {
          id: "rs-vittala", n: "Vittala temple & stone chariot", w: "Morning (7–9:30 am)", durMin: 120, easy: true,
          q: "Vittala Temple, Hampi, Karnataka",
          p: "Battery carts run from the car park.",
          startH: 7, winStart: 7, winEnd: 9.5,
          placements: [
            { legId: "hmp-go-2", at: "before" },
            { legId: "hmp-go-2-alt", at: "before" },
            { legId: "hmp-bk-2", at: "before" }
          ]
        }
      ]
    },
    {
      id: "gokarna",
      name: "Via Gokarna",
      short: "Gokarna",
      tag: "Temple & beaches · 2 days",
      days: 2,
      nights: 1,
      stopKey: "gokarna",
      stopLabel: "Gokarna",
      kmLabel: "608–649 km",
      calcKm: 636,
      hLabel: "≈11½–11¾ h",
      evLabel: "Patchy",
      evTone: "warn",
      ghatWarn: "Avoids Anmod & Chorla ghats",
      ghatGood: true,
      road: "NH48 to Haveri, rebuilt 2-lane Sirsi–Kumta road over the Devimane ghat, then 4-lane NH66 along the coast into Goa. Completely avoids Anmod and Chorla.",
      goLegs: ["gok-go-1", "gok-go-2"],
      backLegs: ["gok-bk-1", "gok-bk-2"],
      sights: [
        {
          id: "rs-ombeach", n: "Om Beach", w: "Sunset (~5:15–6:15 pm)", durMin: 60, easy: false,
          q: "Om Beach, Gokarna, Karnataka",
          p: "Om-shaped bay; view from the top, steep path down.",
          startH: 17.25, winStart: 17, winEnd: 18.5,
          placements: [
            { legId: "gok-go-1", at: "after" },
            { legId: "gok-bk-1", at: "after" }
          ]
        },
        {
          id: "rs-mahabaleshwar", n: "Mahabaleshwar temple", w: "Early morning (7 am)", durMin: 60, easy: true,
          q: "Mahabaleshwar Temple, Gokarna, Karnataka",
          p: "Ancient Shiva temple; men may be asked to remove shirts inside.",
          startH: 7, winStart: 6.5, winEnd: 10,
          placements: [
            { legId: "gok-go-2", at: "before" },
            { legId: "gok-bk-2", at: "before" }
          ]
        },
        {
          id: "rs-inschapal", n: "INS Chapal warship museum, Karwar", w: "En route on NH66", durMin: 45, easy: true,
          q: "INS Chapal Warship Museum, Karwar, Karnataka",
          p: "Real warship on the beach.",
          winStart: 9, winEnd: 17.5,
          placements: [
            { legId: "gok-go-2", km: 55 },
            { legId: "gok-bk-1", km: 100 }
          ]
        }
      ]
    },
    {
      id: "dandeli",
      name: "Via Dandeli",
      short: "Dandeli",
      tag: "River & forest · 2 days",
      days: 2,
      nights: 1,
      stopKey: "dandeli",
      stopLabel: "Dandeli",
      kmLabel: "618 km",
      calcKm: 618,
      hLabel: "12½ h",
      evLabel: "Good",
      evTone: "ok",
      ghatWarn: "Ramnagar–Anmod in poor repair",
      ghatGood: false,
      road: "NH48 to Hubballi, then 2-lane forest road to Dandeli. Ramnagar–Anmod into Goa is the roughest stretch.",
      goLegs: ["dan-go-1", "dan-go-2"],
      backLegs: ["dan-bk-1", "dan-bk-2"],
      sights: [
        {
          id: "rs-kali", n: "Kali river at sunset", w: "Sunset (~5:15–6:15 pm)", durMin: 60, easy: true,
          q: "Kali River View Point, Dandeli, Karnataka",
          p: "Crocodiles are often seen from the bank.",
          startH: 17.25, winStart: 16.5, winEnd: 18.5,
          placements: [
            { legId: "dan-go-1", at: "after" },
            { legId: "dan-bk-1", at: "after" }
          ]
        },
        {
          id: "rs-hornbills", n: "Hornbills at Ganeshgudi", w: "Morning (7–8 am)", durMin: 60, easy: true,
          q: "Ganeshgudi, Dandeli, Karnataka",
          p: "Great hornbills at feeding time.",
          startH: 7, winStart: 6.5, winEnd: 8.5,
          placements: [
            { legId: "dan-go-2", at: "before" },
            { legId: "dan-bk-2", at: "before" }
          ]
        },
        {
          id: "rs-syntheri", n: "Syntheri Rocks", w: "Morning (~1 h)", durMin: 60, easy: false,
          q: "Syntheri Rocks, Dandeli, Karnataka",
          p: "Giant granite monolith; about 200 steps.",
          startH: 8.5, winStart: 8, winEnd: 17,
          placements: [
            { legId: "dan-go-2", km: 22 },
            { legId: "dan-bk-2", at: "before" }
          ]
        }
      ]
    },
    {
      id: "shimoga",
      name: "Via Shivamogga & Jog Falls",
      short: "Shivamogga",
      tag: "Jog Falls & elephants · 2 days",
      days: 2,
      nights: 1,
      stopKey: "shimoga",
      stopLabel: "Shivamogga",
      kmLabel: "648 km",
      calcKm: 648,
      hLabel: "13 h",
      evLabel: "Good",
      evTone: "ok",
      ghatWarn: "Narrow Gersoppa ghat (NH69)",
      ghatGood: false,
      road: "Good roads to Shivamogga, then narrow 2-lane NH69 across the Gersoppa ghat past Jog Falls to Honnavar, joining 4-lane NH66 along the coast.",
      goLegs: ["smg-go-1", "smg-go-2"],
      backLegs: ["smg-bk-1", "smg-bk-2"],
      sights: [
        {
          id: "rs-tyavarekoppa", n: "Tyavarekoppa lion & tiger safari", w: "Afternoon (or morning)", durMin: 75, easy: true,
          q: "Tyavarekoppa Lion and Tiger Safari, Shivamogga, Karnataka",
          p: "Short bus safari 10 km outside Shivamogga; check weekly holiday.",
          winStart: 9, winEnd: 17,
          placements: [
            { legId: "smg-go-1", at: "after" },
            { legId: "smg-bk-2", at: "before", startH: 9.5 }
          ]
        },
        {
          id: "rs-sakrebyle", n: "Sakrebyle elephant camp", w: "Morning (8:30–11 am)", durMin: 90, easy: true,
          q: "Sakrebyle Elephant Camp, Shivamogga, Karnataka",
          p: "Elephants fed and bathed in the Tunga river; ₹30 entry, 14 km from Shivamogga.",
          startH: 8.5, winStart: 8.5, winEnd: 11,
          placements: [
            { legId: "smg-go-2", at: "before" },
            { legId: "smg-bk-2", at: "before" }
          ]
        },
        {
          id: "rs-jog", n: "Jog Falls viewpoint", w: "En route (7:30 am–9:30 pm)", durMin: 60, easy: true,
          q: "Jog Falls View Point, Kargal, Karnataka",
          p: "₹20 entry, ₹150 parking. Thin in late December (dam holds water back; 2 of 4 streams dry by Oct, reservoir 43% full on 17 Dec).",
          winStart: 7.5, winEnd: 21.5,
          placements: [
            { legId: "smg-go-2", km: 97 },
            { legId: "smg-bk-1", km: 245 }
          ]
        }
      ]
    },
    {
      id: "bhadra",
      name: "Via Bhadra Tiger Reserve",
      short: "Bhadra",
      tag: "Tiger-reserve lodge · 2 days",
      days: 2,
      nights: 1,
      stopKey: "bhadra",
      stopLabel: "Bhadra Tiger Reserve",
      kmLabel: "677 km",
      calcKm: 677,
      hLabel: "13¾ h",
      evLabel: "Good",
      evTone: "ok",
      ghatWarn: "Avoids Anmod & Chorla ghats",
      ghatGood: true,
      road: "Good roads to Shivamogga, then 2-lane roads via Soraba and Sirsi, the rebuilt Devimane ghat down to Kumta, and 4-lane NH66 north along the coast into Goa.",
      goLegs: ["bhd-go-1", "bhd-go-2"],
      backLegs: ["bhd-bk-1", "bhd-bk-2"],
      sights: [
        {
          id: "rs-bhadra-safari", n: "Bhadra Tiger Reserve afternoon safari", w: "3:30–6:30 pm", durMin: 180, easy: true,
          q: "The River Tern Lodge, Jungle Lodges, Bhadra",
          p: "Jeep or boat safari. Phones are not allowed on Karnataka tiger reserve safaris; rules changed in 2025–26, so check ahead.",
          startH: 15.5, winStart: 15.5, winEnd: 18.5,
          placements: [
            { legId: "bhd-go-1", at: "after" },
            { legId: "bhd-bk-1", at: "after" }
          ]
        },
        {
          id: "rs-bhadra-kayak", n: "Morning safari & kayaking", w: "6:30–10:30 am", durMin: 210, easy: true,
          q: "Bhadra Dam Reservoir, Lakkavalli, Karnataka",
          p: "Morning safari, breakfast and kayaking before checkout. River terns arrive from January.",
          startH: 6.5, winStart: 6.5, winEnd: 10.5,
          placements: [
            { legId: "bhd-go-2", at: "before" },
            { legId: "bhd-bk-2", at: "before" }
          ]
        }
      ]
    },
    {
      id: "coast",
      name: "Coast via Murudeshwar",
      short: "Murudeshwar",
      tag: "Temple by the sea · 2 days",
      days: 2,
      nights: 1,
      stopKey: "coast",
      stopLabel: "Murudeshwar",
      kmLabel: "683 km South / ≈700 km North",
      calcKm: 683,
      hLabel: "14½–15 h",
      evLabel: "Patchy",
      evTone: "warn",
      ghatWarn: "Long ~10 h day + Gersoppa ghat",
      ghatGood: false,
      road: "Mostly 4-lane to Shivamogga, narrow 2-lane Gersoppa ghat down to Honnavar, then 4-lane NH66 along the coast into Goa.",
      goLegs: ["cst-go-1", "cst-go-2"],
      backLegs: ["cst-bk-1", "cst-bk-2"],
      sights: [
        {
          id: "rs-cst-jog", n: "Jog Falls viewpoint", w: "En route (7:30 am–9:30 pm)", durMin: 60, easy: true,
          q: "Jog Falls View Point, Kargal, Karnataka",
          p: "Thin flow in late December (dam holds water back).",
          winStart: 7.5, winEnd: 21.5,
          placements: [
            { legId: "cst-go-1", km: 392 },
            { legId: "cst-bk-2", km: 91 }
          ]
        },
        {
          id: "rs-murudeshwar", n: "Murudeshwar temple & Shiva statue", w: "Sunset (~5:15–6:15 pm)", durMin: 60, easy: true,
          q: "Murudeshwar Temple, Karnataka",
          p: "Lift up the 20-storey gopura; sea on three sides.",
          startH: 17.25, winStart: 16.5, winEnd: 18.5,
          placements: [
            { legId: "cst-go-1", at: "after" },
            { legId: "cst-bk-1", at: "after" }
          ]
        },
        {
          id: "rs-cst-om", n: "Om Beach, Gokarna", w: "En route on NH66", durMin: 60, easy: false,
          q: "Om Beach, Gokarna, Karnataka",
          p: "View from the top; steep path down.",
          winStart: 6.5, winEnd: 18.5,
          placements: [
            { legId: "cst-go-2", km: 70 },
            { legId: "cst-bk-1", km: 150 }
          ]
        },
        {
          id: "rs-cst-chapal", n: "INS Chapal warship museum, Karwar", w: "En route on NH66", durMin: 45, easy: true,
          q: "INS Chapal Warship Museum, Karwar, Karnataka",
          p: "Real warship on the beach.",
          winStart: 9, winEnd: 17.5,
          placements: [
            { legId: "cst-go-2", km: 120 },
            { legId: "cst-bk-1", km: 100 }
          ]
        }
      ]
    }
  ],

  legs: {
    "dir-go-1": {
      id: "dir-go-1", title: "Bengaluru → Goa (Candolim)", dir: "go", from: "Bengaluru", to: "Candolim Beach Road, Candolim, Goa",
      km: 596, driveH: 11.5, defaultDep: 5, startSoc: "Leave at ~100%", nightKey: "goa", arrivalArea: "North Goa (Candolim / Calangute / Anjuna)",
      summary: "Longest single day (596 km Google Maps Candolim route; 621 km in general route estimates). Leave early at 100%, charge over breakfast near Hiriyur, take a short top-up near Davanagere and charge again over lunch near Hubballi.",
      summaryNonEv: "Longest single day (596 km Google Maps Candolim route; 621 km in general route estimates). Leave early for breakfast near Hiriyur and lunch near Hubballi, and clear the Anmod ghat in daylight.",
      gap: "Ramnagar → Candolim (≈110 km, Anmod ghat): no charger. Leave Hubballi at 95% or more.",
      ghatStartKm: 486, ghatEndKm: 530,
      via: ["Anmod, Karnataka"]
    },
    "dir-bk-1": {
      id: "dir-bk-1", title: "Goa (Candolim) → Bengaluru", dir: "back", from: "Candolim Beach Road, Candolim, Goa", to: "Bengaluru",
      km: 596, driveH: 12.25, defaultDep: 5, startSoc: "Leave at ~100%", nightKey: null, departArea: "North Goa (Candolim / Calangute / Anjuna)",
      summary: "Charge to 100% overnight before leaving. Meal charging stops at Hubballi and Hiriyur, with a short top-up near Davanagere in between, get you to Bengaluru comfortably.",
      summaryNonEv: "Leave early to clear the Anmod ghat in daylight. Two meal stops at Hubballi and Hiriyur break up the drive back to Bengaluru comfortably.",
      gap: "Candolim → Ramnagar (≈110 km, Anmod ghat): no charger. Leave Candolim at 100%.",
      ghatStartKm: 66, ghatEndKm: 110,
      via: ["Anmod, Karnataka"]
    },
    "hmp-go-1": {
      id: "hmp-go-1", title: "Bengaluru → Hampi", dir: "go", from: "Bengaluru", to: "Hampi, Karnataka",
      km: 348, driveH: 6.25, defaultDep: 6, startSoc: "Leave at ~100%", nightKey: "hampi",
      summary: "Leave at 100%. Arrive Hiriyur around 60%, charge to 90%, reach Hosapete around 45% for a top-up before Hampi.",
      summaryNonEv: "Smooth four-lane NH48 and NH50 drive to Hampi. Good breakfast stop near Hiriyur; arrive with the afternoon free for Virupaksha temple and Hemakuta Hill.",
      gap: "",
      via: []
    },
    "hmp-go-2": {
      id: "hmp-go-2", title: "Hampi → South Goa (Benaulim) via Anmod", dir: "go", from: "Hampi, Karnataka", to: "Benaulim, Goa",
      km: 335, driveH: 7.25, defaultDep: 9, startSoc: "Leave near full", nightKey: "goa", arrivalArea: "South Goa (Colva / Benaulim / Majorda)",
      summary: "Leave Hampi near full. Showroom chargers may be off on Sundays, so top up in Hosapete the evening before (or at Maitri Heritage). Charge to 95% in Hubballi. Charger km positions are approximate and aligned with the return leg (South/North Goa endpoints differ).",
      summaryNonEv: "Drive west via Hubballi and the Anmod ghat into South Goa (South/North Goa endpoints differ). Plan lunch around Hubballi before heading into the ghat.",
      gap: "Dharwad → Benaulim (≈150 km, Anmod ghat): Mugad just past Dharwad and Swadisht at Ramnagar, then nothing for ≈115 km.",
      ghatStartKm: 225, ghatEndKm: 269,
      via: ["Anmod, Karnataka"],
      altLegId: "hmp-go-2-alt"
    },
    "hmp-go-2-alt": {
      id: "hmp-go-2-alt", title: "Hampi → South Goa via Yellapur & Karwar (Alt)", dir: "go", from: "Hampi, Karnataka", to: "Benaulim, Goa",
      km: 425, driveH: 8.5, defaultDep: 9, startSoc: "Leave near full", nightKey: "goa", arrivalArea: "South Goa (Colva / Benaulim / Majorda)",
      summary: "≈90 km longer coastal detour. Oct 2026 reports called the Yellapur–Ankola ghat potholed and heavy with trucks.",
      summaryNonEv: "≈90 km longer coastal detour. Oct 2026 reports called the Yellapur–Ankola ghat potholed and heavy with trucks.",
      gap: "Hubballi → Benaulim (≈260 km): Ankola (Jio-bp) and Karwar (Sterling) are both closed/under repair. Leave Hubballi at 100%.",
      ghatStartKm: 240, ghatEndKm: 305,
      via: ["Yellapur, Karnataka", "Karwar, Karnataka"]
    },
    "hmp-bk-1": {
      id: "hmp-bk-1", title: "North Goa (Candolim) → Hampi", dir: "back", from: "Candolim Beach Road, Candolim, Goa", to: "Hampi, Karnataka",
      km: 335, driveH: 7.25, defaultDep: 7, startSoc: "Leave near full (~100%)", nightKey: "hampi", departArea: "North Goa (Candolim / Calangute / Anjuna)",
      summary: "Leave Goa near full to reach Hemakuta Hill by sunset. Ask your Hampi stay for a 15A socket overnight. Distance is approximate (Candolim and Benaulim endpoints differ).",
      summaryNonEv: "Leave early enough to clear Anmod ghat comfortably and reach Hemakuta Hill by sunset. Distance is approximate (Candolim and Benaulim endpoints differ).",
      gap: "Candolim → Ramnagar (≈110 km, Anmod ghat): no charger. Leave Candolim at 100%.",
      ghatStartKm: 66, ghatEndKm: 110,
      via: ["Anmod, Karnataka"]
    },
    "hmp-bk-2": {
      id: "hmp-bk-2", title: "Hampi → Bengaluru", dir: "back", from: "Hampi, Karnataka", to: "Bengaluru",
      km: 348, driveH: 6.25, defaultDep: 9, startSoc: "Leave near full", nightKey: null,
      summary: "Visit Vittala temple early (7–9:30 am), then drive NH50 and NH48 back to Bengaluru.",
      summaryNonEv: "Visit Vittala temple early (7–9:30 am), then drive NH50 and NH48 back to Bengaluru with a lunch break near Hiriyur.",
      gap: "",
      via: []
    },
    "gok-go-1": {
      id: "gok-go-1", title: "Bengaluru → Gokarna", dir: "go", from: "Bengaluru", to: "Gokarna, Karnataka",
      km: 494, driveH: 9, defaultDep: 6, startSoc: "Leave at ~100%", nightKey: "gokarna",
      summary: "Long first day. Charge to 90%+ at Davanagere or Ranebennur before crossing Sirsi and the Devimane ghat. Ask your Gokarna stay for a 15A socket overnight.",
      summaryNonEv: "Long first day (~9 h). Take breakfast near Hiriyur and lunch near Davanagere before crossing Sirsi and the rebuilt Devimane ghat into Gokarna.",
      gap: "Davanagere → Gokarna (≈245 km): only slow 30 kW chargers at Sirsi. Leave Davanagere at 90% or more.",
      ghatStartKm: 394, ghatEndKm: 454,
      via: ["Sirsi, Karnataka"]
    },
    "gok-go-2": {
      id: "gok-go-2", title: "Gokarna → Goa (Candolim)", dir: "go", from: "Gokarna, Karnataka", to: "Candolim Beach Road, Candolim, Goa",
      km: 155, driveH: 2.5, defaultDep: 8.5, startSoc: "Leave near full (15A overnight)", nightKey: "goa", arrivalArea: "North Goa (Candolim / Calangute / Anjuna)",
      summary: "Easy coastal drive up NH66 into Goa (≈115 km to Colva/South Goa, ≈155 km to Candolim/North Goa; drive time is approximate and varies by destination — check Maps). Hotel Chandrika (see the listing on PlugShare) is the working Ankola stop.",
      summaryNonEv: "Easy coastal drive up four-lane NH66 into Goa (≈115 km to Colva/South Goa, ≈155 km to Candolim/North Goa; drive time is approximate — check Maps). Hotel Chandrika near Ankola is a convenient food stop.",
      gap: "Ankola (Jio-bp) and Karwar (Sterling) are under repair. Hotel Chandrika (see the listing on PlugShare) is the working Ankola stop.",
      via: []
    },
    "gok-bk-1": {
      id: "gok-bk-1", title: "North Goa (Candolim) → Gokarna", dir: "back", from: "Candolim Beach Road, Candolim, Goa", to: "Gokarna, Karnataka",
      km: 155, driveH: 2.75, defaultDep: 10, startSoc: "Leave near full", nightKey: "gokarna", departArea: "North Goa (Candolim / Calangute / Anjuna)",
      summary: "Short half day to reach Om Beach for sunset. Ask your Gokarna stay for a 15A socket overnight.",
      summaryNonEv: "Short coastal half-day down NH66 with time to reach Om Beach for sunset. Hotel Chandrika near Ankola is a handy lunch stop.",
      gap: "Ankola (Jio-bp) and Karwar (Sterling) are under repair.",
      via: []
    },
    "gok-bk-2": {
      id: "gok-bk-2", title: "Gokarna → Bengaluru", dir: "back", from: "Gokarna, Karnataka", to: "Bengaluru",
      km: 494, driveH: 9, defaultDep: 8, startSoc: "Leave near full (15A overnight)", nightKey: null,
      summary: "Leave near full after an early temple visit if you like. Lunch + charge at Davanagere, then tea top-up at Hiriyur.",
      summaryNonEv: "Leave after an early temple visit if you like. Climb the Devimane ghat past Sirsi, stop for lunch around Davanagere, and take tea near Hiriyur.",
      gap: "Gokarna → Davanagere (≈245 km): only slow 30 kW chargers at Sirsi. Leave Gokarna full.",
      ghatStartKm: 40, ghatEndKm: 100,
      via: ["Sirsi, Karnataka"]
    },
    "dan-go-1": {
      id: "dan-go-1", title: "Bengaluru → Dandeli", dir: "go", from: "Bengaluru", to: "Dandeli, Karnataka",
      km: 479, driveH: 8.75, defaultDep: 6, startSoc: "Leave at ~100%", nightKey: "dandeli",
      summary: "Long first day. Charge at Hiriyur, top up near Davanagere, then charge to 90%+ in Hubballi because Dandeli has no confirmed fast charger.",
      summaryNonEv: "Long first day on NH48 to Hubballi, then two-lane forest road into Dandeli. Stop for breakfast near Hiriyur and lunch in Hubballi.",
      gap: "Hubballi → Dandeli: Haliyal 30 kW is closed/faulted and Dandeli only has a 7 kW AC unit. Leave Hubballi at 90%+ and ask your stay for a 15A socket.",
      via: ["Haliyal, Karnataka"]
    },
    "dan-go-2": {
      id: "dan-go-2", title: "Dandeli → Goa (Candolim)", dir: "go", from: "Dandeli, Karnataka", to: "Candolim Beach Road, Candolim, Goa",
      km: 139, driveH: 3.75, defaultDep: 8, startSoc: "15A overnight (~60%+ comfortable)", nightKey: "goa", arrivalArea: "North Goa (Candolim / Calangute / Anjuna)",
      summary: "Short forest drive via Ramnagar and Anmod (139 km uses ~35% battery). Slow going on rough stretches.",
      summaryNonEv: "Short forest drive via Ramnagar and Anmod (139 km, ~3¾ h). Slow going on rough stretches through the ghat.",
      gap: "Ramnagar → Candolim (~110 km, Anmod ghat): no charger.",
      ghatStartKm: 29, ghatEndKm: 73,
      via: ["Anmod, Karnataka"]
    },
    "dan-bk-1": {
      id: "dan-bk-1", title: "Goa (Candolim) → Dandeli", dir: "back", from: "Candolim Beach Road, Candolim, Goa", to: "Dandeli, Karnataka",
      km: 139, driveH: 3.75, defaultDep: 11, startSoc: "Leave near full (~100%)", nightKey: "dandeli", departArea: "North Goa (Candolim / Calangute / Anjuna)",
      summary: "Easy half day for Kali river sunset. Leave Candolim full; 139 km uses about 35%.",
      summaryNonEv: "Easy half-day forest drive (~3¾ h) via Anmod and Ramnagar to reach Kali river in time for sunset.",
      gap: "No fast charger in Dandeli. Nearest is Statiq Ramnagar (~27 km back) or 7 kW AC in town.",
      ghatStartKm: 66, ghatEndKm: 110,
      via: ["Anmod, Karnataka"]
    },
    "dan-bk-2": {
      id: "dan-bk-2", title: "Dandeli → Bengaluru", dir: "back", from: "Dandeli, Karnataka", to: "Bengaluru",
      km: 479, driveH: 8.75, defaultDep: 8, startSoc: "15A overnight (~70%+ recommended)", nightKey: null,
      summary: "Charge over brunch in Hubballi, take a short top-up near Davanagere, then lunch and charge at Hiriyur.",
      summaryNonEv: "Drive out to Hubballi for brunch, then cruise four-lane NH48 back to Bengaluru with a lunch or tea stop around Davanagere or Hiriyur.",
      gap: "",
      via: ["Haliyal, Karnataka"]
    },
    "smg-go-1": {
      id: "smg-go-1", title: "Bengaluru → Shivamogga", dir: "go", from: "Bengaluru", to: "Shivamogga, Karnataka",
      km: 306, driveH: 5.75, defaultDep: 8.5, startSoc: "Leave at ~100%", nightKey: "shimoga",
      summary: "Leave Bengaluru full. Without a stop you reach Shivamogga at ~25%; KTC Hotel is the optional breakfast or lunch stop for margin.",
      summaryNonEv: "Comfortable half-day drive (306 km, ~5¾ h) to Shivamogga. KTC Hotel at Kibbanahalli Cross makes an easy breakfast or lunch stop.",
      gap: "",
      via: []
    },
    "smg-go-2": {
      id: "smg-go-2", title: "Shivamogga → Jog Falls → Goa (Candolim)", dir: "go", from: "Shivamogga, Karnataka", to: "Candolim Beach Road, Candolim, Goa",
      km: 342, driveH: 7.25, defaultDep: 10, startSoc: "Top up to ~100% in Shivamogga", nightKey: "goa", arrivalArea: "North Goa (Candolim / Calangute / Anjuna)",
      summary: "Top up to 100% in Shivamogga, stop at Jog Falls, lunch & charge in Honnavar, then cruise 4-lane NH66 into Goa.",
      summaryNonEv: "Cross the narrow Gersoppa ghat past Jog Falls, stop for lunch in Honnavar, then cruise four-lane NH66 north into Goa.",
      gap: "Honnavar → Shivamogga (~160 km over Gersoppa ghat): few checked chargers in between.",
      ghatStartKm: 97, ghatEndKm: 157,
      via: ["Jog Falls View Point, Kargal, Karnataka"]
    },
    "smg-bk-1": {
      id: "smg-bk-1", title: "Goa (Candolim) → Jog Falls → Shivamogga", dir: "back", from: "Candolim Beach Road, Candolim, Goa", to: "Shivamogga, Karnataka",
      km: 342, driveH: 7.25, defaultDep: 6.5, startSoc: "Leave at ~100%", nightKey: "shimoga", departArea: "North Goa (Candolim / Calangute / Anjuna)",
      summary: "Leave early at 100%. Lunch and charge to ~85% at Hotel Pumerai, Honnavar. Visit Jog Falls midday, then top up at The Fern before finishing in Shivamogga.",
      summaryNonEv: "Leave early down NH66, stop for lunch at Hotel Pumerai in Honnavar, visit Jog Falls midday, and finish in Shivamogga via the Gersoppa ghat.",
      gap: "Charge well at Honnavar or Ankola before climbing the narrow Gersoppa ghat.",
      ghatStartKm: 185, ghatEndKm: 245,
      via: ["Jog Falls View Point, Kargal, Karnataka"]
    },
    "smg-bk-2": {
      id: "smg-bk-2", title: "Shivamogga → Bengaluru", dir: "back", from: "Shivamogga, Karnataka", to: "Bengaluru",
      km: 306, driveH: 5.75, defaultDep: 10, startSoc: "Top up to ~100% in Shivamogga", nightKey: null,
      summary: "Morning option: Sakrebyle elephant camp (8:30–11 am). Top up to 100% in Shivamogga; from full you reach Bengaluru at ~25%, with KTC as a meal buffer.",
      summaryNonEv: "Morning option: Sakrebyle elephant camp (8:30–11 am), then an easy drive back to Bengaluru with a lunch stop at KTC Hotel.",
      gap: "",
      via: []
    },
    "bhd-go-1": {
      id: "bhd-go-1", title: "Bengaluru → River Tern Lodge (Bhadra)", dir: "go", from: "Bengaluru", to: "The River Tern Lodge, Jungle Lodges, Bhadra",
      km: 286, driveH: 5.25, defaultDep: 7, startSoc: "Leave at ~100%", nightKey: "bhadra",
      summary: "Easy 5¼ h direct drive to make lunch and the afternoon safari. Top up at KTC Hotel (km 138, the last working fast stop on this direct route) — the lodge has no charger listed, so ask for a 15A socket overnight and top up in Shivamogga on Day 2.",
      summaryNonEv: "Easy 5¼ h direct drive to make lunch and the afternoon safari at River Tern Lodge. KTC Hotel (km 138) is a handy breakfast stop along the way.",
      gap: "River Tern Lodge has no charger listed — ask for a 15A socket overnight.",
      via: []
    },
    "bhd-go-2": {
      id: "bhd-go-2", title: "River Tern Lodge → Goa (Benaulim, ≈391 km)", dir: "go", from: "The River Tern Lodge, Jungle Lodges, Bhadra", to: "Benaulim, Goa",
      km: 391, driveH: 8.5, defaultDep: 10.5, startSoc: "15A overnight (top up in Shivamogga)", nightKey: "goa", arrivalArea: "South Goa (Colva / Benaulim / Majorda)",
      summary: "Morning safari and kayaking first, then a longer ≈8½ h drive (≈391 km approx. — South/North Goa endpoints vary). Top up to full in Shivamogga (km ~38) before crossing the Devimane ghat and heading up NH66.",
      summaryNonEv: "Morning safari and kayaking first, then a longer ≈8½ h drive (≈391 km approx. — South/North Goa endpoints vary) via Shivamogga, Sirsi, the Devimane ghat, and NH66.",
      gap: "Shivamogga → Ankola (≈225 km): only slow 30 kW chargers at Sirsi. Leave Shivamogga at 95% or more.",
      ghatStartKm: 175, ghatEndKm: 235,
      via: ["Sirsi, Karnataka"]
    },
    "bhd-bk-1": {
      id: "bhd-bk-1", title: "North Goa (Candolim) → River Tern Lodge (≈391 km)", dir: "back", from: "Candolim Beach Road, Candolim, Goa", to: "The River Tern Lodge, Jungle Lodges, Bhadra",
      km: 391, driveH: 8.5, defaultDep: 5, startSoc: "Leave at ~100%", nightKey: "bhadra", departArea: "North Goa (Candolim / Calangute / Anjuna)",
      summary: "Long day (≈391 km approx. — South/North Goa endpoints vary): leave by 5 am at 100% to make the 3:30 pm safari. Breakfast + charge at Ankola, top up again at Shivamogga.",
      summaryNonEv: "Long day (≈391 km approx. — South/North Goa endpoints vary): leave early (~5 am) to make the 3:30 pm safari. Stop for breakfast around Ankola and a quick break near Shivamogga.",
      gap: "Ankola → Shivamogga (≈225 km): only slow 30 kW chargers at Sirsi. Leave Ankola at 95%+.",
      ghatStartKm: 155, ghatEndKm: 215,
      via: ["Sirsi, Karnataka"]
    },
    "bhd-bk-2": {
      id: "bhd-bk-2", title: "River Tern Lodge → Bengaluru", dir: "back", from: "The River Tern Lodge, Jungle Lodges, Bhadra", to: "Bengaluru",
      km: 286, driveH: 5.25, defaultDep: 10.5, startSoc: "15A overnight (KTC backup)", nightKey: null,
      summary: "Morning safari and breakfast, checkout 10:30 am, easy drive back via KTC Hotel. Tumakuru has 30+ chargers if you need extra.",
      summaryNonEv: "Morning safari and breakfast, checkout 10:30 am, and an easy 5¼ h drive back to Bengaluru via KTC Hotel and Tumakuru.",
      gap: "",
      via: []
    },
    "cst-go-1": {
      id: "cst-go-1", title: "Bengaluru → Shivamogga → Jog Falls → Murudeshwar", dir: "go", from: "Bengaluru", to: "Murudeshwar, Karnataka",
      km: 483, driveH: 10, defaultDep: 6, startSoc: "Leave at ~100%", nightKey: "coast",
      summary: "Long day (~10 h, ≈480–483 km). Charge to 90%+ in Shivamogga before crossing the Gersoppa ghat to Honnavar and Murudeshwar. Charger positions past Shivamogga are approximate (aligned with the Shivamogga–Jog Falls route).",
      summaryNonEv: "Long day (~10 h, ≈480–483 km). Good roads to Shivamogga, then the narrow Gersoppa ghat past Jog Falls down to Honnavar and Murudeshwar.",
      gap: "Shivamogga → Honnavar (≈160 km, Gersoppa ghat): no fast charger with recent reports. Leave Shivamogga at 90%+.",
      ghatStartKm: 392, ghatEndKm: 445,
      via: ["Jog Falls View Point, Kargal, Karnataka"]
    },
    "cst-go-2": {
      id: "cst-go-2", title: "Murudeshwar → Gokarna → Goa (Candolim)", dir: "go", from: "Murudeshwar, Karnataka", to: "Candolim Beach Road, Candolim, Goa",
      km: 220, driveH: 5, defaultDep: 8.5, startSoc: "Leave near ~80%+", nightKey: "goa", arrivalArea: "North Goa (Candolim / Calangute / Anjuna)",
      summary: "Relaxed coastal drive (~200 km to South Goa, ~220 km to Candolim). Honnavar's Hotel Pumerai is checked working.",
      summaryNonEv: "Relaxed coastal drive along NH66 (~200 km to South Goa, ~220 km to Candolim) with optional stops at Gokarna and Karwar.",
      gap: "Do not count on Ankola (Jio-bp) or Karwar (Sterling) — both closed/under repair.",
      via: ["Gokarna, Karnataka"]
    },
    "cst-bk-1": {
      id: "cst-bk-1", title: "North Goa (Candolim) → Gokarna → Murudeshwar", dir: "back", from: "Candolim Beach Road, Candolim, Goa", to: "Murudeshwar, Karnataka",
      km: 220, driveH: 5, defaultDep: 10, startSoc: "Leave at ~90%+", nightKey: "coast", departArea: "North Goa (Candolim / Calangute / Anjuna)",
      summary: "Leave Candolim at 90%+; reach Honnavar around 45% and charge to 90% there so the next morning starts near 80%. Ask your Murudeshwar hotel for a 15A socket.",
      summaryNonEv: "Relaxed coastal drive down NH66 (~220 km, ~5 h). Stop for lunch in Honnavar or Ankola and reach Murudeshwar temple by sunset.",
      gap: "Do not count on Ankola (Jio-bp) or Karwar (Sterling) — both closed/under repair.",
      via: ["Gokarna, Karnataka"]
    },
    "cst-bk-2": {
      id: "cst-bk-2", title: "Murudeshwar → Bengaluru", dir: "back", from: "Murudeshwar, Karnataka", to: "Bengaluru",
      km: 483, driveH: 10, defaultDep: 6, startSoc: "Leave near ~80%", nightKey: null,
      summary: "Leave near 80%: reach Shivamogga around 30%, charge to 90%, then top up at KTC Hotel. Long ~10 h day with the Gersoppa ghat.",
      summaryNonEv: "Long ~10 h return day over the narrow Gersoppa ghat past Jog Falls. Plan lunch around Shivamogga and a tea break at KTC Hotel.",
      gap: "Honnavar → Shivamogga (≈160 km, Gersoppa ghat): no fast charger with recent reports.",
      ghatStartKm: 38, ghatEndKm: 91,
      via: ["Jog Falls, Karnataka"]
    },
    "in-goa": {
      id: "in-goa", title: "Inside Goa · South Goa ↔ North Goa", dir: "goa", from: "Margao area, South Goa", to: "Calangute area, North Goa",
      km: 45, driveH: 1.5, defaultDep: 10, startSoc: "Any charge (45 km hop)", nightKey: "goa",
      summary: "Short ~45 km hop between South Goa (Margao area) and North Goa (Calangute area); km markers are approximate. Use these stations if your stay only has a slow wall socket.",
      summaryNonEv: "Short ~45 km hop between South and North Goa.",
      gap: "",
      via: []
    }
  },

  /* status: "working" | "doubtful" | "closed" (closed cannot be selected) */
  chargers: [
    {
      id: "srsh", name: "Statiq, S R S H Fuels, Halenijagallu (NH48)", q: "S R S H Fuels Station, Halenijagallu, Karnataka",
      kw: 120, isAC: false, network: "Statiq", app: "Statiq", food: "No restaurant listed", washroom: false,
      status: "working", checkedDate: "2026-12", checkedSource: "Statiq", note: "4.8★ on Statiq (71 ratings).",
      legs: [
        { legId: "dir-go-1", km: 56 }, { legId: "dir-bk-1", km: 540 },
        { legId: "smg-go-1", km: 56 }, { legId: "smg-bk-2", km: 250 },
        { legId: "bhd-go-1", km: 56 }, { legId: "bhd-bk-2", km: 230 },
        { legId: "cst-go-1", km: 56 }, { legId: "cst-bk-2", km: 427 }
      ]
    },
    {
      id: "nanj", name: "Charge_in & Zeon, Hotel Sri Nanjundeshwara, Tumakuru (NH48)", q: "Hotel Sri Nanjundeshwara, Kyathasandra, Tumakuru, Karnataka",
      kw: 180, isAC: false, network: "Mahindra Charge_in / Zeon", app: "Mahindra Me4U / Zeon", food: "Veg restaurant", washroom: true,
      status: "working", checkedDate: "2026-07", checkedSource: "driver report", note: "180 kW ×2 plus a 24 kW Zeon unit.",
      legs: [
        { legId: "dir-go-1", km: 70 }, { legId: "dir-bk-1", km: 526 },
        { legId: "hmp-go-1", km: 70 }, { legId: "hmp-bk-2", km: 278 },
        { legId: "gok-go-1", km: 70 }, { legId: "gok-bk-2", km: 424 },
        { legId: "dan-go-1", km: 70 }, { legId: "dan-bk-2", km: 409 },
        { legId: "smg-go-1", km: 70 }, { legId: "smg-bk-2", km: 236 },
        { legId: "bhd-go-1", km: 70 }, { legId: "bhd-bk-2", km: 216 },
        { legId: "cst-go-1", km: 70 }, { legId: "cst-bk-2", km: 413 }
      ]
    },
    {
      id: "tum", name: "Tata Power, Swathi Delicacy, Tumakuru", q: "Swathi Delicacy, Tumakuru, Karnataka",
      kw: 25, isAC: false, network: "Tata Power", app: "Tata Power EZ Charge", food: "Breakfast restaurant", washroom: true,
      status: "doubtful", checkedDate: null, checkedSource: "2026 EV guide", note: "Slow 25 kW breakfast stop; no dated PlugShare check-in.",
      legs: [
        { legId: "dir-go-1", km: 70 }, { legId: "dir-bk-1", km: 526 },
        { legId: "smg-go-1", km: 70 }, { legId: "smg-bk-2", km: 236 },
        { legId: "bhd-go-1", km: 70 }, { legId: "bhd-bk-2", km: 216 },
        { legId: "cst-go-1", km: 70 }, { legId: "cst-bk-2", km: 413 }
      ]
    },
    {
      id: "a2b", name: "Zeon × TATA.ev, A2B, Sira (NH48)", q: "A2B Adyar Ananda Bhavan, Tavarekere, Sira, Karnataka",
      kw: 240, isAC: false, network: "Zeon × TATA.ev", app: "Zeon", food: "A2B veg restaurant", washroom: true,
      status: "doubtful", checkedDate: null, checkedSource: "Listing only", note: "240 + 180 kW, 4 CCS2 guns; no check-ins found yet.",
      legs: [
        { legId: "dir-go-1", km: 108 }, { legId: "dir-bk-1", km: 488 },
        { legId: "hmp-go-1", km: 108 }, { legId: "hmp-bk-2", km: 240 },
        { legId: "gok-go-1", km: 108 }, { legId: "gok-bk-2", km: 386 },
        { legId: "dan-go-1", km: 108 }, { legId: "dan-bk-2", km: 371 }
      ]
    },
    {
      id: "naivedya", name: "Charge_in, Hotel Naivedya Veg, Sira (NH48)", q: "Hotel Naivedya Veg, Sira, Karnataka",
      kw: 180, isAC: false, network: "Mahindra Charge_in", app: "Mahindra Me4U / Statiq", food: "Naivedya veg restaurant", washroom: true,
      status: "working", checkedDate: "2026-12", checkedSource: "Statiq", note: "180 kW ×2; 4.8★ on Statiq (334 ratings).",
      legs: [
        { legId: "dir-go-1", km: 110 }, { legId: "dir-bk-1", km: 486 },
        { legId: "hmp-go-1", km: 110 }, { legId: "hmp-bk-2", km: 238 },
        { legId: "gok-go-1", km: 110 }, { legId: "gok-bk-2", km: 384 },
        { legId: "dan-go-1", km: 110 }, { legId: "dan-bk-2", km: 369 }
      ]
    },
    {
      id: "sira", name: "Paakashala, Sira", q: "Paakashala, Sira, Karnataka",
      kw: 60, isAC: false, network: "Zeon / Tata Power", app: "Zeon / Tata Power EZ Charge", food: "Paakashala veg restaurant", washroom: true,
      status: "doubtful", checkedDate: null, checkedSource: "2026 EV guide", note: "No dated PlugShare check-in.",
      legs: [
        { legId: "dir-go-1", km: 120 }, { legId: "dir-bk-1", km: 476 },
        { legId: "hmp-go-1", km: 120 }, { legId: "hmp-bk-2", km: 228 },
        { legId: "gok-go-1", km: 120 }, { legId: "gok-bk-2", km: 374 },
        { legId: "dan-go-1", km: 120 }, { legId: "dan-bk-2", km: 359 }
      ]
    },
    {
      id: "aroma", name: "Hotel Aroma Veg, Javagondanahalli (Hiriyur, NH48)", q: "13.8392,76.7392",
      kw: 180, isAC: false, network: "Statiq × TATA.ev", app: "Statiq", food: "Veg restaurant & café", washroom: true,
      status: "working", checkedDate: "2026-12-13", checkedSource: "Statiq", note: "2 CCS2 guns at 180 kW, ₹22/kWh, open 24h; second unit has 2×120 kW. 4.7★ (4,847 Statiq ratings).",
      legs: [
        { legId: "dir-go-1", km: 165, planned: true, stopType: "meal", legNote: "Breakfast + charge" },
        { legId: "dir-bk-1", km: 431, planned: true, stopType: "meal", legNote: "Lunch + charge" },
        { legId: "hmp-go-1", km: 165, planned: true, stopType: "meal", legNote: "Breakfast · 60% → 90%" },
        { legId: "hmp-bk-2", km: 183, planned: true, stopType: "meal", legNote: "Lunch + charge" },
        { legId: "gok-go-1", km: 165, planned: true, stopType: "meal", legNote: "Breakfast + charge" },
        { legId: "gok-bk-2", km: 329, planned: true, stopType: "topup", legNote: "Tea + top-up" },
        { legId: "dan-go-1", km: 165, planned: true, stopType: "meal", legNote: "Breakfast + charge" },
        { legId: "dan-bk-2", km: 314, planned: true, stopType: "meal", legNote: "Lunch + charge" }
      ]
    },
    {
      id: "aromaJbp", name: "Jio-bp Pulse, Hotel Aroma (Hiriyur)", q: "13.8392,76.7392",
      kw: 60, kwApprox: true, isAC: false, network: "Jio-bp Pulse", app: "Jio-bp pulse", food: "Hotel Aroma, same stop", washroom: true,
      status: "working", checkedDate: "2026-11-07", checkedSource: "driver report", note: "Working backup right at the Aroma stop.",
      legs: [
        { legId: "dir-go-1", km: 165, legNote: "Same stop" }, { legId: "dir-bk-1", km: 431, legNote: "Same stop" },
        { legId: "hmp-go-1", km: 165, legNote: "Same stop" }, { legId: "hmp-bk-2", km: 183, legNote: "Same stop" },
        { legId: "gok-go-1", km: 165, legNote: "Same stop" }, { legId: "gok-bk-2", km: 329, legNote: "Same stop" },
        { legId: "dan-go-1", km: 165, legNote: "Same stop" }, { legId: "dan-bk-2", km: 314, legNote: "Same stop" }
      ]
    },
    {
      id: "aromaCz", name: "ChargeZone, near Ashirwad Grand (Hiriyur)", q: "Ashirwad Grand, Hiriyur, Karnataka",
      kw: 60, isAC: false, network: "ChargeZone", app: "ChargeZone", food: "Ashirwad Grand / Aroma next door", washroom: true,
      status: "doubtful", checkedDate: null, checkedSource: "Google listing", note: "4.4★ on Google; also a 30 kW ChargeZone unit at Aroma.",
      legs: [
        { legId: "dir-go-1", km: 166 }, { legId: "dir-bk-1", km: 430 },
        { legId: "hmp-go-1", km: 166 }, { legId: "hmp-bk-2", km: 182 },
        { legId: "gok-go-1", km: 166 }, { legId: "gok-bk-2", km: 328 },
        { legId: "dan-go-1", km: 166 }, { legId: "dan-bk-2", km: 313 }
      ]
    },
    {
      id: "ctd", name: "Zeon, Mysore Cafe, Chitradurga", q: "Mysore Cafe, Chitradurga, Karnataka",
      kw: 50, isAC: false, network: "Zeon", app: "Zeon", food: "Restaurant (benne dosa)", washroom: true,
      status: "doubtful", checkedDate: null, checkedSource: "2026 EV guide", note: "Listed in EV guide & owner blog; no dated PlugShare check-in.",
      legs: [
        { legId: "dir-go-1", km: 200 }, { legId: "dir-bk-1", km: 396 },
        { legId: "hmp-go-1", km: 200 }, { legId: "hmp-bk-2", km: 148 },
        { legId: "gok-go-1", km: 200 }, { legId: "gok-bk-2", km: 294 },
        { legId: "dan-go-1", km: 200 }, { legId: "dan-bk-2", km: 279 }
      ]
    },
    {
      id: "kyzeon", name: "Zeon, Hotel Guruprasad Veg, Kyadigere (Chitradurga)", q: "Hotel Guruprasad Veg, Kyadigere, Chitradurga, Karnataka",
      kw: 120, isAC: false, network: "Zeon", app: "Zeon", food: "Veg restaurant", washroom: true,
      status: "doubtful", checkedDate: null, checkedSource: "Listing only", note: "120 kW, 4 guns; no check-ins found yet.",
      legs: [
        { legId: "dir-go-1", km: 205 }, { legId: "dir-bk-1", km: 391 },
        { legId: "hmp-go-1", km: 205 }, { legId: "hmp-bk-2", km: 143 },
        { legId: "gok-go-1", km: 205 }, { legId: "gok-bk-2", km: 289 },
        { legId: "dan-go-1", km: 205 }, { legId: "dan-bk-2", km: 274 }
      ]
    },
    {
      id: "kychin", name: "Charge_in, Kyadigere (Chitradurga, NH48)", q: "Charge_iN Kyadigere, NH48, Chitradurga, Karnataka",
      kw: 180, isAC: false, network: "Mahindra Charge_in", app: "Mahindra Me4U", food: "No restaurant listed", washroom: false,
      status: "doubtful", checkedDate: null, checkedSource: "Mahindra station list", note: "On Mahindra station list; no check-ins found.",
      legs: [
        { legId: "dir-go-1", km: 206 }, { legId: "dir-bk-1", km: 390 },
        { legId: "hmp-go-1", km: 206 }, { legId: "hmp-bk-2", km: 142 },
        { legId: "gok-go-1", km: 206 }, { legId: "gok-bk-2", km: 288 },
        { legId: "dan-go-1", km: 206 }, { legId: "dan-bk-2", km: 273 }
      ]
    },
    {
      id: "raastha", name: "Raastha Resto Bar, Shamanur (Davanagere, NH48)", q: "Raastha Resto Bar, Shamanur, Davanagere, Karnataka",
      kw: 240, isAC: false, network: "ChargeZone", app: "ChargeZone / Statiq", food: "Restaurant and bar", washroom: true,
      status: "working", checkedDate: "2026-12-28", checkedSource: "Statiq", note: "240 + 120 kW; 4.5★ on Statiq (123 ratings). Check live before committing; Ranebennur ~35 km away is fallback.",
      legs: [
        { legId: "dir-go-1", km: 250, planned: true, stopType: "topup", legNote: "Short top-up · keeps the run to Hubballi under ~165 km" },
        { legId: "dir-bk-1", km: 346, planned: true, stopType: "topup", legNote: "Short top-up · keeps the run from Hubballi under ~165 km" },
        { legId: "gok-go-1", km: 250, planned: true, stopType: "meal", legNote: "Lunch · charge to 90%+" },
        { legId: "gok-bk-2", km: 244, planned: true, stopType: "meal", legNote: "Lunch + charge" },
        { legId: "dan-go-1", km: 250, planned: true, stopType: "topup", legNote: "Short top-up · keeps the run to Hubballi under ~165 km" },
        { legId: "dan-bk-2", km: 229, planned: true, stopType: "topup", legNote: "Short top-up · keeps the run from Hubballi under ~165 km" }
      ]
    },
    {
      id: "kahaani", name: "ChargeZone, Kahaani The Food Journey, Davanagere (NH48)", q: "Kahaani The Food Journey, NH48 bypass, Davanagere, Karnataka",
      kw: 240, isAC: false, network: "ChargeZone", app: "ChargeZone / Statiq", food: "Kahaani restaurant", washroom: true,
      status: "working", checkedDate: null, checkedSource: "Statiq", note: "240 + 120 kW on NH48 bypass; 4.5★ on Statiq (111 ratings).",
      legs: [
        { legId: "dir-go-1", km: 252 }, { legId: "dir-bk-1", km: 344 },
        { legId: "gok-go-1", km: 252 }, { legId: "gok-bk-2", km: 242 },
        { legId: "dan-go-1", km: 252 }, { legId: "dan-bk-2", km: 227 }
      ]
    },
    {
      id: "rnbJbp", name: "Jio-bp, Ranebennur", q: "Jio-bp, Ranebennur, Karnataka",
      kw: 60, isAC: false, network: "Jio-bp Pulse", app: "Jio-bp pulse", food: "Fuel station café", washroom: true,
      status: "doubtful", checkedDate: null, checkedSource: "2026 EV guide", note: "No dated PlugShare check-in.",
      legs: [
        { legId: "dir-go-1", km: 285 }, { legId: "dir-bk-1", km: 311 },
        { legId: "gok-go-1", km: 285, legNote: "Last 60 kW before ghat" }, { legId: "gok-bk-2", km: 209 },
        { legId: "dan-go-1", km: 285 }, { legId: "dan-bk-2", km: 194 }
      ]
    },
    {
      id: "hpShira", name: "HP e-Charge, NH67 Shiraguppi (near Hubballi)", q: "15.36216,75.28720",
      kw: 60, isAC: false, network: "HP e-Charge", app: "HP e-Charge / ionage", food: "Fuel station snacks", washroom: false,
      status: "working", checkedDate: "2026-08-02", checkedSource: "PlugShare", note: "Verified working at 60 kW on PlugShare. Sits on NH67 east of Hubballi — on the Hampi route, off-route from NH48.",
      legs: [
        { legId: "hmp-go-2", km: 135 }, { legId: "hmp-go-2-alt", km: 135 }, { legId: "hmp-bk-1", km: 200 }
      ]
    },
    {
      id: "shellp", name: "Shell Recharge, Pale, Hubballi (NH48)", q: "Shell petrol pump, Pale, Hubballi, Karnataka",
      kw: 240, isAC: false, network: "Shell Recharge", app: "Shell Recharge / Statiq", food: "Café", washroom: true,
      status: "working", checkedDate: "2026-12", checkedSource: "Statiq", note: "4.8★ on Statiq (97 ratings).",
      legs: [
        { legId: "dir-go-1", km: 404 }, { legId: "dir-bk-1", km: 192 },
        { legId: "dan-go-1", km: 404 }, { legId: "dan-bk-2", km: 75 }
      ]
    },
    {
      id: "hub2", name: "Zeon, Ganesh Hotel, Hubballi", q: "Ganesh Hotel, Hubballi, Karnataka",
      kw: 50, isAC: false, network: "Zeon", app: "Zeon", food: "North Karnataka meals", washroom: true,
      status: "doubtful", checkedDate: null, checkedSource: "2026 EV guide", note: "No dated PlugShare check-in.",
      legs: [
        { legId: "dir-go-1", km: 410 }, { legId: "dir-bk-1", km: 186 },
        { legId: "hmp-go-2", km: 149 }, { legId: "hmp-bk-1", km: 186 },
        { legId: "dan-go-1", km: 410 }, { legId: "dan-bk-2", km: 71 }
      ]
    },
    {
      id: "sai", name: "Sai Ganesh Restaurant, NH48 Adargunchi (Hubballi)", q: "Sai Ganesh Restaurant, NH Service Road, Adargunchi, Hubballi, Karnataka",
      kw: 150, isAC: false, network: "Statiq × Hyundai / ChargeZone", app: "Statiq / ChargeZone", food: "Sai Ganesh restaurant", washroom: true,
      status: "working", checkedDate: "2026-12-02", checkedSource: "PlugShare", note: "Open 24/7; 98 PlugShare check-ins, 4.7★ Statiq. ~90 kW/gun reported Oct 2026 (₹25/kWh) plus ChargeZone 150/60/30 kW.",
      legs: [
        { legId: "dir-go-1", km: 411, planned: true, stopType: "meal", legNote: "Lunch · charge to 95%+" },
        { legId: "dir-bk-1", km: 185, planned: true, stopType: "meal", legNote: "Breakfast + top-up" },
        { legId: "hmp-go-2", km: 150, planned: true, stopType: "meal", legNote: "Lunch · 50% → 95%" },
        { legId: "hmp-go-2-alt", km: 150, planned: true, stopType: "meal", legNote: "Lunch · charge to 100%" },
        { legId: "hmp-bk-1", km: 185, planned: true, stopType: "meal", legNote: "Early lunch + charge" },
        { legId: "dan-go-1", km: 409, planned: true, stopType: "meal", legNote: "Lunch · charge to 90%+" },
        { legId: "dan-bk-2", km: 70, planned: true, stopType: "meal", legNote: "Brunch + charge" }
      ]
    },
    {
      id: "glida", name: "GLIDA, Hotel Hill View, Hubballi (NH67)", q: "GLIDA Hotel Hill View Charging Station, Hubballi, Karnataka",
      kw: 120, isAC: false, network: "GLIDA", app: "GLIDA / Statiq", food: "Hotel Hill View restaurant", washroom: true,
      status: "doubtful", checkedDate: "2026-09", checkedSource: "App readings", note: "2 guns; no driver reports. Verify exact pin inside the app.",
      legs: [{ legId: "dan-go-1", km: 412 }, { legId: "dan-bk-2", km: 67 }]
    },
    {
      id: "mishra", name: "Big Mishra Pedha, Hubballi–Dharwad road", q: "15.3944,75.0085",
      kw: 120, isAC: false, network: "Statiq", app: "Statiq", food: "Sweets & snacks", washroom: false,
      status: "doubtful", checkedDate: null, checkedSource: "Listing conflict (Statiq vs other)", note: "Statiq lists 120/240 kW; another listing says 30 kW.",
      legs: [
        { legId: "dir-go-1", km: 426 }, { legId: "dir-bk-1", km: 170 },
        { legId: "hmp-go-2", km: 165 }, { legId: "hmp-bk-1", km: 170 }
      ]
    },
    {
      id: "mugad", name: "Charge_in, Highway Tadka, Mugad (Dharwad–Goa road)", q: "Highway Tadka, Goa Road, Mugad, Dharwad, Karnataka",
      kw: 180, isAC: false, network: "Mahindra Charge_in", app: "Mahindra Me4U / Statiq", food: "Highway Tadka restaurant", washroom: true,
      status: "working", checkedDate: null, checkedSource: "Statiq", note: "180 kW ×2; 4.7★ on Statiq (108 ratings).",
      legs: [
        { legId: "dir-go-1", km: 436 }, { legId: "dir-bk-1", km: 160 },
        { legId: "hmp-go-2", km: 175 }, { legId: "hmp-bk-1", km: 160 }
      ]
    },
    {
      id: "swad", name: "Statiq, Swadisht Family Restaurant, Ramnagar (Anmod road)", q: "Swadisht Family Restaurant, NH748, Ramnagar, Joida, Karnataka 581453",
      kw: 240, isAC: false, network: "Statiq", app: "Statiq", food: "Swadisht family restaurant", washroom: true,
      status: "doubtful", checkedDate: null, checkedSource: "Statiq listing (no dated report)", note: "240 + 120 kW; 4.6★ (675 Statiq ratings). Check live before relying on it.",
      legs: [
        { legId: "dir-go-1", km: 486, legNote: "Check live before ghat" },
        { legId: "dir-bk-1", km: 110, legNote: "Check live after ghat" },
        { legId: "hmp-go-2", km: 225, legNote: "Check live before ghat" },
        { legId: "hmp-bk-1", km: 110, legNote: "Check live after ghat" },
        { legId: "dan-go-2", km: 29, legNote: "Top-up if needed" },
        { legId: "dan-bk-1", km: 110, legNote: "Only if needed" }
      ]
    },
    {
      id: "haliyal", name: "BPCL, Basarikatti Petroleum, Haliyal", q: "Basarikatti Petroleum BPCL, Haliyal, Karnataka",
      kw: 30, isAC: false, network: "BPCL HelloBPCL", app: "Statiq / HelloBPCL", food: "No restaurant listed", washroom: false,
      status: "closed", checkedDate: null, checkedSource: "Statiq status", note: "CLOSED / FAULTED — single gun faulted; driver reviews report dropped sessions.",
      legs: [{ legId: "dan-go-1", km: 454 }, { legId: "dan-bk-2", km: 25 }]
    },
    {
      id: "dandac", name: "HPCL, Ambewadi Road, Dandeli (AC)", q: "HPCL petrol pump, Ambewadi Road, Dandeli, Karnataka",
      kw: 7, isAC: true, network: "HPCL", app: "HPCL", food: "No restaurant listed", washroom: false,
      status: "doubtful", checkedDate: null, checkedSource: "Listing only", note: "7 kW AC (Type 2) only — slow overnight use.",
      legs: [
        { legId: "dan-go-1", km: 477, legNote: "7 kW AC overnight" },
        { legId: "dan-go-2", km: 2, legNote: "7 kW AC overnight" },
        { legId: "dan-bk-1", km: 137, legNote: "7 kW AC overnight" }
      ]
    },
    {
      id: "hulik", name: "Statiq, Hotel Anand Vihar, Hulikere (NH50)", q: "Hotel Anand Vihar, Hulikere, Karnataka",
      kw: 60, isAC: false, network: "Statiq", app: "Statiq", food: "Hotel restaurant", washroom: true,
      status: "doubtful", checkedDate: "2026-09-25", checkedSource: "Statiq readings", note: "Free in 66% of Statiq readings (18–25 Sep 2026).",
      legs: [{ legId: "hmp-go-1", km: 250 }, { legId: "hmp-bk-2", km: 100 }]
    },
    {
      id: "kudlg", name: "Sri Panchamuki fuels, Kudligi (NH50)", q: "Sri Panchamuki fuel station, Kudligi, Karnataka",
      kw: 60, isAC: false, network: "Statiq", app: "Statiq", food: "No restaurant listed", washroom: false,
      status: "doubtful", checkedDate: "2026-09-18", checkedSource: "Statiq", note: "Showed unavailable 18 Sep 2026; check live before stopping.",
      legs: [{ legId: "hmp-go-1", km: 272 }, { legId: "hmp-bk-2", km: 76 }]
    },
    {
      id: "maitri", name: "Zeon × TATA.ev, Maitri Heritage, Haravanahalli (NH50)", q: "15.09169,76.35436",
      kw: 120, isAC: false, network: "Zeon × TATA.ev", app: "Zeon", food: "Restaurant, café & play area", washroom: true,
      status: "doubtful", checkedDate: null, checkedSource: "VoltRoute listing", note: "4 CCS2 guns, open 24h, ~20 km south of Hosapete; no PlugShare check-ins yet.",
      legs: [{ legId: "hmp-go-1", km: 315, legNote: "20 km before Hosapete" }, { legId: "hmp-bk-2", km: 33 }]
    },
    {
      id: "anika", name: "Anika Hyundai, Hosapete", q: "15.25658,76.41839",
      kw: 120, isAC: false, network: "ChargeZone / Statiq", app: "ChargeZone / Statiq", food: "None at showroom; eat in Hosapete", washroom: false,
      status: "working", checkedDate: "2026-10-22", checkedSource: "PlugShare", note: "Park outside gate. Drops to 30 kW when shared; showroom chargers may be switched off on Sundays.",
      legs: [
        { legId: "hmp-go-1", km: 335, planned: true, stopType: "topup", legNote: "Top-up; lunch in Hampi" },
        { legId: "hmp-go-2", km: 13, legNote: "Top-up if needed" },
        { legId: "hmp-go-2-alt", km: 13, legNote: "Top-up if needed" },
        { legId: "hmp-bk-1", km: 322, planned: true, stopType: "topup", legNote: "Top-up before Hampi" },
        { legId: "hmp-bk-2", km: 13, legNote: "Top-up if needed" }
      ]
    },
    {
      id: "hsp", name: "ChargeZone, Ballari Road, Hosapete", q: "ChargeZone, Ballari Road, Hosapete, Karnataka",
      kw: null, isAC: false, network: "ChargeZone", app: "ChargeZone", food: "Eat in Hosapete", washroom: false,
      status: "doubtful", checkedDate: null, checkedSource: "Operator site", note: "DC charger; kW not specified.",
      legs: [{ legId: "hmp-go-1", km: 336 }, { legId: "hmp-go-2", km: 14 }, { legId: "hmp-bk-1", km: 321 }]
    },
    {
      id: "hsp2", name: "Hotel Poorvi Residency, Hosapete", q: "Hotel Poorvi Residency, Hosapete, Karnataka",
      kw: null, isAC: false, network: "Directory listing", app: "Check on PlugShare", food: "Hotel restaurant", washroom: true,
      status: "doubtful", checkedDate: null, checkedSource: "Directory listing", note: "DC charger; kW not specified.",
      legs: [{ legId: "hmp-go-1", km: 337 }, { legId: "hmp-go-2", km: 15 }, { legId: "hmp-bk-1", km: 320 }]
    },
    {
      id: "evb", name: "Evolve Back, Kamalapura (Hampi)", q: "Evolve Back, Kamalapura, Hampi, Karnataka",
      kw: 24, isAC: false, network: "Zeon / Sunfuel", app: "Zeon / Statiq", food: "Resort dining", washroom: true,
      status: "doubtful", checkedDate: null, checkedSource: "Listing only", note: "24 kW DC + 7.4 kW AC; slow, best for overnight.",
      legs: [
        { legId: "hmp-go-1", km: 345, offKm: 5, legNote: "Slow / overnight" },
        { legId: "hmp-go-2", km: 3, offKm: 5, legNote: "Slow / overnight" },
        { legId: "hmp-go-2-alt", km: 3, offKm: 5, legNote: "Slow / overnight" },
        { legId: "hmp-bk-1", km: 333, offKm: 5, legNote: "Slow / overnight" },
        { legId: "hmp-bk-2", km: 3, offKm: 5, legNote: "Slow / overnight" }
      ]
    },
    {
      id: "yellTp", name: "Tata Power, TSS Super Market, Yellapur", q: "TSS Super Market, Yellapur, Karnataka",
      kw: 25, isAC: false, network: "Tata Power", app: "Tata Power EZ Charge", food: "Supermarket; eat in town", washroom: false,
      status: "doubtful", checkedDate: null, checkedSource: "Listing only", note: "Slow 25 kW backup; no recent check-ins.",
      legs: [{ legId: "hmp-go-2-alt", km: 240, legNote: "Slow 25 kW" }]
    },
    {
      id: "chandrika", name: "Hotel Chandrika, Ankola (highway)", q: "14.660529,74.312686",
      kw: null, isAC: false, network: "VidyutYatraa", app: "see the listing on PlugShare", food: "Pure veg restaurant (4.6★)", washroom: true,
      status: "working", checkedDate: "2026-11-06", checkedSource: "driver report", note: "Main working stop near Ankola (not rechecked 13 Dec). Power (kW) unlisted — check PlugShare for kW and start/payment method, and leave extra time.",
      legs: [
        { legId: "hmp-go-2-alt", km: 305, planned: true, stopType: "topup", legNote: "See listing on PlugShare" },
        { legId: "gok-go-2", km: 25, planned: true, stopType: "topup", legNote: "Working · see PlugShare" },
        { legId: "gok-bk-1", km: 130, planned: true, stopType: "meal", legNote: "Lunch + charge" },
        { legId: "smg-go-2", km: 202 }, { legId: "smg-bk-1", km: 140 },
        { legId: "bhd-go-2", km: 260, planned: true, stopType: "meal", legNote: "Late lunch / tea" },
        { legId: "bhd-bk-1", km: 130, planned: true, stopType: "meal", legNote: "Breakfast + charge" },
        { legId: "cst-go-2", km: 90 }, { legId: "cst-bk-1", km: 130 }
      ]
    },
    {
      id: "ankola", name: "Jio-bp, Hotel Ankola International, Ankola", q: "14.66663,74.3122",
      kw: 60, kwApprox: true, isAC: false, network: "Jio-bp Pulse", app: "Jio-bp pulse", food: "Hotel veg restaurant", washroom: true,
      status: "closed", checkedDate: "2026-12-13", checkedSource: "PlugShare & Open Charge Map", note: "CLOSED / UNDER REPAIR — PlugShare & Open Charge Map mark it down; last good charge 5 Apr 2026.",
      legs: [
        { legId: "hmp-go-2-alt", km: 305 }, { legId: "gok-go-2", km: 25 }, { legId: "gok-bk-1", km: 130 },
        { legId: "smg-go-2", km: 201 }, { legId: "smg-bk-1", km: 141 },
        { legId: "bhd-go-2", km: 261 }, { legId: "bhd-bk-1", km: 130 }
      ]
    },
    {
      id: "karwarSt", name: "ChargeZone, Sterling Karwar (Sadashivgad)", q: "Sterling Karwar, Sadashivgad, Karwar, Karnataka",
      kw: 180, isAC: false, network: "ChargeZone / Statiq", app: "ChargeZone / Statiq", food: "Resort restaurant", washroom: true,
      status: "closed", checkedDate: "2026-12", checkedSource: "PlugShare & Statiq", note: "CLOSED / UNDER REPAIR — PlugShare & Statiq both show unavailable (listed 60–180 kW).",
      legs: [
        { legId: "hmp-go-2-alt", km: 340 }, { legId: "gok-go-2", km: 50 }, { legId: "gok-bk-1", km: 105 },
        { legId: "smg-go-2", km: 237 }, { legId: "smg-bk-1", km: 105 }
      ]
    },
    {
      id: "polem", name: "HP pump, Polem (Goa border)", q: "14.91657,74.08077",
      kw: null, isAC: false, network: "chargeMOD", app: "chargeMOD", food: "Fuel station; WiFi", washroom: true,
      status: "working", checkedDate: "2026-09-23", checkedSource: "driver report", note: "Worked Sep 2026 (failed Dec 2025). The Statiq 60 kW unit at the same pump shows faulted.",
      legs: [
        { legId: "hmp-go-2-alt", km: 360 }, { legId: "gok-go-2", km: 70 }, { legId: "gok-bk-1", km: 85 },
        { legId: "smg-go-2", km: 247 }, { legId: "smg-bk-1", km: 95 },
        { legId: "bhd-go-2", km: 306 }, { legId: "bhd-bk-1", km: 85 },
        { legId: "cst-go-2", km: 135 }, { legId: "cst-bk-1", km: 85 }
      ]
    },
    {
      id: "karki", name: "ChargeZone, Shreekumar Residency, Karki (Honnavar)", q: "Shreekumar Residency, Karki, Honnavar, Karnataka",
      kw: 60, isAC: false, network: "ChargeZone", app: "ChargeZone", food: "Tea only (no restaurant)", washroom: true,
      status: "working", checkedDate: "2026-11-21", checkedSource: "Statiq", note: "4.6★ on Statiq (91 ratings), just north of Honnavar.",
      legs: [
        { legId: "smg-go-2", km: 164 }, { legId: "smg-bk-1", km: 178 },
        { legId: "cst-go-1", km: 445, offKm: 7, legNote: "≈7 km north of Honnavar (backup)" },
        { legId: "cst-go-2", km: 40 }, { legId: "cst-bk-1", km: 180 },
        { legId: "cst-bk-2", km: 38, offKm: 7, legNote: "≈7 km north of Honnavar (backup)" }
      ]
    },
    {
      id: "pumerai", name: "Zeon, Hotel Pumerai, NH66 Honnavar", q: "14.29041,74.44618",
      kw: 60, isAC: false, network: "Zeon", app: "Zeon", food: "Restaurant & café", washroom: true,
      status: "working", checkedDate: "2026-12-12", checkedSource: "driver report", note: "2 CCS2 guns, open 24/7, clean washrooms.",
      legs: [
        { legId: "smg-go-2", km: 157, planned: true, stopType: "meal", legNote: "Lunch · ≈60% → 85%" },
        { legId: "smg-bk-1", km: 185, planned: true, stopType: "meal", legNote: "Lunch · ≈55% → 85%" },
        { legId: "cst-go-1", km: 445 }, { legId: "cst-go-2", km: 35, planned: true, stopType: "topup", legNote: "Top-up before NH66" },
        { legId: "cst-bk-1", km: 185, planned: true, stopType: "meal", legNote: "Lunch · charge to 90%" },
        { legId: "cst-bk-2", km: 38 }
      ]
    },
    {
      id: "sagarClassic", name: "Zeon, Sagar Classic Restaurant, NH66 Honnavar", q: "Sagar Classic Restaurant and Bar, NH 66, Honnavar, Karnataka",
      kw: 120, isAC: false, network: "Zeon", app: "Zeon", food: "Sagar Classic restaurant", washroom: true,
      status: "doubtful", checkedDate: null, checkedSource: "Listing only", note: "2 CCS2 guns opposite LIC; no check-ins found.",
      legs: [
        { legId: "smg-go-2", km: 154 }, { legId: "smg-bk-1", km: 188 },
        { legId: "cst-go-1", km: 443 }, { legId: "cst-go-2", km: 33 },
        { legId: "cst-bk-1", km: 187 }, { legId: "cst-bk-2", km: 40 }
      ]
    },
    {
      id: "sirsi", name: "Tata Power, TSS market, Sirsi", q: "TSS Super Market, Sirsi, Karnataka",
      kw: 30, isAC: false, network: "Tata Power", app: "Tata Power EZ Charge", food: "Store; eat in Sirsi town", washroom: true,
      status: "doubtful", checkedDate: null, checkedSource: "Listing only", note: "Slow 30 kW backup.",
      legs: [
        { legId: "gok-go-1", km: 394 }, { legId: "gok-bk-2", km: 100 },
        { legId: "bhd-go-2", km: 175 }, { legId: "bhd-bk-1", km: 215 }
      ]
    },
    {
      id: "sirsi2", name: "EV Mithra, near Nayara pump, Sirsi", q: "Nayara petrol pump, Sirsi, Karnataka",
      kw: 30, isAC: false, network: "Statiq", app: "Statiq", food: "Eat in Sirsi town", washroom: false,
      status: "doubtful", checkedDate: null, checkedSource: "Listing only", note: "Slow 30 kW backup.",
      legs: [
        { legId: "gok-go-1", km: 395 }, { legId: "gok-bk-2", km: 101 },
        { legId: "bhd-go-2", km: 176 }, { legId: "bhd-bk-1", km: 216 }
      ]
    },
    {
      id: "aradhya", name: "Zeon, Aradhya Rashtrakuta, Sagara", q: "Aradhya Rashtrakuta Veg Restaurant, Sagara, Karnataka",
      kw: 120, isAC: false, network: "Zeon", app: "Zeon", food: "Veg restaurant", washroom: true,
      status: "doubtful", checkedDate: "2026-05", checkedSource: "Opening note (no check-ins)", note: "No check-ins found yet; useful buffer near Jog Falls.",
      legs: [
        { legId: "smg-go-2", km: 67 }, { legId: "smg-bk-1", km: 275, legNote: "Stop if below 35%" },
        { legId: "cst-go-1", km: 365 }, { legId: "cst-bk-2", km: 118 }
      ]
    },
    {
      id: "sag", name: "Jio-bp, Hotel Sagar Residency, Sagara", q: "Hotel Sagar Residency, Sagara, Karnataka",
      kw: null, isAC: false, network: "Jio-bp", app: "Jio-bp pulse", food: "Hotel restaurant", washroom: true,
      status: "doubtful", checkedDate: null, checkedSource: "Owner reports", note: "Queues reported; backup at Shreekumar Residency, Karki (60 kW).",
      legs: [
        { legId: "smg-go-2", km: 70 }, { legId: "smg-bk-1", km: 278 },
        { legId: "cst-go-1", km: 368 }, { legId: "cst-bk-2", km: 115 }
      ]
    },
    {
      id: "kimmane", name: "Kimmane Golf Resort, Sagar Road, Shivamogga", q: "Kimmane Golf Resort, Shivamogga, Karnataka",
      kw: 60, isAC: false, network: "Zeon / Statiq", app: "Zeon / Statiq", food: "Resort restaurant", washroom: true,
      status: "doubtful", checkedDate: null, checkedSource: "2026 EV guide", note: "Not listed on PlugShare.",
      legs: [
        { legId: "smg-go-2", km: 12, offKm: 3 },
        { legId: "smg-bk-1", km: 330, offKm: 3 },
        { legId: "bhd-go-2", km: 41, offKm: 3 },
        { legId: "bhd-bk-1", km: 350, offKm: 3 },
        { legId: "cst-go-1", km: 316, offKm: 3 }, { legId: "cst-bk-2", km: 167, offKm: 3 }
      ]
    },
    {
      id: "fern", name: "Zeon & Relux, Harsha The Fern, Shivamogga", q: "Harsha The Fern, Sagara Road, Shivamogga, Karnataka",
      kw: 120, isAC: false, network: "Zeon / Relux", app: "Zeon / Relux", food: "Hotel restaurant", washroom: true,
      status: "doubtful", checkedDate: "2025-12", checkedSource: "Owner note / Google", note: "Relux 4.6★ on Google; 120 kW sometimes runs at 60 (tripped Dec 2025). An older directory shows a Tata Power 30 kW unit here closed.",
      legs: [
        { legId: "smg-go-2", km: 4, planned: true, stopType: "topup", legNote: "Top up to 100%" },
        { legId: "smg-bk-1", km: 338, planned: true, stopType: "topup", legNote: "Top-up · ≈40% → 90%" },
        { legId: "bhd-go-2", km: 40 }, { legId: "bhd-bk-1", km: 347 },
        { legId: "cst-go-1", km: 309 }, { legId: "cst-bk-2", km: 174 }
      ]
    },
    {
      id: "rahul", name: "ChargeZone, Rahul Hyundai, Shivamogga", q: "Rahul Hyundai, Shankar Mutt Road, Shivamogga, Karnataka",
      kw: 120, isAC: false, network: "ChargeZone", app: "ChargeZone / Statiq", food: "No restaurant listed", washroom: false,
      status: "working", checkedDate: "2026-09", checkedSource: "Statiq readings", note: "4.4★ on Statiq (34); guns reach outside showroom after hours.",
      legs: [
        { legId: "smg-go-1", km: 304 },
        { legId: "smg-go-2", km: 2 },
        { legId: "smg-bk-2", km: 2, planned: true, stopType: "topup", legNote: "Morning top-up 90% → 100%" },
        { legId: "bhd-go-2", km: 38, planned: true, stopType: "topup", legNote: "Top up to full" },
        { legId: "bhd-bk-1", km: 353, planned: true, stopType: "topup", legNote: "Snack + top-up" },
        { legId: "cst-go-1", km: 304, planned: true, stopType: "meal", legNote: "Lunch · charge to 90%+" },
        { legId: "cst-bk-2", km: 179, planned: true, stopType: "meal", legNote: "Lunch · 30% → 90%" }
      ]
    },
    {
      id: "smgCz", name: "ChargeZone, Hyundai service centre, Sulebailu", q: "Hyundai Service Centre, Sulebailu, Shivamogga, Karnataka",
      kw: 60, isAC: false, network: "ChargeZone", app: "ChargeZone", food: "None at service centre", washroom: false,
      status: "working", checkedDate: "2026-10-11", checkedSource: "PlugShare", note: "18 PlugShare check-ins; park outside gate.",
      legs: [
        { legId: "smg-go-1", km: 301, offKm: 1 },
        { legId: "smg-go-2", km: 5, offKm: 1 },
        { legId: "smg-bk-1", km: 342, offKm: 1 },
        { legId: "smg-bk-2", km: 5, offKm: 1 },
        { legId: "bhd-go-2", km: 37, offKm: 1 }, { legId: "bhd-bk-1", km: 357, offKm: 1 },
        { legId: "cst-go-1", km: 301, offKm: 1 }, { legId: "cst-bk-2", km: 182, offKm: 1 }
      ]
    },
    {
      id: "mahindra", name: "Mahindra Charge_in, Mahanth Motors, Shivamogga", q: "Mahindra Mahanth Motors - SUV & Commercial Vehicle Showroom, Shivamogga",
      kw: 180, isAC: false, network: "Mahindra Charge_in", app: "Mahindra Me4U", food: "None at showroom; eat in town", washroom: false,
      status: "doubtful", checkedDate: null, checkedSource: "PlugShare listing", note: "2 CCS2 guns, ₹24/kWh, open 24/7; check car compatibility in Me4U.",
      legs: [
        { legId: "smg-go-1", km: 300 },
        { legId: "smg-go-2", km: 6 },
        { legId: "smg-bk-1", km: 340 },
        { legId: "smg-bk-2", km: 6 },
        { legId: "bhd-go-2", km: 36, legNote: "Backup — check Me4U" },
        { legId: "bhd-bk-1", km: 355 },
        { legId: "cst-go-1", km: 300 }, { legId: "cst-bk-2", km: 183 }
      ]
    },
    {
      id: "tarik", name: "BPCL, BH Road, Tarikere", q: "BPCL petrol pump, BH Road, Tarikere, Karnataka",
      kw: 60, isAC: false, network: "BPCL HelloBPCL", app: "BPCL HelloBPCL", food: "No restaurant listed", washroom: false,
      status: "doubtful", checkedDate: null, checkedSource: "Govt registry only", note: "In government charger registry only; no driver reports.",
      legs: [{ legId: "smg-go-1", km: 264 }, { legId: "smg-bk-2", km: 42 }]
    },
    {
      id: "birur", name: "Tecell, IOCL pump, Birur", q: "IOCL petrol pump, Ajjampura Road, Birur, Karnataka",
      kw: 60, isAC: false, network: "Statiq", app: "Statiq", food: "No restaurant listed", washroom: true,
      status: "doubtful", checkedDate: "2026-12-07", checkedSource: "driver report", note: "Charged 7 Dec 2026; only 1 gun worked in Nov at 20–30 kW.",
      legs: [
        { legId: "smg-go-1", km: 241 }, { legId: "smg-bk-2", km: 65 },
        { legId: "cst-go-1", km: 241 }, { legId: "cst-bk-2", km: 242 }
      ]
    },
    {
      id: "tipIocl", name: "Indian Oil, Tiptur (Channarayapatna road)", q: "Indian Oil petrol pump, Channarayapatna Road, Tiptur, Karnataka",
      kw: 30, isAC: false, network: "IOCL e-Charge", app: "IOCL e-Charge", food: "Fuel station snacks", washroom: false,
      status: "working", checkedDate: "2026-10-02", checkedSource: "driver report", note: "Slow 30 kW; use gun B.",
      legs: [
        { legId: "smg-go-1", km: 173 }, { legId: "smg-bk-2", km: 133 },
        { legId: "bhd-go-1", km: 173 }, { legId: "bhd-bk-2", km: 113 },
        { legId: "cst-go-1", km: 173 }, { legId: "cst-bk-2", km: 310 }
      ]
    },
    {
      id: "tipTp", name: "Tata Power, Sree Auto, Tiptur", q: "Sree Auto, Tiptur, Karnataka",
      kw: 30, isAC: false, network: "Tata Power", app: "Tata Power EZ Charge", food: "Eat in Tiptur town", washroom: false,
      status: "doubtful", checkedDate: "2025-06", checkedSource: "Older check-in", note: "Slow 30 kW; older check-in.",
      legs: [
        { legId: "smg-go-1", km: 172 }, { legId: "smg-bk-2", km: 134 },
        { legId: "bhd-go-1", km: 172 }, { legId: "bhd-bk-2", km: 114 },
        { legId: "cst-go-1", km: 172 }, { legId: "cst-bk-2", km: 311 }
      ]
    },
    {
      id: "ktc", name: "Zeon, KTC Hotel, Kibbanahalli Cross", q: "KTC Hotel Pure Veg, Seegepalya, Karnataka",
      kw: 60, isAC: false, network: "Zeon", app: "Zeon", food: "Pure veg (good breakfast)", washroom: true,
      status: "working", checkedDate: "2026-10-02", checkedSource: "PlugShare", note: "33 PlugShare check-ins, 4.4★ Google; dual-gun 60 kW.",
      legs: [
        { legId: "smg-go-1", km: 138, planned: true, stopType: "meal", legNote: "Optional meal + top-up" },
        { legId: "smg-bk-2", km: 168, planned: true, stopType: "meal", legNote: "Lunch · ≈60% → 80%" },
        { legId: "bhd-go-1", km: 138, planned: true, stopType: "meal", legNote: "Breakfast + top-up (last stop before Bhadra)" },
        { legId: "bhd-bk-2", km: 148, planned: true, stopType: "meal", legNote: "Lunch + charge" },
        { legId: "cst-go-1", km: 138, planned: true, stopType: "meal", legNote: "Breakfast + top-up" },
        { legId: "cst-bk-2", km: 345, planned: true, stopType: "topup", legNote: "Tea + top-up" }
      ]
    },
    {
      id: "fairfieldBen", name: "Statiq, Fairfield by Marriott, Benaulim", q: "Fairfield by Marriott, Benaulim, Goa",
      kw: 30, isAC: false, network: "Statiq", app: "Statiq", food: "Hotel restaurant", washroom: true,
      status: "doubtful", checkedDate: "2026-12-13", checkedSource: "Statiq", note: "Free on Statiq 13 Dec 2026 (4.85★); South Goa backup.",
      legs: [{ legId: "in-goa", km: 2, offKm: 1 }]
    },
    {
      id: "itcGoa", name: "Statiq, ITC Grand Goa, Cansaulim", q: "ITC Grand Goa, Cansaulim, Goa",
      kw: 240, isAC: false, network: "Statiq", app: "Statiq", food: "Resort restaurants", washroom: true,
      status: "doubtful", checkedDate: "2026-12-13", checkedSource: "Statiq", note: "Free on Statiq 13 Dec 2026; fastest unit listed in Goa.",
      legs: [{ legId: "in-goa", km: 15, planned: true, stopType: "topup", offKm: 4 }]
    },
    {
      id: "glidaVerna", name: "GLIDA, Audi Goa, Verna", q: "Audi Goa, Verna, Goa",
      kw: 120, isAC: false, network: "GLIDA", app: "GLIDA", food: "Cafés on Verna highway", washroom: true,
      status: "doubtful", checkedDate: null, checkedSource: "Listing only", note: "No dated check-in.",
      legs: [{ legId: "in-goa", km: 20 }]
    },
    {
      id: "bloom", name: "Tata Power, Bloom Rooms, Candolim", q: "Bloom Rooms Candolim, Gaura Waddo, Calangute, Goa",
      kw: 60, isAC: false, network: "Tata Power", app: "Tata Power EZ Charge", food: "No restaurant listed", washroom: false,
      status: "doubtful", checkedDate: null, checkedSource: "Govt registry only", note: "Registry listing only.",
      legs: [{ legId: "in-goa", km: 38 }, { legId: "smg-go-2", km: 342 }, { legId: "smg-bk-1", km: 0 }]
    },
    {
      id: "leMer", name: "ChargeZone, Le Méridien, Calangute", q: "Le Méridien Goa, Aguada Siolim Road, Calangute, Goa",
      kw: null, isAC: false, network: "ChargeZone", app: "ChargeZone", food: "Hotel restaurants", washroom: true,
      status: "doubtful", checkedDate: null, checkedSource: "Statiq listing", note: "4.8★ on Statiq; kW unlisted.",
      legs: [{ legId: "in-goa", km: 41, planned: true, stopType: "topup", offKm: 3 }, { legId: "smg-go-2", km: 342 }, { legId: "smg-bk-1", km: 0 }]
    },
    {
      id: "westin", name: "Statiq, The Westin Goa, Anjuna", q: "The Westin Goa, Anjuna, Goa",
      kw: 60, isAC: false, network: "Statiq", app: "Statiq", food: "Hotel restaurants", washroom: true,
      status: "doubtful", checkedDate: null, checkedSource: "Listing only", note: "North Goa backup.",
      legs: [{ legId: "in-goa", km: 45, offKm: 8 }]
    }
  ],

  apps: [
    ["PlugShare", "Every route & backup", "— (directory)", "Check the latest driver check-ins the evening before every leg."],
    ["Statiq", "Hotel Aroma Hiriyur (180 kW), Swadisht Ramnagar (240 kW), ITC Grand Goa (240 kW), Sai Ganesh Hubballi", "Wallet (UPI / card)", "Core app. Add your CCS2 car. Autocharge needs ₹300 balance, stops at 1 h, and skips partner chargers. Also shows Zeon."],
    ["Jio-bp pulse", "Ranebennur (60 kW), Hotel Aroma backup (60 kW); note Ankola International is closed", "Wallet (UPI / card / net banking; ₹100 min)", "Core app. Scan charger QR to start. Low-balance alert under ₹500; stops at ₹0. Helpline: 1800 891 9023."],
    ["ChargeZone", "Anika Hyundai Hosapete (120 kW), Sai Ganesh Hubballi (150 kW), Raastha & Kahaani Davanagere (240 kW), Rahul Hyundai Shivamogga (120 kW), Karki (60 kW)", "Wallet", "Core app. Check live availability before committing; showroom units can switch off on Sundays."],
    ["Zeon", "KTC Hotel Kibbanahalli (60 kW), Hotel Pumerai Honnavar (60 kW), Maitri Heritage (120 kW), A2B Sira (240 kW), The Fern Shivamogga", "Wallet", "Core app. Also visible inside Statiq and Tata.ev apps."],
    ["Mahindra Me4U (Charge_in)", "Tumakuru (180 kW), Sira (180 kW), Mugad (180 kW), Mahanth Motors Shivamogga (180 kW)", "In app", "Verify your EV model is supported on Charge_in."],
    ["Tata Power EZ Charge", "Sirsi (30 kW), Tiptur (30 kW), Swathi Delicacy Tumakuru (25 kW), Bloom Rooms Candolim (60 kW)", "Wallet (₹250 min reported) / RFID", "Backup app for slower stops."],
    ["Relux", "Harsha The Fern, Shivamogga (with Zeon)", "In app", "Backup app for The Fern."],
    ["Shell Recharge", "Shell Pale, Hubballi (240 kW)", "In app (also on Statiq)", "Fast NH48 backup."],
    ["GLIDA", "Audi Goa Verna (120 kW), Hotel Hill View Hubballi (120 kW)", "In app", "Backup app."],
    ["VidyutYatraa", "Hotel Chandrika, Ankola", "Check PlugShare listing for payment", "Key working Ankola stop — verify current start/payment method and kW on PlugShare before relying on it."],
    ["HP e-Charge / IOCL e-Charge / BPCL HelloBPCL / chargeMOD", "Shiraguppi, Tiptur, Tarikere & Polem (Goa border)", "In each app", "Install only if you want every coastal/highway fallback."]
  ],

  stays: {
    goa: {
      label: "Goa", defaultTier: "mid",
      areas: ["North Goa (Candolim / Calangute / Anjuna)", "North Goa (Panjim / Porvorim / Morjim)", "South Goa (Colva / Benaulim / Majorda)", "South Goa (Palolem / Agonda / Canacona)"],
      tiers: [
        { id: "budget", label: "Budget (₹1,800–3,500/room)", lo: 1800, hi: 3500, basis: "per room/night (2–3× peak)", peakLoMul: 2, peakHiMul: 3 },
        { id: "mid", label: "Mid-range (₹5,000–9,000/room)", lo: 5000, hi: 9000, basis: "per room/night (2–3× peak)", peakLoMul: 2, peakHiMul: 3 },
        { id: "premium", label: "Premium (₹12,000–22,000/room)", lo: 12000, hi: 22000, basis: "per room/night (2–3× peak)", peakLoMul: 2, peakHiMul: 3 }
      ]
    },
    hampi: {
      label: "Hampi", defaultTier: "home",
      areas: ["Hampi Bazaar / Kamalapura", "Hosapete"],
      tiers: [
        { id: "guest", label: "Guesthouse (₹800–2,000/room)", lo: 800, hi: 2000, basis: "per room/night" },
        { id: "home", label: "Homestay (₹1,200–3,500/room)", lo: 1200, hi: 3500, basis: "per room/night" },
        { id: "mid", label: "Mid hotel (₹2,000–5,000/room)", lo: 2000, hi: 5000, basis: "per room/night" },
        { id: "resort", label: "Resort (₹8,000+/room)", lo: 8000, hi: 14000, basis: "per room/night (₹8,000+)" }
      ]
    },
    gokarna: {
      label: "Gokarna", defaultTier: "beach",
      areas: ["Gokarna town", "Om / Kudle Beach area"],
      tiers: [
        { id: "lodge", label: "Town lodge (₹1,000–2,000/room)", lo: 1000, hi: 2000, basis: "per room/night (~2× peak)", peakLoMul: 2, peakHiMul: 2 },
        { id: "beach", label: "Beach guesthouse (₹2,500–4,500/room)", lo: 2500, hi: 4500, basis: "per room/night (~2× peak)", peakLoMul: 2, peakHiMul: 2 },
        { id: "resort", label: "Resort (₹5,000–9,000/room)", lo: 5000, hi: 9000, basis: "per room/night (~2× peak)", peakLoMul: 2, peakHiMul: 2 }
      ]
    },
    dandeli: {
      label: "Dandeli", defaultTier: "mid",
      areas: ["Kali river / Dandeli town", "Ganeshgudi forest area"],
      tiers: [
        { id: "mid", label: "Mid resort w/ meals (₹1,000–2,500/person)", lo: 1000, hi: 2500, basis: "per person incl. meals", perPerson: true }
      ]
    },
    shimoga: {
      label: "Shivamogga", defaultTier: "est",
      areas: ["Shivamogga town", "Sagar road"],
      tiers: [
        { id: "est", label: "Hotel (≈₹1,500–4,000/room est.)", lo: 1500, hi: 4000, basis: "estimate — check before booking", isEstimate: true }
      ]
    },
    bhadra: {
      label: "Bhadra", defaultTier: "jlr",
      areas: ["River Tern Lodge (Lakkavalli)"],
      tiers: [
        { id: "jlr", label: "Jungle Lodges cottage package (check live rate)", lo: 0, hi: 0, basis: "check Jungle Lodges website before booking", unknown: true }
      ]
    },
    coast: {
      label: "Murudeshwar", defaultTier: "mrd",
      areas: ["Near temple / beach road"],
      tiers: [
        { id: "mrd", label: "Hotel / beach stay (check live rate)", lo: 0, hi: 0, basis: "no published range — check before booking", unknown: true }
      ]
    }
  },

  /* ── Fixed reference data (rarely changes): Goa sights, food & drinks ── */
  places: [
    { id: "p-aguada", n: "Fort Aguada & lighthouse", a: "N", zone: "N", loc: "Candolim", t: "fort", easy: false, pa: 50, durMin: 90, bestWin: [7, 10.5], hrs: "Go before 10 am", note: "17th-century fort and 1864 lighthouse overlooking the sea.", q: "Fort Aguada, Candolim, Goa" },
    { id: "p-sinq", n: "Sinquerim beach", a: "N", zone: "N", loc: "Candolim", t: "beach", easy: true, pa: 0, durMin: 75, isSunset: true, hrs: "Sunset (~5–6:15 pm)", note: "Quieter south end of the Candolim strip.", q: "Sinquerim Beach, Goa" },
    { id: "p-reis", n: "Reis Magos Fort", a: "N", zone: "N", loc: "Reis Magos", t: "fort", easy: false, pa: 50, durMin: 60, bestWin: [8, 12.5], hrs: "Closed Mondays · morning", note: "Restored riverside fort with wide views; steps inside.", q: "Reis Magos Fort, Goa" },
    { id: "p-coco", n: "Coco Beach, Nerul", a: "N", loc: "Nerul", t: "beach", easy: true, pa: 0, durMin: 60, isSunset: true, hrs: "Sunset", note: "Calm river-mouth beach.", q: "Coco Beach, Nerul, Goa" },
    { id: "p-dolph", n: "Dolphin boat from Sinquerim", a: "N", loc: "Sinquerim", t: "boat", easy: true, pa: 500, durMin: 90, bestWin: [7.5, 10.5], hrs: "Boats 8–10 am", note: "Boat trips rounding Fort Aguada with life jackets.", q: "Sinquerim Dolphin Boat, Goa" },
    { id: "p-calb", n: "Calangute–Baga beach", a: "N", loc: "Calangute", t: "beach", easy: true, pa: 0, durMin: 120, isSunset: true, hrs: "Sunset", note: "Busiest beach stretch; very crowded in New Year week.", q: "Calangute Beach, Goa" },
    { id: "p-satm", n: "Saturday Night Market, Arpora", a: "N", loc: "Arpora", t: "market", easy: true, pa: 0, durMin: 150, openH: 18, closeH: 24, isDinner: true, hrs: "Sat 6 pm–midnight (Nov–Apr)", note: "Food stalls and live music; parking ~₹100.", q: "Saturday Night Market, Arpora, Goa" },
    { id: "p-anj", n: "Anjuna flea market", a: "N", loc: "Anjuna", t: "market", easy: true, pa: 0, durMin: 120, openH: 9, closeH: 18, hrs: "Wed 9 am–6 pm", note: "Clothes, crafts and food stalls near the beach.", q: "Anjuna Flea Market, Goa" },
    { id: "p-chap", n: "Chapora Fort", a: "N", loc: "Vagator", t: "fort", easy: false, pa: 0, durMin: 60, isSunset: true, hrs: "Sunset", note: "Steep path up to cliff views over Vagator.", q: "Chapora Fort, Vagator, Goa" },
    { id: "p-vag", n: "Vagator & Ozran beaches", a: "N", loc: "Vagator", t: "beach", easy: false, pa: 0, durMin: 90, isSunset: true, hrs: "Sunset", note: "Red cliffs and rock-carved Shiva face; steep steps down to Ozran.", q: "Ozran Beach, Vagator, Goa" },
    { id: "p-mapu", n: "Mapusa Friday market", a: "N", loc: "Mapusa", t: "market", easy: true, pa: 0, durMin: 90, bestWin: [8, 13], hrs: "Fri 8 am–1 pm", note: "Spices, cashews and Goan sausage.", q: "Mapusa Friday Market, Goa" },
    { id: "p-sal", n: "Mãe de Deus Church, Saligao", a: "N", loc: "Saligao", t: "temple", easy: true, pa: 0, durMin: 45, isSunset: true, hrs: "Evening", note: "White Gothic church, lit up after dark.", q: "Mae de Deus Church, Saligao, Goa" },
    { id: "p-mog", n: "Museum of Goa, Pilerne", a: "N", loc: "Pilerne", t: "museum", easy: true, pa: 200, durMin: 90, openH: 10, closeH: 18, hrs: "Daytime", note: "Contemporary art museum.", q: "Museum of Goa, Pilerne" },
    { id: "p-morj", n: "Morjim & Ashwem beaches", a: "N", loc: "Morjim", t: "beach", easy: true, pa: 0, durMin: 120, isSunset: true, hrs: "Sunset", note: "Quiet sands in the far north.", q: "Morjim Beach, Goa" },
    { id: "p-aram", n: "Arambol beach & sweet-water lake", a: "N", loc: "Arambol", t: "beach", easy: false, pa: 0, durMin: 150, isSunset: true, hrs: "Sunset", note: "Walk round the headland to the freshwater lake.", q: "Arambol Beach, Goa" },
    { id: "p-mayem", n: "Mayem Lake", a: "N", loc: "Bicholim", t: "nature", easy: true, pa: 50, durMin: 90, bestWin: [8, 12], hrs: "Morning", note: "Pedal boats on a quiet lake.", q: "Mayem Lake, Bicholim, Goa" },
    { id: "p-font", n: "Fontainhas Latin quarter", a: "N", loc: "Panjim", t: "market", easy: true, pa: 0, durMin: 75, hrs: "Afternoon / evening walk", note: "Old Portuguese houses, lit with Christmas stars in December.", q: "Fontainhas, Panjim, Goa" },
    { id: "p-chq", n: "Panjim Church Square", a: "N", loc: "Panjim", t: "temple", easy: true, pa: 0, durMin: 45, isSunset: true, hrs: "Evening (24 Dec mass crowded)", note: "Immaculate Conception church, lit up at night.", q: "Our Lady of Immaculate Conception Church, Panjim, Goa" },
    { id: "p-mira", n: "Miramar beach & Dona Paula", a: "N", loc: "Miramar", t: "beach", easy: true, pa: 0, durMin: 75, isSunset: true, hrs: "Sunset", note: "City beach and jetty viewpoint over both river mouths.", q: "Dona Paula Viewpoint, Goa" },
    { id: "p-cruise", n: "Mandovi sunset cruise", a: "N", loc: "Panjim", t: "boat", easy: true, pa: 500, durMin: 75, isSunset: true, hrs: "Sunset (~1 h)", note: "Santa Monica jetty with folk dance; typical range ₹400–800.", q: "Santa Monica Jetty, Panjim, Goa" },
    { id: "p-oldg", n: "Old Goa churches", a: "N", loc: "Old Goa", t: "temple", easy: true, pa: 0, durMin: 120, bestWin: [7.5, 11.5], hrs: "Early morning", note: "Basilica of Bom Jesus and Sé Cathedral.", q: "Basilica of Bom Jesus, Old Goa" },
    { id: "p-divar", n: "Divar island by ferry", a: "N", loc: "Divar island", t: "boat", easy: true, pa: 0, durMin: 120, bestWin: [7.5, 12], hrs: "Morning", note: "Free car ferry from Old Goa; village churches.", q: "Divar Island Ferry, Old Goa" },
    { id: "p-sci", n: "Goa Science Centre, Miramar", a: "N", loc: "Miramar", t: "museum", easy: true, pa: 50, durMin: 90, openH: 9.5, closeH: 18, hrs: "Daytime", note: "Hands-on exhibits, great for kids.", q: "Goa Science Centre, Miramar, Goa" },
    { id: "p-spice", n: "Sahakari spice farm, Ponda", a: "N", loc: "Ponda", t: "nature", easy: true, pa: 600, durMin: 180, bestWin: [9, 13], hrs: "Morning (~3 h)", note: "Guided spice walk and Goan lunch.", q: "Sahakari Spice Farm, Ponda, Goa" },
    { id: "p-mang", n: "Mangueshi & Shanta Durga temples", a: "N", loc: "Ponda", t: "temple", easy: true, pa: 0, durMin: 90, bestWin: [7, 12], hrs: "Morning", note: "Lamp tower and temple tank; easy pair.", q: "Mangueshi Temple, Ponda, Goa" },
    { id: "p-bfly", n: "Mystic Woods butterfly conservatory", a: "N", loc: "Priol, Ponda", t: "nature", easy: true, pa: 200, durMin: 60, bestWin: [9, 13], hrs: "By appt · Sun 9 am–1 pm", note: "Guided garden trail, butterflies and fish spa.", q: "Mystic Woods Butterfly Conservatory, Priol, Goa" },
    { id: "p-harv", n: "Arvalem caves & falls", a: "N", loc: "Sanquelim", t: "nature", easy: true, pa: 0, durMin: 90, openH: 9, closeH: 17, hrs: "9 am–1 pm, 2–5 pm", warn: "Falls thin in Dec", note: "6th-century rock-cut caves beside a falls viewpoint.", q: "Arvalem Caves, Sanquelim, Goa" },
    { id: "p-vazra", n: "Chorla Ghat forest walk (Vazra Sakla)", a: "N", loc: "Chorla Ghat", t: "nature", easy: false, pa: 0, durMin: 240, bestWin: [7.5, 11.5], hrs: "Morning (~4 h)", warn: "Dry in Dec", note: "Western Ghats walk; go for forest and birds.", q: "Vazra Sakla Falls, Chorla Ghat, Goa" },
    { id: "p-croc", n: "Crocodile & mangrove boat, Cumbarjua", a: "N", loc: "Cumbarjua", t: "boat", easy: true, pa: 2000, durMin: 90, bestWin: [7.5, 10.5], hrs: "Morning from ~7:30 am", note: "90-minute mangrove ride to spot mugger crocodiles.", q: "Cumbarjua Canal Crocodile Safari, Goa" },
    { id: "p-houses", n: "Houses of Goa museum", a: "N", loc: "Torda", t: "museum", easy: false, pa: 100, durMin: 60, openH: 10, closeH: 18, hrs: "Daytime", note: "Ship-shaped museum of Goan house design; stairs inside.", q: "Houses of Goa Museum, Torda" },
    { id: "p-parra", n: "Parra coconut-palm lane", a: "N", loc: "Parra", t: "market", easy: true, pa: 0, durMin: 30, isSunset: true, hrs: "Evening light", note: "Palm-lined village road.", q: "Parra Coconut Road, Goa" },
    { id: "p-casino", n: "Floating casinos (Mandovi)", a: "N", loc: "Panjim", t: "market", easy: true, pa: 4500, durMin: 150, openH: 19, closeH: 27, isDinner: true, hrs: "Evening", warn: "21+ gaming rule", note: "Entry packages typically ₹3,000–6,000/person with buffet, drinks and show.", q: "Deltin Royale, Panjim, Goa" },

    { id: "p-dudh", n: "Dudhsagar Falls jeep safari", a: "S", zone: "FS", loc: "Collem", t: "nature", easy: false, pa: 800, durMin: 360, hrs: "Morning · full day (~6 h)", note: "Bumpy jeep track from Collem; seat range ₹600–1,000.", q: "Dudhsagar Falls Jeep Counter, Collem, Goa" },
    { id: "p-tambdi", n: "Tambdi Surla temple", a: "S", loc: "Tambdi Surla", t: "temple", easy: true, pa: 0, durMin: 60, hrs: "Morning", note: "13th-century Kadamba temple in the forest.", q: "Tambdi Surla Mahadev Temple, Goa" },
    { id: "p-tsfall", n: "Tambdi Surla waterfall trek", a: "S", loc: "Tambdi Surla", t: "nature", easy: false, pa: 0, durMin: 210, hrs: "Morning (~3.5 h)", warn: "Low flow in Dec", note: "Forest trail past the temple; local guide recommended.", q: "Tambdi Surla Waterfall Trek, Goa" },
    { id: "p-bigf", n: "Ancestral Goa (Big Foot)", a: "S", loc: "Loutolim", t: "museum", easy: true, pa: 100, durMin: 90, hrs: "Daytime", note: "Open-air village heritage museum.", q: "Ancestral Goa, Loutolim" },
    { id: "p-brag", n: "Braganza House, Chandor", a: "S", loc: "Chandor", t: "museum", easy: false, pa: 200, durMin: 60, hrs: "Daytime", note: "Portuguese-era mansion; stairs inside.", q: "Braganza House, Chandor, Goa" },
    { id: "p-bogm", n: "Bogmalo beach", a: "S", loc: "Bogmalo", t: "beach", easy: true, pa: 0, durMin: 60, hrs: "Sunset", note: "Small bay near the airport.", q: "Bogmalo Beach, Goa" },
    { id: "p-naval", n: "Naval Aviation Museum", a: "S", loc: "Bogmalo", t: "museum", easy: true, pa: 75, durMin: 90, hrs: "Closed Mondays", note: "Historic Indian Navy aircraft up close.", q: "Naval Aviation Museum, Bogmalo, Goa" },
    { id: "p-vels", n: "Cansaulim–Velsao beach", a: "S", loc: "Cansaulim", t: "beach", easy: true, pa: 0, durMin: 60, hrs: "Sunset", note: "Long, quiet stretch of sand.", q: "Velsao Beach, Goa" },
    { id: "p-three", n: "Three Kings Chapel", a: "S", loc: "Cansaulim", t: "temple", easy: false, pa: 0, durMin: 45, hrs: "Sunset", note: "Hilltop chapel with coastal views; steep road up.", q: "Three Kings Chapel, Cansaulim, Goa" },
    { id: "p-southb", n: "Betalbatim, Colva, Benaulim & Fatrade", a: "S", loc: "South Goa", t: "beach", easy: true, pa: 0, durMin: 90, hrs: "Morning / sunset", note: "Wide South Goa beaches, calmer as you head south.", q: "Benaulim Beach, Goa" },
    { id: "p-betul", n: "Betul lighthouse", a: "S", loc: "Betul", t: "fort", easy: false, pa: 0, durMin: 75, hrs: "Sunset", note: "Short climb overlooking the Sal river mouth.", q: "Betul Lighthouse, Goa" },
    { id: "p-marg", n: "Margao market & Holy Spirit Church", a: "S", loc: "Margao", t: "market", easy: true, pa: 0, durMin: 90, hrs: "Morning", note: "Covered town market and church square.", q: "Holy Spirit Church, Margao, Goa" },
    { id: "p-chitra", n: "Goa Chitra museum", a: "S", loc: "Benaulim", t: "museum", easy: true, pa: 300, durMin: 90, hrs: "Daytime", note: "Farm tools and traditional Goan village life.", q: "Goa Chitra Museum, Benaulim, Goa" },
    { id: "p-deao", n: "Palácio do Deão, Quepem", a: "S", loc: "Quepem", t: "museum", easy: true, pa: 800, durMin: 120, hrs: "10 am–5 pm · closed Wed", note: "1787 mansion and river garden; book ahead (~₹800 estimate).", q: "Palacio do Deao, Quepem, Goa" },
    { id: "p-parvat", n: "Chandreshwar Bhutnath temple", a: "S", loc: "Paroda", t: "temple", easy: false, pa: 0, durMin: 75, hrs: "Sunset", note: "Hilltop temple with wide views; steps at top.", q: "Chandreshwar Bhutnath Temple, Paroda, Goa" },
    { id: "p-cabo", n: "Cabo de Rama fort", a: "S", zone: "FS", loc: "Canacona", t: "fort", easy: false, pa: 0, durMin: 120, isSunset: true, hrs: "Sunset", note: "Cliff-top fort; uneven ground.", q: "Cabo de Rama Fort, Goa" },
    { id: "p-cola", n: "Cola beach blue lagoon", a: "S", zone: "FS", loc: "Canacona", t: "boat", easy: false, pa: 300, durMin: 180, hrs: "Morning", warn: "Rough dirt track", note: "Freshwater lagoon; kayaks ~₹300/30 min. Park before the rough last 1–2 km.", q: "Cola Beach, Canacona, Goa" },
    { id: "p-palo", n: "Agonda, Palolem & Patnem beaches", a: "S", zone: "FS", loc: "Canacona", t: "beach", easy: true, pa: 0, durMin: 90, isSunset: true, hrs: "Sunset (~5–6:15 pm)", note: "Calm crescent bays with gentle swimming.", q: "Palolem Beach, Goa" },
    { id: "p-pdol", n: "Dolphin boat from Palolem", a: "S", zone: "FS", loc: "Canacona", t: "boat", easy: true, pa: 600, durMin: 120, bestWin: [7.5, 10.5], hrs: "Boats 8–10 am", note: "Trips to Butterfly and Honeymoon beaches.", q: "Palolem Beach Boat Point, Goa" },
    { id: "p-partag", n: "Partagali Math & 77-ft Ram statue", a: "S", zone: "FS", loc: "Canacona", t: "temple", easy: true, pa: 0, durMin: 75, hrs: "Morning", note: "550-year-old math with bronze Ram statue unveiled Nov 2025.", q: "Partagali Math, Canacona, Goa" },
    { id: "p-galg", n: "Galgibaga (Turtle) beach", a: "S", zone: "FS", loc: "Canacona", t: "beach", easy: true, pa: 0, durMin: 90, hrs: "Morning", warn: "Hatchlings unlikely in Dec", note: "Olive ridley nesting beach; fenced nests in late Dec, hatchlings mid-Jan.", q: "Galgibaga Beach, Goa" },
    { id: "p-netra", n: "Netravali: Savari falls & bubbling lake", a: "S", zone: "FS", loc: "Netravali", t: "nature", easy: false, pa: 50, durMin: 240, hrs: "Morning (~4 h)", warn: "Lower flow in Dec", note: "Forest trail to Savari falls plus the bubbling temple tank.", q: "Netravali Wildlife Sanctuary, Goa" },
    { id: "p-tansh", n: "Tanshikar spice farm", a: "S", zone: "FS", loc: "Netravali", t: "nature", easy: true, pa: 500, durMin: 150, hrs: "Morning", note: "Pairs well with Netravali's bubbling lake.", q: "Tanshikar Spice Farm, Netravali, Goa" },
    { id: "p-usgal", n: "Usgalimal rock carvings", a: "S", zone: "S", loc: "Rivona", t: "museum", easy: true, pa: 0, durMin: 60, hrs: "Morning", note: "Prehistoric carvings on laterite by the river.", q: "Usgalimal Rock Carvings, Goa" },
    { id: "p-salau", n: "Salaulim dam spillway & garden", a: "S", zone: "S", loc: "Sanguem", t: "nature", easy: true, pa: 50, durMin: 90, hrs: "Daytime", warn: "Spillway may be dry in Dec", note: "Duckbill spillway and landscaped gardens.", q: "Salaulim Dam, Sanguem, Goa" },
    { id: "p-mainapi", n: "Mainapi falls hike", a: "S", zone: "FS", loc: "Netravali", t: "nature", easy: false, pa: 50, durMin: 270, hrs: "Morning (~4.5 h)", warn: "Low flow in Dec", note: "Harder 5 km jungle hike; guide needed.", q: "Mainapi Waterfalls, Netravali, Goa" },
    { id: "p-kusk", n: "Kuskem falls trek", a: "S", zone: "FS", loc: "Canacona", t: "nature", easy: false, pa: 0, durMin: 180, hrs: "Morning (~3 h)", warn: "Low flow in Dec", note: "Quiet forest trail to a rock pool.", q: "Kuskem Waterfalls, Canacona, Goa" },
    { id: "p-kesar", n: "Kesarval spring", a: "S", zone: "S", loc: "Verna", t: "nature", easy: false, pa: 0, durMin: 60, hrs: "Daytime", note: "Shaded spring pool down a flight of steps.", q: "Kesarval Spring, Verna, Goa" },
    { id: "p-cotigao", n: "Cotigao sanctuary watchtower", a: "S", zone: "FS", loc: "Canacona", t: "nature", easy: false, pa: 100, durMin: 180, hrs: "Morning (~3 h)", note: "Tall-tree forest and canopy watchtower.", q: "Cotigao Wildlife Sanctuary, Goa" },
    { id: "p-rivona", n: "Rivona Buddhist caves", a: "S", loc: "Rivona", t: "temple", easy: false, pa: 0, durMin: 60, hrs: "Morning", note: "Small rock-cut monastery caves.", q: "Rivona Caves, Goa" },
    { id: "p-kayak", n: "Mangrove kayaking, Sal river", a: "S", loc: "Cavelossim", t: "boat", easy: false, pa: 1500, durMin: 120, hrs: "Morning (~2 h)", note: "Guided backwater paddle near Cavelossim.", q: "Sal River Kayaking, Cavelossim, Goa" },
    { id: "p-feni", n: "Cazulo Premium Feni distillery", a: "S", loc: "Cuelim, Cansaulim", t: "museum", easy: true, pa: 2000, durMin: 150, hrs: "By booking only", note: "Cashew feni distillery & orchard tasting.", q: "Fazenda Cazulo, Cansaulim, Goa" }
  ],

  food: [
    { id: "f-gunp", n: "Gunpowder", a: "N", loc: "Assagao", pa: 800, durMin: 90, openH: 12, closeH: 23, hrs: "Lunch & dinner · book ahead", ord: "Malabar parotta, Kerala mutton curry, egg appam", note: "South Indian coastal food in a bungalow garden.", q: "Gunpowder, Assagao, Goa" },
    { id: "f-bomras", n: "Bomra’s", a: "N", loc: "Anjuna", pa: 1500, durMin: 105, openH: 13, closeH: 23, hrs: "1–11 pm · closed Wed", ord: "Tea-leaf salad, prawn curry rice, coconut panna cotta", note: "Burmese dishes on a shaded terrace.", q: "Bomra's, Anjuna, Goa" },
    { id: "f-vinayak", n: "Vinayak Family Restaurant", a: "N", loc: "Assagao", pa: 500, durMin: 75, openH: 12.25, closeH: 23, hrs: "12:15–4:30, 7:15–11 · closed Thu", ord: "Goan fish thali, crab masala, seradura", note: "Home-style Goan favourite.", q: "Vinayak Family Restaurant, Assagao, Goa" },
    { id: "f-artjuna", n: "Artjuna", a: "N", loc: "Anjuna", pa: 500, durMin: 60, openH: 7, closeH: 22.5, hrs: "7 am–10:30 pm", ord: "Humshuka, smoothie bowls, egg croissant", note: "Garden café with kids' play area.", q: "Artjuna, Anjuna, Goa" },
    { id: "f-baba", n: "Baba au Rhum", a: "N", loc: "Badem, Vagator", pa: 600, durMin: 60, openH: 9, closeH: 21.5, hrs: "9 am–9:30 pm · closed Wed", ord: "Salted-caramel pancakes, pain au chocolat, pizza", note: "French bakery-café in a quiet garden.", q: "Baba au Rhum, Badem, Vagator, Goa" },
    { id: "f-chocol", n: "Cafe Chocolatti", a: "N", loc: "Candolim", pa: 400, durMin: 60, openH: 9, closeH: 19, hrs: "9 am–7 pm", ord: "Akuri on toast, pancakes, hot chocolate", note: "Garden breakfast café on Fort Aguada road.", q: "Cafe Chocolatti, Candolim, Goa" },
    { id: "f-bodega", n: "Cafe Bodega, Sunaparanta", a: "N", loc: "Altinho, Panjim", pa: 400, durMin: 60, openH: 10, closeH: 18.5, hrs: "10 am–6:30 pm · closed Sun", ord: "Turkish eggs, cheesecake, cold coffee", note: "Courtyard café inside an art centre.", q: "Cafe Bodega, Sunaparanta, Panjim, Goa" },
    { id: "f-ritz", n: "Ritz Classic", a: "N", loc: "Campal, Panjim", pa: 500, durMin: 75, openH: 11, closeH: 23, hrs: "11 am–11 pm", ord: "Kingfish / chonak rava fry thali, caramel pudding", note: "Classic Goan fish thali since 1978.", q: "Ritz Classic, Campal, Panjim, Goa" },
    { id: "f-kokni", n: "Kokni Kanteen", a: "N", loc: "Panjim", pa: 700, durMin: 90, openH: 12.5, closeH: 23.5, hrs: "12:30–5, 7:30–11:30", ord: "Rava-fried kingfish thali, kokum mojito", note: "Vintage Konkani canteen since 1972.", q: "Kokni Kanteen, Panjim, Goa" },
    { id: "f-bsheep", n: "Black Sheep Bistro", a: "N", loc: "Panjim", pa: 1200, durMin: 90, openH: 12, closeH: 24, hrs: "Noon–midnight", ord: "Chicken bao, Basque cheesecake", note: "Seasonal bistro in a Portuguese villa.", q: "Black Sheep Bistro, Panjim, Goa" },
    { id: "f-lazyg", n: "The Lazy Goose", a: "N", loc: "Nerul", pa: 1500, durMin: 120, openH: 12, closeH: 24, hrs: "Noon–midnight (Fri till 5)", ord: "Stuffed mud crabs, river prawns recheado", note: "Riverside seafood under Nerul bridge.", q: "The Lazy Goose, Nerul, Goa" },
    { id: "f-second", n: "The Second House", a: "N", loc: "Saligao", pa: 2200, durMin: 120, openH: 12, closeH: 25, isDinner: true, hrs: "Noon–1 am · book ahead", ord: "Salmon toast, ceviche, pork ribs", note: "Restored bungalow art space & garden.", q: "The Second House, Saligao, Goa" },
    { id: "f-thal", n: "Thalassa", a: "N", loc: "Siolim", pa: 1500, durMin: 120, openH: 12, closeH: 23, isDinner: true, hrs: "Book sunset table", ord: "Greek mezze, grilled seafood", note: "Greek restaurant in Siolim — confirm hours first.", q: "Thalassa, Siolim, Goa" },
    { id: "f-nustekar", n: "Susegado Nustekar", a: "N", loc: "Chimbel", pa: 800, durMin: 75, openH: 12.5, closeH: 22.5, hrs: "12:30–3:30, 7:30–10:30 · closed Tue", ord: "Tiger prawns tandoor, mackerel rava fry", note: "Goan seafood on the Kadamba bypass.", q: "Susegado Nustekar, Chimbel, Goa" },
    { id: "f-laceres", n: "La Ceres all-day kitchen", a: "N", loc: "Candolim", pa: 700, durMin: 75, openH: 8, closeH: 23, hrs: "8 am–11 pm", ord: "Prawn curry rice, pork sorpotel", note: "Rooftop kitchen near Candolim beach.", q: "La Ceres, Candolim, Goa" },
    { id: "f-ccrave", n: "Coastal Crave", a: "N", loc: "Candolim", pa: 900, durMin: 75, openH: 9, closeH: 24, hrs: "9 am–midnight", ord: "Fish curry rice, seafood thali", note: "Goan seafood with live music.", q: "Coastal Crave, Candolim, Goa" },
    { id: "f-greenl", n: "Greenland Bistro", a: "N", loc: "Saligao", pa: 500, durMin: 60, openH: 8, closeH: 23, hrs: "8 am–11 pm", ord: "Cappuccino, Korean bun, all-day breakfast", note: "Calm café overlooking green fields.", q: "Greenland Bistro, Saligao, Goa" },
    { id: "f-shamaai", n: "Shamaai's Goan Food Restobar", a: "N", loc: "Candolim", pa: 650, durMin: 75, openH: 12, closeH: 23, hrs: "Noon–11 pm · closed Tue", ord: "Fish thali, prawn curry rice", note: "Home-style Goan food outdoors.", q: "Shamaai's Goan Food Restobar, Candolim, Goa" },
    { id: "f-bayview", n: "Bayview Shack", a: "N", loc: "Candolim", pa: 700, durMin: 75, openH: 9, closeH: 24, hrs: "9 am–midnight", ord: "Crab lollipops, chilli calamari", note: "Beachfront sunset shack; cash or UPI.", q: "Bayview Shack, Candolim Beach, Goa" },
    { id: "f-fhut", n: "Fisherman's Hut shack", a: "N", loc: "Candolim", pa: 800, durMin: 75, openH: 9, closeH: 24, hrs: "9 am–midnight", ord: "Fresh catch, butter garlic prawns", note: "Sunset beach shack with clean toilets.", q: "Fisherman's Hut Shack, Candolim, Goa" },
    { id: "f-azura", n: "Azura The Fish Grill", a: "N", loc: "Candolim", pa: 600, durMin: 75, openH: 9, closeH: 23, hrs: "9 am–11 pm", ord: "King fish thali, seafood platter", note: "Relaxed grill near the beach.", q: "Azura The Fish Grill, Candolim, Goa" },
    { id: "f-bamboo", n: "Bending Bamboos", a: "N", loc: "Candolim", pa: 900, durMin: 75, openH: 12, closeH: 24.5, hrs: "Noon–4, 7–12:30", ord: "Tandoori platter, Goan curries", note: "Open-air garden restaurant.", q: "Bending Bamboos, Candolim, Goa" },
    { id: "f-curryh", n: "The Curry House", a: "N", loc: "Sinquerim", pa: 600, durMin: 75, openH: 11, closeH: 27, hrs: "11 am–3 am", ord: "Tandoori king prawn, dal tadka", note: "Lively North Indian restaurant.", q: "The Curry House, Sinquerim, Goa" },
    { id: "f-jungle", n: "Jungle Café", a: "N", loc: "Sangolda", pa: 700, durMin: 75, openH: 9, closeH: 24.5, hrs: "9 am–12:30 am", ord: "Ros omelette with poi, seafood pasta", note: "Leafy open-air café with rooftop.", q: "Jungle Cafe, Sangolda, Goa" },
    { id: "f-antonio", n: "Cafe Antonio", a: "N", loc: "Anjuna beach", pa: 900, durMin: 75, openH: 9, closeH: 26, hrs: "9 am–2 am", ord: "Squid, fresh seafood, tandoori chicken", note: "Beachfront rooftop with sunset views.", q: "Cafe Antonio, Anjuna Beach, Goa" },
    { id: "f-mermaid", n: "Mermaid Restaurant", a: "N", loc: "Candolim", pa: 800, durMin: 75, openH: 11, closeH: 23, hrs: "Mon–Sat 11–2, 6–11 · Sun dinner", ord: "Seafood, homemade desserts", note: "Small family-run place.", q: "Mermaid Restaurant, Candolim, Goa" },
    { id: "f-andhra", n: "Andhra Bhojanam", a: "N", loc: "Calangute", pa: 250, durMin: 60, openH: 7, closeH: 23.5, hrs: "7 am–11:30 pm", ord: "Masala dosa, idli vada, Andhra meals", note: "Simple, budget South Indian.", q: "Andhra Bhojanam, Calangute, Goa" },
    { id: "f-fishh", n: "Fish House", a: "N", loc: "Calangute", pa: 300, durMin: 60, openH: 12, closeH: 17, hrs: "Noon–5 pm (lunch only)", ord: "Fish thali, prawn thali", note: "Budget lunch thali (~₹240–300).", q: "Fish House, Calangute, Goa" },
    { id: "f-bleaf", n: "Banana Leaf", a: "N", loc: "Candolim", pa: 350, durMin: 60, openH: 8, closeH: 23, hrs: "8 am–11 pm", ord: "Neer dosa, filter coffee, thali", note: "Clean pure-veg South Indian.", q: "Banana Leaf, Candolim, Goa" },
    { id: "f-infant", n: "Infantaria", a: "N", loc: "Calangute", pa: 450, durMin: 60, openH: 7.5, closeH: 23, hrs: "7:30 am–11 pm", ord: "Ros omelette, cinnamon roll, bebinca", note: "Famous Goan bakery-café.", q: "Infantaria, Calangute, Goa" },
    { id: "f-navtara", n: "Navtara Veg", a: "N", loc: "Calangute", pa: 350, durMin: 60, openH: 8, closeH: 24.5, hrs: "8 am–12:30 am", ord: "Benne dosa, mushroom xacuti, jaggery tea", note: "Pure-veg breakfast & meals.", q: "Navtara Veg, Calangute, Goa" },
    { id: "f-tato", n: "Cafe Tato", a: "N", loc: "Patto, Panjim", pa: 250, durMin: 45, openH: 8, closeH: 21, hrs: "8 am–9 pm", ord: "Patal bhaji with pao, idli sambar", note: "Vegetarian Goan café since 1913.", q: "Cafe Tato, Patto, Panjim, Goa" },
    { id: "f-souza", n: "Souza Lobo", a: "N", loc: "Calangute beach", pa: 1000, durMin: 90, openH: 12, closeH: 24, hrs: "Noon–midnight", ord: "Crab xacuti, prawn balchão", note: "Beachfront seafood since 1932.", q: "Souza Lobo, Calangute, Goa" },
    { id: "f-floren", n: "Florentine’s", a: "N", loc: "Saligao", pa: 700, durMin: 75, openH: 11.5, closeH: 23, hrs: "11:30–3:30, 6:30–11 · closed Mon", ord: "Chicken cafreal, serradura", note: "Classic Goan-Portuguese kitchen.", q: "Florentine's, Saligao, Goa" },
    { id: "f-mums", n: "Mum’s Kitchen", a: "N", loc: "Miramar", pa: 1300, durMin: 90, openH: 12, closeH: 23, hrs: "Noon–11 pm · book ahead", ord: "Crab curry, pork sorpotel, fish cutlets", note: "Traditional Goan-Portuguese recipes.", q: "Mum's Kitchen, Miramar, Goa" },
    { id: "f-viva", n: "Viva Panjim", a: "N", loc: "Fontainhas, Panjim", pa: 800, durMin: 90, openH: 12, closeH: 23, hrs: "Noon–11 pm", ord: "Prawn curry rice, chicken cafreal", note: "Heritage house kitchen in Fontainhas.", q: "Viva Panjim, Fontainhas, Goa" },
    { id: "f-seven", n: "Seven Rivers Brewing Co", a: "N", loc: "Sinquerim", pa: 1000, durMin: 90, openH: 11, closeH: 23, hrs: "11 am–11 pm · closed Mon", ord: "Kokum Gose & Poi Lager sampler", note: "Craft brewery in a garden setting.", q: "Seven Rivers Brewing Co, Sinquerim, Goa" },

    { id: "f-martin", n: "Martin’s Corner", a: "S", loc: "Betalbatim", pa: 900, durMin: 90, openH: 11.5, closeH: 23.5, hrs: "11:30–4, 6:30–11:30", ord: "Prawn balchão, crab masala, bebinca", note: "Classic Goan dinner; book ahead.", q: "Martin's Corner, Betalbatim, Goa" },
    { id: "f-avontade", n: "À Vontade", a: "S", loc: "Quepem", pa: 450, durMin: 75, openH: 12, closeH: 22.5, hrs: "Lunch till 3:30 · dinner from 7", ord: "Goan fish thali, kingfish & squid fry", note: "Local favourite near Palácio do Deão.", q: "A Vontade Family Restaurant, Quepem, Goa" },
    { id: "f-pent", n: "Pentagon", a: "S", loc: "Majorda", pa: 600, durMin: 90, openH: 12, closeH: 23.5, hrs: "Noon–11:30 pm", ord: "Butter garlic crab, Goan curries", note: "Garden restaurant with live music.", q: "Pentagon Restaurant, Majorda, Goa" },
    { id: "f-zeebop", n: "Zeebop by the Sea", a: "S", loc: "Utorda", pa: 1000, durMin: 90, openH: 11, closeH: 23, hrs: "11 am–11 pm", ord: "Tandoori pomfret, stuffed crab", note: "Seafood tables on Utorda beach.", q: "Zeebop by the Sea, Utorda, Goa" },
    { id: "f-longu", n: "Longuinhos", a: "S", loc: "Margao", pa: 400, durMin: 60, openH: 8.5, closeH: 23, hrs: "8:30 am–11 pm", ord: "Sausage rolls, prawn curry rice, custard", note: "Old-school Goan café since 1950.", q: "Longuinhos, Margao, Goa" },
    { id: "f-goodf", n: "Goodfellas", a: "S", loc: "Benaulim", pa: 800, durMin: 90, openH: 13, closeH: 23.5, hrs: "1–3:30 (no Fri lunch), 7–11:30", ord: "Wood-fired pizza, pasta, cheesecake", note: "Popular Italian spot; book ahead.", q: "Goodfellas, Benaulim, Goa" },
    { id: "f-sdeck", n: "The Southern Deck", a: "S", loc: "Benaulim", pa: 1200, durMin: 90, openH: 8.5, closeH: 25, hrs: "8:30 am–1 am", ord: "Beach breakfast, mezze platter", note: "Beachfront bistro with sunset views.", q: "The Southern Deck, Benaulim, Goa" },
    { id: "f-fishw", n: "Fisherman’s Wharf", a: "S", loc: "Cavelossim", pa: 1000, durMin: 90, openH: 12.5, closeH: 23.5, hrs: "12:30–11:30 pm", ord: "Butter garlic prawns, kingfish masala", note: "Seafood on the bank of the Sal river.", q: "Fisherman's Wharf, Cavelossim, Goa" },
    { id: "f-vsq", n: "Village Square, ITC Grand Goa", a: "S", loc: "Arossim", pa: 2000, durMin: 120, openH: 18, closeH: 23, isDinner: true, hrs: "Evening", ord: "Seven open-air eateries", note: "Good variety for mixed groups.", q: "ITC Grand Goa, Arossim" },
    { id: "f-cavat", n: "Cavatina", a: "S", loc: "Benaulim", pa: 2500, durMin: 120, openH: 12.5, closeH: 23, hrs: "12:30–3, 7–11 · closed Mon", ord: "Modern Goan plates, crab cakes", note: "Chef Avinash Martins (~₹2,500/person est.).", q: "Cavatina, Benaulim, Goa" },
    { id: "f-pedro", n: "Pedro’s", a: "S", loc: "Benaulim beach", pa: 700, durMin: 75, openH: 9.5, closeH: 25, hrs: "9:30 am–1 am", ord: "Fish thali, butter garlic prawns", note: "Right on Benaulim sand.", q: "Pedro's, Benaulim Beach, Goa" },
    { id: "f-casav", n: "Casa Varca, Sterling Varca", a: "S", loc: "Varca", pa: 900, durMin: 75, openH: 7.5, closeH: 22.5, hrs: "7:30 am–10:30 pm", ord: "Buffet, ros omelette with poi", note: "Easy parking (~₹900/person est.).", q: "Sterling Goa Varca" }
  ],

  drinks: [
    ["Cashew feni", true, "Goa's signature spirit distilled from cashew fruit. Try tastings at Cazulo (Cansaulim, book ahead) or Adinco Distilleries (Chandor, Mon–Sat)."],
    ["Urrak", true, "Lighter first distillate of cashew feni. Seasonal — made March to May only, unlikely in December."],
    ["Local craft beer", true, "Seven Rivers Brewing Co in Sinquerim brews Kokum Gose and Poi Lager (closed Mondays)."],
    ["Goan port wine", true, "Sweet red wine sold widely across Goan wine shops, popular at Christmas."],
    ["Kokum cooler", false, "Sweet-sour red fruit drink; look for kokum mojito or mocktail versions."],
    ["Sol kadhi", false, "Pink kokum and coconut-milk drink traditionally served with Goan fish thalis."],
    ["Tender coconut", false, "Fresh from beach stalls across North and South Goa."]
  ],

  costs: {
    tollsOneWay: { lo: 600, hi: 900, note: "NH48 estimate — published figures differ" },
    evPerKwh: { lo: 18, hi: 26 },
    evRefKm: 621,
    evRefKwh: { lo: 100, hi: 120 },
    roadFoodPerMeal: { lo: 150, hi: 400, note: "Estimate" },
    goaFoodPerMeal: {
      local: { label: "Local / thali", lo: 150, hi: 350 },
      shack: { label: "Beach shack", lo: 400, hi: 800 },
      rest: { label: "Restaurant", lo: 1200, hi: 2500 }
    },
    activities: [
      { id: "ws", label: "Water sports", lo: 1000, hi: 2500 },
      { id: "scuba", label: "Scuba diving", lo: 3000, hi: 5000 },
      { id: "dolphin", label: "Dolphin boat trip", lo: 400, hi: 800 },
      { id: "cruise", label: "Mandovi sunset cruise", lo: 400, hi: 800 },
      { id: "dudh", label: "Dudhsagar jeep seat", lo: 600, hi: 1000 },
      { id: "casino", label: "Casino entry package", lo: 3000, hi: 6000 },
      { id: "raft", label: "Dandeli rafting", lo: 700, hi: 1650, onlyRoute: "dandeli" },
      { id: "safari", label: "Dandeli safari", lo: 650, hi: 650, onlyRoute: "dandeli" }
    ]
  },

  sources: [
    { label: "Tolls (Bengaluru–Goa): Travelit", url: "https://travelit.in/tolls/bangalore-to-goa" },
    { label: "Tolls & road trip cost: Kalqlater", url: "https://kalqlater.com/road-trip-cost/bangalore-to-goa" },
    { label: "Hampi stays: Explore Karnataka", url: "https://explorekarnataka.in/where-to-stay-in-hampi/" },
    { label: "Gokarna stays: Explore Karnataka", url: "https://explorekarnataka.in/where-to-stay-in-gokarna/" },
    { label: "Dandeli stays & activities: Dandeli Hub", url: "https://dandelihub.com/dandeli-price/" },
    { label: "Goa stays, food & activities: Vibrant Holiday", url: "https://vibrant.holiday/goa-trip-cost" },
    { label: "Statiq Autocharge guide", url: "https://statiq.in/blog/ev-charging-simplified-with-autocharge/" },
    { label: "Jio-bp pulse FAQ", url: "https://www.jiobp.com/products-and-services/EV-charging" },
    { label: "EV Auto India network comparison", url: "https://evautoindia.co.in/ev-charging-networks-india-compared-tata-power-statiq-chargezone-jio-bp-zeon-bolt-2026" },
    { label: "Jungle Lodges — River Tern Lodge", url: "https://www.junglelodges.com/resort/river-tern-lodge/" }
  ],

  caveats: [
    "Restaurant and place opening hours and charger statuses come from Google Maps, PlugShare and operator apps as of the snapshot date. Check them live before you go.",
    "Charger uptime changes daily. Stations marked working carry their check date from PlugShare or operator apps (Aug–Dec 2026). Check live status the evening before each leg.",
    "Closed chargers are shown for awareness and blocked from selection so you do not accidentally route to them.",
    "Road conditions are seasonal. Anmod, Chorla, Gersoppa and Yellapur–Ankola ghats can deteriorate rapidly during and after monsoon.",
    "Jog Falls and Goa's forest waterfalls run thin by late December. Galgibaga turtle nests are fenced, with hatchlings usually emerging mid-January. Urrak is seasonal (March–May).",
    "Road food (₹150–400/person/meal) and Shivamogga stays (₹1,500–4,000/room/night) are rough estimates with no single published source — check before booking.",
    "Peak year-end dates ({PEAK_WINDOW}) push Goa rates to 2–3× and Gokarna to ~2×. Following the Dec 2025 Arpora club fire, North Goa restricted fireworks at hotels, shacks and clubs — verify current local rules if visiting for New Year's Eve."
  ]
};
