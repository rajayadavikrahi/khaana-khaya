// Runs before first paint: the saved choice wins, otherwise follow the system setting.
(function () {
  var saved = null;
  try { saved = localStorage.getItem("kk-theme"); } catch (e) {}
  var dark = saved ? saved === "dark" : window.matchMedia("(prefers-color-scheme: dark)").matches;
  document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
})();
