      try {
        const saved = localStorage.getItem("bonsai-local-theme");
        const theme = saved === null ? "prism" : ["prism", "green", "black", "white"].includes(saved) ? saved : "green";
        document.documentElement.dataset.theme = theme;
        document.documentElement.style.colorScheme = theme === "black" || theme === "prism" ? "dark" : "light";
      } catch {}
