/**
 * APS 管理员页面访问闸门
 * 用法：在页面 <head> 里尽快引入（先 auth.js 再本文件）：
 *   <script src="/agent-pages/assets/auth.js"></script>
 *   <script src="/agent-pages/assets/admin-gate.js"></script>
 *
 * 行为：
 *   - 未登录 → 跳统一登录页（登录后回跳当前页）
 *   - 已登录但不是管理员 → 跳 /agent-pages/denied/
 *   - 验证期间整页隐藏，避免内容闪一下再被拦
 * 说明：这是前端闸门；静态页面本身仍可被直接下载，只挡普通访客与普通账号。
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
    if (u.role === "admin") {
      root.style.visibility = "";
    } else {
      location.replace("/agent-pages/denied/?next=" + encodeURIComponent(here));
    }
  }).catch(function () {
    location.replace(APS.loginUrl(here));
  });
})();
