/* WaBot Pro — adds links to the AI bot page and the connections page inside the dashboard sidebar */
(function () {
  var LINKS = [
    { id: "bot-connections-link", href: "/connections", label: "\u{1F50C} توصيل البوت" },
    { id: "bot-brain-link", href: "/bot-settings", label: "\u{1F916} البوت الذكي" }
  ];
  function addLinks() {
    var anchor = document.querySelector('aside a[href="/settings"]')
      || document.querySelector('nav a[href="/settings"]')
      || document.querySelector('a[href="/settings"]');
    if (!anchor || !anchor.parentNode) return false;
    var after = anchor;
    for (var i = 0; i < LINKS.length; i++) {
      var cfg = LINKS[i];
      var existing = document.getElementById(cfg.id);
      if (existing) { after = existing; continue; }
      var a = document.createElement("a");
      a.id = cfg.id;
      a.href = cfg.href;
      a.className = anchor.className;
      a.textContent = cfg.label;
      after.parentNode.insertBefore(a, after.nextSibling);
      after = a;
    }
    return true;
  }
  if (!addLinks()) {
    var tries = 0;
    var timer = setInterval(function () {
      tries++;
      if (addLinks() || tries > 60) clearInterval(timer);
    }, 300);
  }
  setTimeout(function () {
    if (document.getElementById("bot-brain-link")) return;
    var wrap = document.createElement("div");
    wrap.style.cssText = "position:fixed;bottom:18px;left:18px;z-index:99999;display:flex;gap:8px;flex-direction:column";
    for (var i = 0; i < LINKS.length; i++) {
      var a = document.createElement("a");
      a.href = LINKS[i].href;
      a.textContent = LINKS[i].label;
      a.style.cssText = "background:#25D366;color:#06281a;padding:11px 16px;border-radius:999px;font:600 14px system-ui;text-decoration:none;box-shadow:0 8px 24px rgba(0,0,0,.4)";
      wrap.appendChild(a);
    }
    document.body.appendChild(wrap);
  }, 9000);
})();
