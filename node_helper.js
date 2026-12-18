/* MMM-SchoolCafe node_helper
 * Fetches daily menus from SchoolCafe's (PrimeroEdge) public calendar API.
 * Runs server-side so there are no CORS issues.
 *
 * Everything arriving over the socket is treated as untrusted: MagicMirror's
 * socket.io endpoint is reachable by any client allowed by ipWhitelist.
 */
const NodeHelper = require("node_helper");
const Log = require("logger");

const BASE = "https://webapis.schoolcafe.com/api/CalendarView";
const LEGACY_BASE = "https://apis.schoolcafe.com/api/CalendarView";

const FETCH_TIMEOUT_MS = 15000;
const MAX_RESPONSE_BYTES = 1024 * 1024; // menus are a few KB; refuse anything silly
const CACHE_TTL_MS = 30 * 60 * 1000;
const MAX_SCHOOLS = 10;
const MAX_DAYS = 10;

const GUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const GRADE_RE = /^[A-Za-z0-9-]{0,4}$/;
const SAFE_TEXT_RE = /^[\w &\/.,()'-]{1,50}$/; // serving line / meal type

const cache = new Map(); // url -> { at, data }

function fmtDate(d) {
  // SchoolCafe expects MM/DD/YYYY
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${mm}/${dd}/${d.getFullYear()}`;
}

async function getJson(url) {
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.data;

  const res = await fetch(url, {
    headers: { Accept: "application/json", "User-Agent": "MagicMirror MMM-SchoolCafe" },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    redirect: "error"
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const len = Number(res.headers.get("content-length") || 0);
  if (len > MAX_RESPONSE_BYTES) throw new Error("response too large");
  const text = await res.text();
  if (text.length > MAX_RESPONSE_BYTES) throw new Error("response too large");

  const data = !text || text === "{}" || text === "[]" ? {} : JSON.parse(text);
  cache.set(url, { at: Date.now(), data });
  if (cache.size > 200) cache.delete(cache.keys().next().value);
  return data;
}

const itemName = (i) =>
  typeof i === "string" ? i : i && typeof i === "object" ? i.MenuItemDescription || i.ItemName || i.Name : null;

/* Normalise whatever SchoolCafe returns into a Map of CATEGORY -> ["item", ...].
 * A Map (not a plain object) so a hostile key like "__proto__" can't do anything. */
function normalise(raw) {
  const out = new Map();
  if (!raw || typeof raw !== "object") return out;
  const add = (cat, name) => {
    if (typeof cat !== "string" || typeof name !== "string" || !name.trim()) return;
    const list = out.get(cat) || [];
    if (!list.includes(name)) list.push(name.slice(0, 200));
    out.set(cat.slice(0, 50), list);
  };

  if (Array.isArray(raw)) {
    // Shape B: flat array of items each carrying a category field
    for (const i of raw) {
      if (i && typeof i === "object") add(i.Category || i.MenuCategory || i.CategoryName || "MENU", itemName(i));
    }
  } else {
    // Shape A (most common): { "ENTREE": [ {MenuItemDescription: "..."}, ...], ... }
    for (const [cat, items] of Object.entries(raw)) {
      if (Array.isArray(items)) for (const i of items) add(cat, itemName(i));
    }
  }
  return out;
}

async function fetchDay(school, date, mealType) {
  const common = {
    SchoolId: school.schoolId,
    ServingDate: fmtDate(date),
    ServingLine: school.servingLine,
    MealType: mealType
  };

  // Preferred: grade-aware endpoint used by the current SchoolCafe web app
  const q1 = new URLSearchParams({ ...common, Grade: school.grade, PersonId: "null" });
  try {
    return normalise(await getJson(`${BASE}/GetDailyMenuitemsByGrade?${q1}`));
  } catch (e) {
    Log.warn(`[MMM-SchoolCafe] grade endpoint failed (${e.message}); trying legacy endpoint`);
  }
  const q2 = new URLSearchParams(common);
  return normalise(await getJson(`${LEGACY_BASE}/GetDailyMenuitems?${q2}`));
}

/* Validate and copy only the fields we use. Returns null if the payload is bad. */
function sanitise(payload) {
  if (!payload || typeof payload !== "object") return null;
  const { id, schools, dates, mealType, hideCategories } = payload;
  if (typeof id !== "string" || id.length > 100) return null;
  if (!Array.isArray(schools) || !Array.isArray(dates)) return null;
  if (typeof mealType !== "string" || !SAFE_TEXT_RE.test(mealType)) return null;

  const cleanSchools = [];
  for (const s of schools.slice(0, MAX_SCHOOLS)) {
    if (!s || typeof s.schoolId !== "string" || !GUID_RE.test(s.schoolId)) {
      Log.error("[MMM-SchoolCafe] skipping school with missing/invalid schoolId (expected a GUID)");
      continue;
    }
    const grade = typeof s.grade === "string" && GRADE_RE.test(s.grade) ? s.grade : "";
    const line =
      typeof s.servingLine === "string" && SAFE_TEXT_RE.test(s.servingLine) ? s.servingLine : "All Lines";
    const name = typeof s.name === "string" ? s.name.slice(0, 50) : "";
    cleanSchools.push({ schoolId: s.schoolId, grade, servingLine: line, name });
  }

  const cleanDates = dates
    .slice(0, MAX_DAYS)
    .filter((d) => typeof d === "string" && !Number.isNaN(Date.parse(d)));

  const hide = new Set(
    (Array.isArray(hideCategories) ? hideCategories : [])
      .filter((c) => typeof c === "string")
      .map((c) => c.toUpperCase())
  );
  return { id, schools: cleanSchools, dates: cleanDates, mealType, hide };
}

module.exports = NodeHelper.create({
  start() {
    Log.log("[MMM-SchoolCafe] helper started");
    this.inFlight = new Set();
  },

  async socketNotificationReceived(notification, payload) {
    if (notification !== "SCHOOLCAFE_FETCH") return;
    const req = sanitise(payload);
    if (!req) {
      Log.error("[MMM-SchoolCafe] ignoring malformed fetch request");
      return;
    }
    // One fetch per module instance at a time (several browsers may be open on the mirror)
    if (this.inFlight.has(req.id)) return;
    this.inFlight.add(req.id);

    try {
      const results = [];
      for (const school of req.schools) {
        const days = [];
        for (const iso of req.dates) {
          try {
            const menu = await fetchDay(school, new Date(iso), req.mealType);
            const plain = Object.create(null);
            for (const [cat, items] of menu) if (!req.hide.has(cat.toUpperCase())) plain[cat] = items;
            days.push({ date: iso, menu: plain });
          } catch (e) {
            Log.error(`[MMM-SchoolCafe] ${school.name || "school"}: ${e.message}`);
            days.push({ date: iso, menu: {}, error: true });
          }
        }
        results.push({ name: school.name, days });
      }
      this.sendSocketNotification("SCHOOLCAFE_DATA", { id: req.id, results });
    } finally {
      this.inFlight.delete(req.id);
    }
  }
});
