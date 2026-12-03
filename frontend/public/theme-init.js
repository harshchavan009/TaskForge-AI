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
    var storedPalette = localStorage.getItem("taskforge_palette") || "palette-a";
    if (
      storedPalette !== "palette-a" &&
      storedPalette !== "palette-b" &&
      storedPalette !== "palette-c" &&
      storedPalette !== "palette-d" &&
      storedPalette !== "palette-e" &&
      storedPalette !== "palette-f"
    ) {
      storedPalette = "palette-a";
    }
    var root = document.documentElement;
    root.dataset.theme = resolved;
    root.dataset.palette = storedPalette;
    if (resolved === "dark") {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
  } catch (e) {
    document.documentElement.dataset.theme = "dark";
    document.documentElement.dataset.palette = "palette-a";
    document.documentElement.classList.add("dark");
  }
})();
