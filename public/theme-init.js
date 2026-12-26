      try {
        const saved = localStorage.getItem("bonsai-local-theme");
        const theme = ["green", "black", "white"].includes(saved) ? saved : "green";
        document.documentElement.dataset.theme = theme;
        document.documentElement.style.colorScheme = theme === "black" ? "dark" : "light";
      } catch {}
