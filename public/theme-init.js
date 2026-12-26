      let theme = "prism";
      try {
        const saved = localStorage.getItem("bonsai-local-theme");
        theme = ["prism", "black", "white"].includes(saved) ? saved : "prism";
      } catch {}
      document.documentElement.dataset.theme = theme;
      document.documentElement.style.colorScheme = theme === "white" ? "light" : "dark";
