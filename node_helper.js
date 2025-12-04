const NodeHelper = require("node_helper");
const fetch = require("node-fetch"); // Valid for MM versions < 2.26. For newer, built-in fetch might work or use dynamic import.

module.exports = NodeHelper.create({
  start: function () {
    console.log("MMM-SchoolCafeMenu helper started...");
  },

  socketNotificationReceived: function (notification, payload) {
    if (notification === "GET_MENU_DATA") {
      this.fetchMenuData(payload);
    }
  },

  fetchMenuData: async function (config) {
    const results = [];
    const baseUrl = "https://webapis.schoolcafe.com/api/CalendarView/GetDailyMenuitemsByGrade";

    // Loop for the next 'daysToFetch' days
    for (let i = 0; i < config.daysToFetch; i++) {
      let date = new Date();
      date.setDate(date.getDate() + i);

      // Skip weekends if you want strictly school days (Optional logic)
      // if (date.getDay() === 0 || date.getDay() === 6) continue;

      // Format Date as MM/DD/YYYY for the API
      let formattedDate = encodeURIComponent(
        ("0" + (date.getMonth() + 1)).slice(-2) + "/" +
        ("0" + date.getDate()).slice(-2) + "/" +
        date.getFullYear()
      );

      const queryParams = new URLSearchParams({
        SchoolId: config.schoolId,
        ServingDate: decodeURIComponent(formattedDate), // URLSearchParams encodes it, so we pass decoded
        ServingLine: config.servingLine,
        MealType: config.mealType,
        Grade: config.grade,
        PersonId: "null"
      });

      // Manually constructing URL to ensure exact format matching user's request if needed
      // But URLSearchParams is safer. Note: The API expects MM/DD/YYYY.

      const url = `${baseUrl}?SchoolId=${config.schoolId}&ServingDate=${formattedDate}&ServingLine=${config.servingLine}&MealType=${config.mealType}&Grade=${config.grade}&PersonId=null`;

      try {
        const response = await fetch(url);
        if (response.ok) {
          const data = await response.json();
          // The API returns the list of items directly
          results.push({
            date: date.toISOString(),
            items: data // Assuming data is the array of items containing MenuItemDescription
          });
        }
      } catch (error) {
        console.error("MMM-SchoolCafeMenu Error fetching date " + formattedDate, error);
      }
    }

    this.sendSocketNotification("MENU_DATA_RESULT", results);
  }
});