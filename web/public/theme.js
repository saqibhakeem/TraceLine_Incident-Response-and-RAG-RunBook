// Runs before the page is drawn, so a dark screen never flashes white
(function () {
  var choice = null;
  try {
    choice = localStorage.getItem("traceline_theme");
  } catch (e) {}
  var dark = choice ? choice === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
  document.documentElement.dataset.theme = dark ? "dark" : "light";
})();
