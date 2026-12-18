/* MMM-SchoolCafe
 * Shows school lunch (or breakfast) menus from SchoolCafe on MagicMirror².
 */
Module.register("MMM-SchoolCafe", {
  defaults: {
    // One entry per kid/school. Get schoolId with find-school.js (see README).
    schools: [
      // { name: "Kid 1", schoolId: "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx", grade: "05", servingLine: "All Lines" }
    ],
    mealType: "Lunch",
    days: 1,                 // how many school days to show
    switchToNextDayAt: 13,   // hour (24h) after which "today" rolls to the next school day
    skipWeekends: true,
    hideCategories: ["MILK", "CONDIMENTS", "CONDIMENT", "BEVERAGE"],
    categoryLabels: {},      // e.g. { "ENTREE": "Main", "BREAD/GRAIN": "Grain" }
    showCategories: true,
    maxItemsPerCategory: 4,
    updateInterval: 60 * 60 * 1000, // hourly
    noMenuText: "No menu posted"
  },

  start() {
    this.results = null;
    this.loaded = false;
    this.fetch();
    // Never poll SchoolCafe more often than every 15 minutes, whatever the config says
    setInterval(() => this.fetch(), Math.max(this.config.updateInterval, 15 * 60 * 1000));
    // Refetch early only when the day being shown changes (e.g. after switchToNextDayAt)
    setInterval(() => {
      if (this.servingDates().join() !== this.lastDates) this.fetch();
    }, 10 * 60 * 1000);
  },

  getStyles() {
    return ["MMM-SchoolCafe.css"];
  },

  servingDates() {
    const now = new Date();
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    if (now.getHours() >= this.config.switchToNextDayAt) d.setDate(d.getDate() + 1);
    const out = [];
    while (out.length < this.config.days) {
      const dow = d.getDay();
      if (!this.config.skipWeekends || (dow !== 0 && dow !== 6)) out.push(new Date(d).toISOString());
      d.setDate(d.getDate() + 1);
    }
    return out;
  },

  fetch() {
    const dates = this.servingDates();
    this.lastDates = dates.join();
    this.sendSocketNotification("SCHOOLCAFE_FETCH", {
      id: this.identifier,
      schools: this.config.schools,
      dates,
      mealType: this.config.mealType,
      hideCategories: this.config.hideCategories
    });
  },

  socketNotificationReceived(notification, payload) {
    if (notification !== "SCHOOLCAFE_DATA" || payload.id !== this.identifier) return;
    this.results = payload.results;
    this.loaded = true;
    this.updateDom(500);
  },

  dayLabel(iso) {
    const d = new Date(iso);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const diff = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - today) / 86400000);
    if (diff === 0) return "Today";
    if (diff === 1) return "Tomorrow";
    return d.toLocaleDateString(undefined, { weekday: "long" });
  },

  prettyCategory(cat) {
    if (Object.hasOwn(this.config.categoryLabels, cat)) return String(this.config.categoryLabels[cat]);
    return cat.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
  },

  getHeader() {
    return this.data.header || `School ${this.config.mealType}`;
  },

  getDom() {
    const wrap = document.createElement("div");
    wrap.className = "schoolcafe small";

    if (!this.config.schools.length) {
      wrap.innerHTML = "Add a school in config.js";
      return wrap;
    }
    if (!this.loaded) {
      wrap.innerHTML = "Loading menu…";
      wrap.classList.add("dimmed");
      return wrap;
    }

    const multiSchool = this.results.length > 1;
    for (const school of this.results) {
      const schoolEl = document.createElement("div");
      schoolEl.className = "sc-school";
      if (multiSchool) {
        const h = document.createElement("div");
        h.className = "sc-school-name bright";
        h.textContent = school.name;
        schoolEl.appendChild(h);
      }

      for (const day of school.days) {
        const dayEl = document.createElement("div");
        dayEl.className = "sc-day";
        if (this.config.days > 1 || !multiSchool) {
          const dh = document.createElement("div");
          dh.className = "sc-day-label dimmed";
          dh.textContent = this.dayLabel(day.date);
          dayEl.appendChild(dh);
        }

        const cats = Object.keys(day.menu);
        if (!cats.length) {
          const none = document.createElement("div");
          none.className = "sc-none dimmed";
          none.textContent = this.config.noMenuText;
          dayEl.appendChild(none);
        }
        for (const cat of cats) {
          const row = document.createElement("div");
          row.className = "sc-row";
          if (this.config.showCategories) {
            const c = document.createElement("span");
            c.className = "sc-cat dimmed";
            c.textContent = this.prettyCategory(cat);
            row.appendChild(c);
          }
          const items = document.createElement("span");
          items.className = "sc-items";
          items.textContent = day.menu[cat].slice(0, this.config.maxItemsPerCategory).join(", ");
          row.appendChild(items);
          dayEl.appendChild(row);
        }
        schoolEl.appendChild(dayEl);
      }
      wrap.appendChild(schoolEl);
    }
    return wrap;
  }
});
