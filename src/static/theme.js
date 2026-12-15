// applied before first paint so a saved theme doesn't flash
try { const t = localStorage.getItem('tools-theme'); if (t) document.documentElement.dataset.theme = t; } catch {}
