let theme = "prism";
let font = "system";
try {
  const saved = localStorage.getItem("bonsai-local-theme");
  if (["prism", "black", "white"].includes(saved)) theme = saved;
  if (localStorage.getItem("bonsai-local-font") === "inter") font = "inter";
} catch {}
document.documentElement.dataset.theme = theme;
document.documentElement.dataset.font = font;
document.documentElement.style.colorScheme = theme === "white" ? "light" : "dark";
