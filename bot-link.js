/* WaBot Pro — adds a link to the AI bot page inside the dashboard sidebar */
(function () {
  var LABEL = "\u{1F916} البوت الذكي";
  function addLink() {
    if (document.getElementById("bot-brain-link")) return true;
    var anchor = document.querySelector('aside a[href="/settings"]')
      || document.querySelector('nav a[href="/settings"]')
      || document.querySelector('a[href="/settings"]');
    if (!anchor || !anchor.parentNode) return false;
    var a = document.createElement("a");
    a.id = "bot-brain-link";
    a.href = "/bot-settings";
    a.className = anchor.className;
    a.textContent = LABEL;
    anchor.parentNode.insertBefore(a, anchor.nextSibling);
    return true;
  }
  if (!addLink()) {
    var tries = 0;
    var timer = setInterval(function () {
      tries++;
      if (addLink() || tries > 60) clearInterval(timer);
    }, 300);
  }
  setTimeout(function () {
    if (document.getElementById("bot-brain-link")) return;
    var a = document.createElement("a");
    a.id = "bot-brain-link";
    a.href = "/bot-settings";
    a.textContent = LABEL;
    a.style.cssText = "position:fixed;bottom:18px;left:18px;z-index:99999;background:#25D366;color:#06281a;padding:11px 16px;border-radius:999px;font:600 14px system-ui;text-decoration:none;box-shadow:0 8px 24px rgba(0,0,0,.4)";
    document.body.appendChild(a);
  }, 9000);
})();
