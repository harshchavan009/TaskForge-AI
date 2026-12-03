(function () {
  try {
    var stored = localStorage.getItem("taskforge_theme") || "dark";
    var resolved = stored;
    if (stored === "system") {
      resolved = window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    }
    if (resolved !== "light" && resolved !== "dark") {
      resolved = "dark";
    }
    var root = document.documentElement;
    root.dataset.theme = resolved;
    if (resolved === "dark") {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
  } catch (e) {
    document.documentElement.dataset.theme = "dark";
    document.documentElement.classList.add("dark");
  }
})();
