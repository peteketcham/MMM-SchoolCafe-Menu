Module.register("MMM-SchoolCafeMenu", {
  defaults: {
    schoolId: "91f8fa1b-0f6d-49c7-a870-39802f08c7e7", // Your specific School ID
    grade: "01",
    mealType: "Lunch",
    servingLine: "Regular",
    daysToFetch: 7, // How many days into the future to look
    updateInterval: 60 * 60 * 1000, // Update every hour
    headerText: "School Lunch Menu"
  },

  start: function () {
    this.menuData = [];
    this.loaded = false;
    this.getData();
    setInterval(() => {
      this.getData();
    }, this.config.updateInterval);
  },

  getData: function () {
    this.sendSocketNotification("GET_MENU_DATA", this.config);
  },

  socketNotificationReceived: function (notification, payload) {
    if (notification === "MENU_DATA_RESULT") {
      this.menuData = payload;
      this.loaded = true;
      this.updateDom();
    }
  },

  getDom: function () {
    var wrapper = document.createElement("div");

    if (!this.loaded) {
      wrapper.innerHTML = "Loading SchoolCafe menu...";
      wrapper.className = "dimmed light small";
      return wrapper;
    }

    if (this.config.headerText) {
      var header = document.createElement("header");
      header.innerHTML = this.config.headerText;
      wrapper.appendChild(header);
    }

    var table = document.createElement("table");
    table.className = "small";

    if (this.menuData.length === 0) {
      wrapper.innerHTML = "No menu data found for the upcoming days.";
      return wrapper;
    }

    this.menuData.forEach((day) => {
      // Only display days that have items
      if (day.items && day.items.length > 0) {
        var row = document.createElement("tr");

        // Date Column
        var dateCell = document.createElement("td");
        dateCell.className = "align-top day-date";
        dateCell.innerHTML = new Date(day.date).toLocaleDateString("en-US", { weekday: 'short', month: 'numeric', day: 'numeric' });
        row.appendChild(dateCell);

        // Menu Items Column
        var itemsCell = document.createElement("td");
        itemsCell.className = "align-top menu-items";

        var ul = document.createElement("ul");
        day.items.forEach((item) => {
          var li = document.createElement("li");
          // Tries MenuItemDescription first, falls back to Name if strictly needed
          li.innerHTML = item.MenuItemDescription || item.Name || "Unknown Item";
          ul.appendChild(li);
        });

        itemsCell.appendChild(ul);
        row.appendChild(itemsCell);
        table.appendChild(row);
      }
    });

    wrapper.appendChild(table);
    return wrapper;
  }
});