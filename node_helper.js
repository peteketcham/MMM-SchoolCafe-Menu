/* MMM-SchoolCafe node_helper
 * Fetches daily menus from SchoolCafe (PrimeroEdge) public calendar API.
 * Runs server-side so there are no CORS issues.
 */
const NodeHelper = require("node_helper");
const Log = require("logger");

const BASE = "https://webapis.schoolcafe.com/api/CalendarView";
const LEGACY_BASE = "https://apis.schoolcafe.com/api/CalendarView";

function fmtDate(d) {
  // SchoolCafe expects MM/DD/YYYY
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${mm}/${dd}/${d.getFullYear()}`;
}

async function getJson(url) {
  const res = await fetch(url, {
    headers: { Accept: "application/json", "User-Agent": "MagicMirror MMM-SchoolCafe" }
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  const text = await res.text();
  if (!text || text === "{}" || text === "[]") return {};
  return JSON.parse(text);
}

/* Normalise whatever SchoolCafe returns into { CATEGORY: ["item", ...] } */
function normalise(raw) {
  const out = {};
  if (!raw || typeof raw !== "object") return out;

  // Shape A (most common): { "ENTREE": [ {MenuItemDescription: "..."}, ...], ... }
  if (!Array.isArray(raw)) {
    for (const [cat, items] of Object.entries(raw)) {
      if (!Array.isArray(items)) continue;
      const names = items
        .map((i) => (typeof i === "string" ? i : i.MenuItemDescription || i.ItemName || i.Name))
        .filter(Boolean);
      if (names.length) out[cat] = [...new Set(names)];
    }
    return out;
  }

  // Shape B: flat array of items each carrying a category field
  for (const i of raw) {
    const cat = i.Category || i.MenuCategory || i.CategoryName || "MENU";
    const name = i.MenuItemDescription || i.ItemName || i.Name;
    if (!name) continue;
    (out[cat] ||= []).includes(name) || out[cat].push(name);
  }
  return out;
}

async function fetchDay(school, date, mealType) {
  const common = {
    SchoolId: school.schoolId,
    ServingDate: fmtDate(date),
    ServingLine: school.servingLine || "All Lines",
    MealType: mealType
  };

  // Preferred: grade-aware endpoint used by the current SchoolCafe web app
  const q1 = new URLSearchParams({ ...common, Grade: school.grade || "", PersonId: "null" });
  try {
    return normalise(await getJson(`${BASE}/GetDailyMenuitemsByGrade?${q1}`));
  } catch (e) {
    Log.warn(`[MMM-SchoolCafe] grade endpoint failed (${e.message}); trying legacy endpoint`);
  }
  const q2 = new URLSearchParams(common);
  return normalise(await getJson(`${LEGACY_BASE}/GetDailyMenuitems?${q2}`));
}

module.exports = NodeHelper.create({
  start() {
    Log.log("[MMM-SchoolCafe] helper started");
  },

  async socketNotificationReceived(notification, payload) {
    if (notification !== "SCHOOLCAFE_FETCH") return;
    const { id, schools, dates, mealType, hideCategories } = payload;
    const hide = new Set((hideCategories || []).map((c) => c.toUpperCase()));

    const results = [];
    for (const school of schools) {
      const days = [];
      for (const iso of dates) {
        const date = new Date(iso);
        try {
          const menu = await fetchDay(school, date, mealType);
          for (const cat of Object.keys(menu)) if (hide.has(cat.toUpperCase())) delete menu[cat];
          days.push({ date: iso, menu });
        } catch (e) {
          Log.error(`[MMM-SchoolCafe] ${school.name}: ${e.message}`);
          days.push({ date: iso, menu: {}, error: e.message });
        }
      }
      results.push({ name: school.name, days });
    }
    this.sendSocketNotification("SCHOOLCAFE_DATA", { id, results });
  }
});
