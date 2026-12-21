/* 跨年邀请 · 共用脚本（转场淡出淡入 / 雪花 / 躲鼠标按钮） */
(function () {
  "use strict";

  function rand(min, max) { return min + Math.random() * (max - min); }

  function boot() {
    requestAnimationFrame(function () { document.body.classList.add("ready"); });
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }

  // 先淡出当前页，再跳转（新页面由 CSS/ready 淡入）
  function go(url) {
    if (document.body.classList.contains("leaving")) return;
    document.body.classList.remove("ready");
    document.body.classList.add("leaving");
    setTimeout(function () { location.href = url; }, 650);
  }

  // 生成雪花（白点）；opts.heartRatio 为“粉色小爱心”占比
  function snow(count, opts) {
    opts = opts || {};
    var heartRatio = opts.heartRatio || 0;
    var frag = document.createDocumentFragment();
    for (var i = 0; i < count; i++) {
      var el = document.createElement("span");
      var isHeart = Math.random() < heartRatio;
      if (isHeart) {
        el.className = "fall-heart";
        el.textContent = "♥";
        el.style.fontSize = rand(8, 16).toFixed(1) + "px";
        el.style.animationDuration = rand(9, 18).toFixed(1) + "s";
      } else {
        el.className = "snow";
        var s = rand(2, 5).toFixed(1);
        el.style.width = s + "px";
        el.style.height = s + "px";
        el.style.animationDuration = rand(9, 22).toFixed(1) + "s";
      }
      el.style.left = rand(0, 100).toFixed(2) + "vw";
      el.style.animationDelay = (-rand(0, 20)).toFixed(1) + "s";
      el.style.setProperty("--drift", rand(-45, 45).toFixed(0) + "px");
      el.style.opacity = (isHeart ? rand(0.45, 0.85) : rand(0.35, 0.85)).toFixed(2);
      frag.appendChild(el);
    }
    document.body.appendChild(frag);
  }

  // 把元素随机挪到视口内别处（避开 avoid 里的元素）
  function moveRandom(el, avoid) {
    el.classList.add("moved");
    var w = el.offsetWidth || 80;
    var h = el.offsetHeight || 40;
    var vw = window.innerWidth;
    var vh = window.innerHeight;
    var pad = 14;
    var rects = (avoid || []).map(function (n) { return n.getBoundingClientRect(); });
    var x = pad, y = pad, ok = false;
    for (var tries = 0; tries < 60; tries++) {
      x = rand(pad, Math.max(pad, vw - w - pad));
      y = rand(pad, Math.max(pad, vh - h - pad));
      ok = true;
      for (var i = 0; i < rects.length; i++) {
        var r = rects[i];
        if (x < r.right + 28 && x + w > r.left - 28 && y < r.bottom + 28 && y + h > r.top - 28) {
          ok = false;
          break;
        }
      }
      if (ok) break;
    }
    el.style.left = x + "px";
    el.style.top = y + "px";
    return ok;
  }

  // 绑定“一碰就跑”：桌面 hover / 移动端点击，都不执行原点击动作
  function bindEvade(el, avoid) {
    var last = 0;
    function flee() {
      var now = Date.now();
      if (now - last < 100) return;
      last = now;
      moveRandom(el, avoid);
    }
    el.addEventListener("pointerenter", flee);
    el.addEventListener("mousemove", flee);
    el.addEventListener("touchstart", flee, { passive: true });
    el.addEventListener("click", function (e) {
      e.preventDefault();
      flee();
    });
  }

  window.CY = {
    go: go,
    snow: snow,
    moveRandom: moveRandom,
    bindEvade: bindEvade
  };
})();
