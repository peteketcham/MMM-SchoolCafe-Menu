#!/usr/bin/env node
/* Helper: test a SchoolCafe SchoolId and print a day's menu.
 *
 *   node find-school.js <schoolId> [MM/DD/YYYY] [grade] [mealType] [servingLine]
 *
 * Get <schoolId> from the SchoolCafe website (see README, "Finding your SchoolId").
 */
const [schoolId, date, grade = "", meal = "Lunch", line = "All Lines"] = process.argv.slice(2);
if (!schoolId) {
  console.error("usage: node find-school.js <schoolId> [MM/DD/YYYY] [grade] [mealType] [servingLine]");
  process.exit(1);
}
if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(schoolId)) {
  console.error("schoolId should look like xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx");
  process.exit(1);
}
const d = new Date();
const servingDate =
  date || `${String(d.getMonth() + 1).padStart(2, "0")}/${String(d.getDate()).padStart(2, "0")}/${d.getFullYear()}`;

const urls = [
  "https://webapis.schoolcafe.com/api/CalendarView/GetDailyMenuitemsByGrade?" +
    new URLSearchParams({ SchoolId: schoolId, ServingDate: servingDate, ServingLine: line, MealType: meal, Grade: grade, PersonId: "null" }),
  "https://apis.schoolcafe.com/api/CalendarView/GetDailyMenuitems?" +
    new URLSearchParams({ SchoolId: schoolId, ServingDate: servingDate, ServingLine: line, MealType: meal })
];

(async () => {
  for (const url of urls) {
    console.log(`\nGET ${url}`);
    try {
      const res = await fetch(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(15000) });
      const body = await res.text();
      console.log(`HTTP ${res.status}`);
      console.log(body.length > 3000 ? body.slice(0, 3000) + "\n…(truncated)" : body);
    } catch (e) {
      console.log(`error: ${e.message}`);
    }
  }
})();
