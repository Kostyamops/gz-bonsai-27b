      let theme = "green";
      try {
        const saved = localStorage.getItem("bonsai-local-theme");
        theme = ["white", "green", "black"].includes(saved) ? saved : "green";
      } catch {}
      document.documentElement.dataset.theme = theme;
      document.documentElement.style.colorScheme = theme === "black" ? "dark" : "light";
