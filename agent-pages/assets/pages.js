/**
 * APS 页面注册表
 * 新增页面时只改这里：加一条 { href, title, desc, access }
 *
 * access 取值：
 *   "public" —— 游客也能直接访问
 *   "auth"   —— 需要登录/注册，游客点击会被引导去登录页
 *   "admin"  —— 仅管理员可见（普通账号连条目都看不到）
 *   "lover"  —— 专属页面：只有管理员(admin)与专属用户(lover)登录后能看到入口并打开
 *   "hidden" —— 仅管理员在列表里可见；页面本身不设限，任何用户拿到 URL 都能访问
 */
window.APS_PAGES = [
  {
    href: "/agent-pages/photos/",
    title: "我们的照片",
    desc: "只属于我们俩的照片管理与回忆",
    access: "lover"
  },
  {
    href: "/agent-pages/crossyear/",
    title: "跨年邀请",
    desc: "写给李思娜同学的一封跨年邀请",
    access: "lover"
  },
  {
    href: "/agent-pages/ourtime/",
    title: "我们的时间",
    desc: "从相识到在一起，每一秒都在计时",
    access: "lover"
  },
  {
    href: "/agent-pages/yilemu-wallpaper/",
    title: "曳尔沐立绘壁纸",
    desc: "Spine 动态立绘，全屏当壁纸用",
    access: "admin"
  },
  {
    href: "/agent-pages/friends/",
    title: "朋友们的页面",
    desc: "给朋友做的整活页面合集",
    access: "hidden"
  },
  {
    href: "/agent-pages/memo/",
    title: "备忘录 Memo",
    desc: "注册登录后可读写自己的备忘",
    access: "auth"
  },
  {
    href: "/agent-pages/bookmarks/",
    title: "网页收藏夹",
    desc: "全部书签，按用途分类",
    access: "admin"
  },
  {
    href: "/agent-pages/slimming/",
    title: "减脂记录",
    desc: "每日饮食、运动和体重趋势（仅管理员）",
    access: "admin"
  }
];
