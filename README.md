# MMM-SchoolCafe

MagicMirror² module that shows school lunch (or breakfast) menus from **SchoolCafé** (PrimeroEdge), the system Minneapolis Public Schools uses. It supports several kids/schools, skips weekends, and after 1 pm it moves on to showing the next school day's menu.

No API key is needed. The module calls the same public calendar endpoints the SchoolCafé website uses. Those endpoints aren't documented and SchoolCafé could change them.

## Install

```bash
cd ~/MagicMirror/modules
# copy/unzip this folder here as MMM-SchoolCafe
```
There are no npm dependencies. It needs Node 18+ for built-in `fetch`, and any current MagicMirror already runs on that.

## Finding your SchoolId

SchoolCafé identifies each school by a GUID.

1. Go to https://www.schoolcafe.com, choose **Minneapolis Public Schools**, open **Menus**, and pick your kid's school (and grade, if it asks).
2. Open the browser dev tools → **Network** tab, filter for `GetDailyMenuitems`.
3. Click a day. The request URL contains `SchoolId=xxxxxxxx-xxxx-…`, along with the `Grade` and `ServingLine` values the site uses. Copy them.

The SchoolId identifies a **school**, not a student. It's the same for every family at that school, and the module never needs a login, a student ID, or a `PersonId`.

Test it from the mirror:
```bash
node modules/MMM-SchoolCafe/find-school.js <schoolId> 12/18/2026 05
```

## Config

```js
{
  module: "MMM-SchoolCafe",
  position: "top_left",
  header: "School Lunch",
  config: {
    schools: [
      { name: "Kid 1", schoolId: "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx", grade: "05" },
      { name: "Kid 2", schoolId: "yyyyyyyy-yyyy-yyyy-yyyy-yyyyyyyyyyyy", grade: "07" }
    ],
    mealType: "Lunch",       // or "Breakfast"
    days: 1,                 // school days to show
    switchToNextDayAt: 13,   // hour after which it shows tomorrow
    hideCategories: ["MILK", "CONDIMENTS"],
    categoryLabels: { "ENTREE": "Main" }
  }
}
```

| Option | Default | Notes |
|---|---|---|
| `schools` | `[]` | `name`, `schoolId` (required), `grade` (e.g. `"05"`, `"K"`), `servingLine` (default `"All Lines"`) |
| `mealType` | `"Lunch"` | Must match SchoolCafé's name for the meal |
| `days` | `1` | Number of upcoming school days |
| `switchToNextDayAt` | `13` | 24h hour |
| `skipWeekends` | `true` | |
| `hideCategories` | milk, condiments, beverage | Case-insensitive |
| `categoryLabels` | `{}` | Rename categories |
| `showCategories` | `true` | Show the category column |
| `maxItemsPerCategory` | `4` | |
| `updateInterval` | 1 hour | ms |

## Privacy and security notes

- **No credentials.** The module only uses SchoolCafé's anonymous menu endpoints. Don't add cookies, tokens or account details to it.
- **Keep your `config.js` out of git.** It holds your kids' names, schools and grades. Use placeholders like `"Kid 1"` if you share your config.
- **What leaves your network:** your mirror's IP address, plus the SchoolId, grade and date, go to `webapis.schoolcafe.com` (and `apis.schoolcafe.com` as a fallback). Nothing else is sent, and nothing goes anywhere else.
- **Be gentle with the API.** Responses are cached for 30 minutes, and the module won't poll more often than every 15 minutes.
- **Hardening:** requests to the helper are validated (GUID SchoolIds, capped list sizes), fetches time out after 15 s, oversized responses are rejected, and menu text is rendered with `textContent`, never as HTML.

## Disclaimer

This is an unofficial community module. It isn't affiliated with or endorsed by SchoolCafé, Cybersoft/PrimeroEdge, or any school district. It relies on undocumented endpoints that can change or disappear at any time. Check SchoolCafé's terms of use before relying on it.

## Troubleshooting
- **"No menu posted"** on a school day: check `servingLine` and `grade` against the request the website makes. Some schools use `"Regular"` or a named line instead of `"All Lines"`.
- Check the MagicMirror logs (`pm2 logs`) for `[MMM-SchoolCafe]` lines.
