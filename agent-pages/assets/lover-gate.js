/**
 * APS 「专属页面」访问闸门
 * 用法：在页面 <head> 里尽快引入（先 auth.js 再本文件）：
 *   <script src="/agent-pages/assets/auth.js"></script>
 *   <script src="/agent-pages/assets/lover-gate.js"></script>
 *
 * 放行：管理员（role=admin）或专属用户（role=lover）
 *   - 未登录 → 跳统一登录页（登录后回跳当前页）
 *   - 已登录但无权限 → 跳 /agent-pages/denied/
 * 验证期间整页隐藏，避免内容闪一下再被拦
 */
(function () {
  if (!window.APS) return;

  var here = location.pathname + location.search;
  var root = document.documentElement;
  root.style.visibility = "hidden";

  if (!APS.isLoggedIn()) {
    location.replace(APS.loginUrl(here));
    return;
  }

  APS.me().then(function (u) {
    if (u.role === "admin" || u.role === "lover") {
      root.style.visibility = "";
    } else {
      location.replace("/agent-pages/denied/?next=" + encodeURIComponent(here));
    }
  }).catch(function () {
    location.replace(APS.loginUrl(here));
  });
})();
