document.addEventListener("DOMContentLoaded", () => {
  const toggle = document.getElementById("nav-toggle");
  const nav = document.getElementById("site-nav");
  if (toggle && nav) {
    toggle.addEventListener("click", () => {
      const open = nav.classList.toggle("open");
      toggle.setAttribute("aria-expanded", String(open));
    });
  }
  // Initialize privacy-preserving aggregate analytics across all guide and policy subpages
  import("/js/telemetry.js")
    .then((mod) => {
      if (mod && typeof mod.initAnonymousAnalytics === "function") {
        mod.initAnonymousAnalytics();
      }
    })
    .catch(() => {
      // Gracefully ignore if module import or analytics is blocked by browser settings
    });
});
