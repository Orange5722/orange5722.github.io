/**
 * 减脂记录 · 仅管理员
 * 数据：Cloudflare Worker + D1（/api/slimming/*）
 */
(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const API = "https://api.oorange.cn";
  const token = () => APS.token();
  const TZ = "Asia/Shanghai";
  const MEAL_ORDER = ["breakfast", "lunch", "dinner", "snack"];
  const MEAL_LABEL = { breakfast: "早餐", lunch: "午餐", dinner: "晚餐", snack: "加餐" };

  let data = null;
  let today = "";
  let galleryLimit = 12;
  let pendingWaterAmount = 0;
  let waterManualMode = false;

  function esc(v) {
    return String(v == null ? "" : v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  function todayString() {
    return new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date());
  }

  function shortDate(s) {
    if (!s) return "";
    const p = String(s).split("-");
    return p.length === 3 ? `${Number(p[1])}月${Number(p[2])}日` : s;
  }

  function dateTime(ts) {
    if (!ts) return "--";
    return new Intl.DateTimeFormat("zh-CN", {
      timeZone: TZ, month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false
    }).format(new Date(ts * 1000));
  }

  function addDays(dateStr, n) {
    const d = new Date(dateStr + "T12:00:00+08:00");
    d.setUTCDate(d.getUTCDate() + n);
    return new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(d);
  }

  async function api(path, options = {}) {
    const headers = { Authorization: "Bearer " + token() };
    let body;
    if (options.body !== undefined) {
      headers["Content-Type"] = "application/json";
      body = JSON.stringify(options.body);
    }
    const res = await fetch(API + path, {
      method: options.method || "GET",
      headers,
      body,
      cache: "no-store"
    });
    let payload = null;
    try { payload = await res.json(); } catch (e) { payload = { error: "响应解析失败" }; }
    if (!res.ok) {
      const err = new Error((payload && payload.error) || ("HTTP " + res.status));
      err.status = res.status;
      throw err;
    }
    return payload;
  }

  function mealLabel(t) { return MEAL_LABEL[t] || t || "餐食"; }
  function sum(arr, key) { return arr.reduce((a, x) => a + (Number(x[key]) || 0), 0); }
  function sortedMeals(list) {
    return [...list].sort((a, b) => {
      if (a.date !== b.date) return a.date < b.date ? 1 : -1;
      return MEAL_ORDER.indexOf(a.meal_type) - MEAL_ORDER.indexOf(b.meal_type);
    });
  }

  function calcBmr(profile, weight) {
    const base = 10 * weight + 6.25 * profile.height_cm - 5 * profile.age;
    return Math.round(base + (profile.sex === "female" ? -161 : 5));
  }

  function calcBmi(weight, heightCm) {
    return weight / Math.pow(heightCm / 100, 2);
  }

  function mealItems(meal) {
    if (!meal.items_json) return [];
    try {
      const x = JSON.parse(meal.items_json);
      if (Array.isArray(x)) return x;
    } catch (e) {}
    return String(meal.items_json).split(/[、,，;；]/).map((s) => s.trim()).filter(Boolean);
  }

  function emptyChart(text) {
    return `<div class="empty-chart">${esc(text)}</div>`;
  }

  function weightSvg(weights, profile) {
    const pts = [...weights].sort((a, b) => a.date < b.date ? -1 : 1).slice(-30);
    if (!pts.length) return emptyChart("还没有体重记录。点击右上角“记录体重”开始。");
    const W = 560, H = 230, padL = 44, padR = 18, padT = 18, padB = 30;
    const vals = pts.map((p) => Number(p.weight_kg));
    const targets = profile.target_weight_kg ? [Number(profile.target_weight_kg)] : [];
    let min = Math.min(...vals, ...targets), max = Math.max(...vals, ...targets);
    if (!Number.isFinite(min)) min = 0;
    if (!Number.isFinite(max)) max = max + 1;
    if (max - min < 2) { min -= 1; max += 1; }
    const span = max - min;
    const x = (i) => padL + (pts.length === 1 ? (W - padL - padR) / 2 : (i / (pts.length - 1)) * (W - padL - padR));
    const y = (v) => padT + (1 - (v - min) / span) * (H - padT - padB);
    const format = (v) => Number(v).toFixed(1);
    let grid = "";
    for (let i = 0; i <= 3; i++) {
      const v = max - (span * i / 3), yy = y(v);
      grid += `<line x1="${padL}" y1="${yy}" x2="${W - padR}" y2="${yy}" stroke="#e8f0eb" stroke-width="1"/>`;
      grid += `<text x="${padL - 8}" y="${yy + 4}" text-anchor="end" font-size="10" fill="#86a094">${format(v)}</text>`;
    }
    let targetLine = "";
    if (profile.target_weight_kg) {
      const ty = y(Number(profile.target_weight_kg));
      targetLine = `<line x1="${padL}" y1="${ty}" x2="${W - padR}" y2="${ty}" stroke="#b4c8bd" stroke-width="1.5" stroke-dasharray="5 5"/>` +
        `<text x="${W - padR}" y="${ty - 6}" text-anchor="end" font-size="10" fill="#8ba196">目标 ${format(profile.target_weight_kg)}</text>`;
    }
    const path = pts.length > 1
      ? `<polyline points="${pts.map((p, i) => `${x(i)},${y(Number(p.weight_kg))}`).join(" ")}" fill="none" stroke="#1d6f59" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>`
      : "";
    const dots = pts.map((p, i) => `<circle cx="${x(i)}" cy="${y(Number(p.weight_kg))}" r="${i === pts.length - 1 ? 5 : 3.5}" fill="#1d6f59" stroke="#fff" stroke-width="2"><title>${esc(p.date)}：${format(p.weight_kg)} kg</title></circle>`).join("");
    const last = pts[pts.length - 1];
    const labels = `<text x="${x(0)}" y="${H - 9}" text-anchor="middle" font-size="10" fill="#86a094">${esc(shortDate(pts[0].date))}</text>` +
      (pts.length > 1 ? `<text x="${x(pts.length - 1)}" y="${H - 9}" text-anchor="middle" font-size="10" fill="#86a094">${esc(shortDate(last.date))}</text>` : "") +
      `<text x="${x(pts.length - 1)}" y="${Math.max(14, y(Number(last.weight_kg)) - 10)}" text-anchor="middle" font-size="11" font-weight="700" fill="#1d6f59">${format(last.weight_kg)}</text>`;
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="体重趋势">${grid}${targetLine}${path}${dots}${labels}</svg>`;
  }

  function calorieSvg(meals, exercises, profile, maintenance, firstDataDate) {
    const days = [];
    for (let i = 13; i >= 0; i--) days.push(addDays(today, -i));
    const intakeByDay = {}, exerciseByDay = {};
    for (const d of days) {
      intakeByDay[d] = { breakfast: 0, lunch: 0, dinner: 0, total: 0 };
      exerciseByDay[d] = 0;
    }
    for (const m of meals) {
      if (!intakeByDay[m.date]) continue;
      const type = m.meal_type === "breakfast" ? "breakfast" : m.meal_type === "lunch" ? "lunch" : "dinner";
      intakeByDay[m.date][type] += Number(m.kcal) || 0;
      intakeByDay[m.date].total += Number(m.kcal) || 0;
    }
    for (const e of exercises) if (exerciseByDay[e.date] !== undefined) exerciseByDay[e.date] += Number(e.active_kcal) || 0;
    const base = Number(maintenance) || 0;
    const hasData = meals.some((m) => intakeByDay[m.date] !== undefined) || exercises.some((e) => exerciseByDay[e.date] !== undefined) || base > 0;
    if (!hasData) return emptyChart("还没有近 14 天的饮食或运动记录。");
    const W = 560, H = 230, padL = 40, padR = 54, padT = 18, padB = 32;
    const target = Number(profile.daily_target_kcal) || 0;
    const expenditureByDay = days.map((d) => base + exerciseByDay[d]);
    const maxVal = Math.max(2000, target, ...days.map((d) => intakeByDay[d].total), ...expenditureByDay);
    const yMax = Math.ceil(maxVal / 500) * 500;
    const y = (v) => padT + (1 - v / yMax) * (H - padT - padB);
    const groupW = (W - padL - padR) / days.length;
    const barW = Math.max(4, groupW * 0.27);
    const intakeColors = { breakfast: "#e7b85c", lunch: "#49a17f", dinner: "#6f82c4" };
    let grid = "";
    for (let i = 0; i <= 4; i++) {
      const v = yMax * i / 4, yy = y(v);
      grid += `<line x1="${padL}" y1="${yy}" x2="${W - padR}" y2="${yy}" stroke="#e8f0eb" stroke-width="1"/>`;
      grid += `<text x="${padL - 7}" y="${yy + 4}" text-anchor="end" font-size="10" fill="#86a094">${v}</text>`;
    }
    let targetLine = "";
    if (target) {
      const ty = y(target);
      targetLine = `<line x1="${padL}" y1="${ty}" x2="${W - padR}" y2="${ty}" stroke="#8fa99c" stroke-width="1.4" stroke-dasharray="5 5"/>` +
        `<text x="${W - 2}" y="${ty - 6}" text-anchor="end" font-size="10" fill="#8ba196">目标 ${target}</text>`;
    }
    let bars = "";
    days.forEach((d, i) => {
      const cx = padL + groupW * i + groupW / 2;
      const day = intakeByDay[d];
      const ix = cx - barW - 1, ex = cx + 1;
      let intakeBase = 0;
      for (const type of ["breakfast", "lunch", "dinner"]) {
        const value = day[type];
        if (value <= 0) continue;
        bars += `<rect x="${ix}" y="${y(intakeBase + value)}" width="${barW}" height="${Math.max(1, y(intakeBase) - y(intakeBase + value))}" rx="2" fill="${intakeColors[type]}" opacity=".92"><title>${esc(d)} ${type === "breakfast" ? "早餐" : type === "lunch" ? "午餐" : "晚餐"} ${value} kcal</title></rect>`;
        intakeBase += value;
      }
      if (base > 0 && (!firstDataDate || d >= firstDataDate)) {
        bars += `<rect x="${ex}" y="${y(base)}" width="${barW}" height="${Math.max(1, y(0) - y(base))}" rx="2" fill="#c7d9d1" opacity=".95"><title>${esc(d)} 基本消耗 ${base} kcal</title></rect>`;
      }
      if (exerciseByDay[d] > 0) {
        bars += `<rect x="${ex}" y="${y(base + exerciseByDay[d])}" width="${barW}" height="${Math.max(1, y(base) - y(base + exerciseByDay[d]))}" rx="2" fill="#d87a5a" opacity=".9"><title>${esc(d)} 运动 ${exerciseByDay[d]} kcal</title></rect>`;
      }
    });
    const labels = days.map((d, i) => {
      if (i % 2 !== 0 && i !== days.length - 1) return "";
      const cx = padL + groupW * i + groupW / 2;
      return `<text x="${cx}" y="${H - 10}" text-anchor="middle" font-size="9.5" fill="#86a094">${esc(shortDate(d).replace("月", "/").replace("日", ""))}</text>`;
    }).join("");
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="摄入与消耗趋势">${grid}${targetLine}${bars}${labels}</svg>`;
  }

  function fmtMinutes(v) {
    const n = Math.round(Number(v) || 0);
    if (!n) return "—";
    const h = Math.floor(n / 60), m = n % 60;
    return h ? `${h}h ${m}m` : `${m}m`;
  }

  function formatWater(ml) {
    const n = Math.round(Number(ml) || 0);
    if (!n) return "0mL";
    if (n >= 1000) {
      const l = n / 1000;
      return `${Number.isInteger(l) ? l : l.toFixed(2).replace(/0+$/, "").replace(/\.$/, "")}L`;
    }
    return `${n}mL`;
  }

  function sleepSvg(sleeps) {
    const days = [];
    for (let i = 13; i >= 0; i--) days.push(addDays(today, -i));
    const byDay = {};
    for (const s of sleeps) if (days.includes(s.date)) byDay[s.date] = s;
    if (!Object.keys(byDay).length) return emptyChart("还没有近 14 晚的睡眠记录。");
    const W = 560, H = 230, padL = 44, padR = 34, padT = 18, padB = 32;
    const stageDefs = [
      ["deep_min", "深睡", "#5a58b7"],
      ["core_min", "核心", "#3d8dd8"],
      ["rem_min", "REM", "#54c2cf"],
      ["other", "其他", "#c9d7d1"]
    ];
    const nightData = days.map((d) => {
      const s = byDay[d];
      if (!s) return { date: d, total: 0, stages: {}, score: null };
      const deep = Number(s.deep_min) || 0, core = Number(s.core_min) || 0, rem = Number(s.rem_min) || 0;
      const duration = Number(s.duration_min) || 0;
      const other = Math.max(0, duration - deep - core - rem);
      return { date: d, total: deep + core + rem + other, stages: { deep_min: deep, core_min: core, rem_min: rem, other }, score: Number(s.score) || null };
    });
    const maxVal = Math.max(540, ...nightData.map((n) => n.total));
    const yMax = Math.ceil(maxVal / 60) * 60;
    const y = (v) => padT + (1 - v / yMax) * (H - padT - padB);
    const scoreY = (v) => padT + (1 - Math.max(0, Math.min(100, v)) / 100) * (H - padT - padB);
    const groupW = (W - padL - padR) / days.length;
    const barW = Math.max(10, groupW * 0.52);
    let grid = "";
    for (let i = 0; i <= 3; i++) {
      const v = yMax * i / 3, yy = y(v);
      grid += `<line x1="${padL}" y1="${yy}" x2="${W - padR}" y2="${yy}" stroke="#e8f0eb" stroke-width="1"/>`;
      grid += `<text x="${padL - 7}" y="${yy + 4}" text-anchor="end" font-size="10" fill="#86a094">${Math.round(v / 60)}h</text>`;
    }
    [0, 50, 100].forEach((v) => {
      grid += `<text x="${W - padR + 6}" y="${scoreY(v) + 4}" text-anchor="start" font-size="9.5" fill="#c38d73">${v}</text>`;
    });
    const targetY = y(Math.min(420, yMax));
    const targetLine = targetY >= padT && targetY <= H - padB
      ? `<line x1="${padL}" y1="${targetY}" x2="${W - padR}" y2="${targetY}" stroke="#8fa99c" stroke-width="1.2" stroke-dasharray="5 5"/>`
      : "";
    let bars = "";
    nightData.forEach((n, i) => {
      if (!n.total) return;
      const cx = padL + groupW * i + groupW / 2;
      let base = 0;
      for (const [key, label, color] of stageDefs) {
        const value = n.stages[key] || 0;
        if (value <= 0) continue;
        const y1 = y(base), y2 = y(base + value);
        bars += `<rect x="${cx - barW / 2}" y="${y2}" width="${barW}" height="${Math.max(1, y1 - y2)}" rx="1.5" fill="${color}" opacity=".95"><title>${esc(n.date)} ${label} ${fmtMinutes(value)}</title></rect>`;
        base += value;
      }
    });
    let scoreLine = "";
    const points = nightData.filter((n) => n.score !== null).map((n, i) => {
      const index = days.indexOf(n.date);
      const cx = padL + groupW * index + groupW / 2;
      return { x: cx, y: scoreY(n.score), score: n.score, date: n.date };
    });
    if (points.length) {
      const path = points.map((p) => `${p.x},${p.y}`).join(" ");
      scoreLine = `<polyline points="${path}" fill="none" stroke="#e58a55" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>` +
        points.map((p) => `<circle cx="${p.x}" cy="${p.y}" r="2.7" fill="#fff" stroke="#e58a55" stroke-width="1.8"><title>${esc(p.date)} 评分 ${p.score}</title></circle>`).join("");
    }
    const labels = days.map((d, i) => {
      if (i % 2 !== 0 && i !== days.length - 1) return "";
      const cx = padL + groupW * i + groupW / 2;
      return `<text x="${cx}" y="${H - 10}" text-anchor="middle" font-size="9.5" fill="#86a094">${esc(shortDate(d).replace("月", "/").replace("日", ""))}</text>`;
    }).join("");
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="睡眠时长与评分趋势">${grid}${targetLine}${bars}${scoreLine}${labels}</svg>`;
  }

  function sleepSummary(sleeps) {
    if (!sleeps.length) return `<div class="missing-meals"><strong>还没有睡眠记录。</strong> 发来 Apple Watch 睡眠截图后会自动出现在这里。</div>`;
    const s = sleeps[0];
    const facts = [];
    const addFact = (label, value) => { if (value) facts.push(`<div><span>${label}</span><strong>${value}</strong></div>`); };
    addFact("深睡", Number(s.deep_min) ? fmtMinutes(s.deep_min) : "");
    addFact("核心", Number(s.core_min) ? fmtMinutes(s.core_min) : "");
    addFact("REM", Number(s.rem_min) ? fmtMinutes(s.rem_min) : "");
    addFact("清醒", Number(s.awake_min) ? fmtMinutes(s.awake_min) : "");
    if (Number(s.max_hr) > 0) addFact("心率", `${Number(s.min_hr) || 0}–${Number(s.max_hr)} 次/分`);
    else if (Number(s.avg_hr) > 0) addFact("平均心率", `${Number(s.avg_hr)} 次/分`);
    if (Number(s.resp_rate_max) > 0) addFact("呼吸率", `${Number(s.resp_rate_min).toFixed(1)}–${Number(s.resp_rate_max).toFixed(1)} 次/分`);
    else if (Number(s.resp_rate) > 0) addFact("呼吸率", `${Number(s.resp_rate)} 次/分`);
    addFact("入睡", s.start_time || "");
    addFact("起床", s.end_time || "");
    addFact("在床", Number(s.in_bed_min) ? fmtMinutes(s.in_bed_min) : "");
    addFact("血氧", Number(s.spo2) ? `${Number(s.spo2)}%` : "");
    const label = s.date === today ? "昨晚" : "最近";
    return `<div class="sleep-main">
        <strong>${fmtMinutes(s.duration_min)}</strong>
        <span>${esc(label)} · ${esc(s.date)}${Number(s.score) ? ` · 得分 ${Number(s.score)}` : ""}</span>
      </div>
      <div class="sleep-facts">${facts.join("") || `<div><span>时长</span><strong>${fmtMinutes(s.duration_min)}</strong></div>`}</div>`;
  }

  function waterSvg(waters, profile) {
    const days = [];
    for (let i = 13; i >= 0; i--) days.push(addDays(today, -i));
    const byDay = {};
    for (const d of days) byDay[d] = 0;
    for (const w of waters) if (byDay[w.date] !== undefined) byDay[w.date] += Number(w.amount_ml) || 0;
    if (!Object.values(byDay).some((v) => v > 0)) return emptyChart("还没有近 14 天的饮水记录。");
    const W = 560, H = 210, padL = 44, padR = 54, padT = 18, padB = 30;
    const targetMl = (Number(profile.water_target_l) || 1.8) * 1000;
    const maxVal = Math.max(2000, targetMl, ...Object.values(byDay));
    const yMax = Math.ceil(maxVal / 600) * 600;
    const y = (v) => padT + (1 - v / yMax) * (H - padT - padB);
    const groupW = (W - padL - padR) / days.length;
    const barW = Math.max(10, groupW * 0.5);
    let grid = "";
    for (let i = 0; i <= 3; i++) {
      const v = yMax * i / 3, yy = y(v);
      grid += `<line x1="${padL}" y1="${yy}" x2="${W - padR}" y2="${yy}" stroke="#e8f0eb" stroke-width="1"/>`;
      grid += `<text x="${padL - 7}" y="${yy + 4}" text-anchor="end" font-size="10" fill="#86a094">${formatWater(v)}</text>`;
    }
    const targetY = y(targetMl);
    const targetLine = `<line x1="${padL}" y1="${targetY}" x2="${W - padR}" y2="${targetY}" stroke="#8fa99c" stroke-width="1.4" stroke-dasharray="5 5"/>` +
      `<text x="${W - 2}" y="${targetY - 6}" text-anchor="end" font-size="10" fill="#8ba196">目标 ${formatWater(targetMl)}</text>`;
    let bars = "";
    days.forEach((d, i) => {
      const v = byDay[d];
      if (!v) return;
      const cx = padL + groupW * i + groupW / 2;
      bars += `<rect x="${cx - barW / 2}" y="${y(v)}" width="${barW}" height="${Math.max(1, y(0) - y(v))}" rx="3" fill="#4ba8c9" opacity=".9"><title>${esc(d)} 饮水 ${formatWater(v)}</title></rect>`;
    });
    const labels = days.map((d, i) => {
      if (i % 2 !== 0 && i !== days.length - 1) return "";
      const cx = padL + groupW * i + groupW / 2;
      return `<text x="${cx}" y="${H - 10}" text-anchor="middle" font-size="9.5" fill="#86a094">${esc(shortDate(d).replace("月", "/").replace("日", ""))}</text>`;
    }).join("");
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="饮水趋势">${grid}${targetLine}${bars}${labels}</svg>`;
  }

  function mealCard(meal) {
    const items = mealItems(meal);
    const chips = items.map((it) => {
      const name = typeof it === "string" ? it : (it.name || "");
      const kcal = typeof it === "string" ? "" : (it.kcal ? `<b>${Number(it.kcal)}</b> kcal` : "");
      return `<span class="chip">${esc(name)}${kcal ? " · " + kcal : ""}</span>`;
    }).join("");
    return `<article class="meal-card">
      <div class="meal-top">
        <div><span class="meal-type">${esc(mealLabel(meal.meal_type))}</span><div class="meal-name">${esc(meal.title || mealLabel(meal.meal_type))}</div></div>
        <div class="meal-kcal">${Number(meal.kcal) || 0} <small>kcal</small></div>
      </div>
      <p class="meal-macros">蛋白 ${Number(meal.protein_g) || 0}g · 碳水 ${Number(meal.carbs_g) || 0}g · 脂肪 ${Number(meal.fat_g) || 0}g</p>
      ${meal.image_url ? `<div class="meal-photo"><img src="${esc(meal.image_url)}" alt="餐食照片" loading="lazy"></div>` : ""}
      ${chips ? `<div class="chips">${chips}</div>` : ""}
      ${meal.note ? `<p class="meal-note">${esc(meal.note)}</p>` : ""}
    </article>`;
  }

  function historyTable(meals, exercises, weights) {
    const dates = Array.from(new Set([
      ...meals.map((m) => m.date),
      ...exercises.map((e) => e.date),
      ...weights.map((w) => w.date)
    ])).sort().reverse().slice(0, 7);
    if (!dates.length) return `<div class="missing-meals">还没有历史记录。</div>`;
    const rows = dates.map((d) => {
      const dm = meals.filter((m) => m.date === d);
      const de = exercises.filter((e) => e.date === d);
      const dw = weights.find((w) => w.date === d);
      const mealTypes = dm.sort((a, b) => MEAL_ORDER.indexOf(a.meal_type) - MEAL_ORDER.indexOf(b.meal_type)).map((m) => mealLabel(m.meal_type)).join("、");
      return `<tr>
        <td>${esc(shortDate(d))}</td>
        <td class="num">${dm.length ? sum(dm, "kcal") : "--"}</td>
        <td class="num">${de.length ? sum(de, "active_kcal") : "--"}</td>
        <td class="num">${dw ? Number(dw.weight_kg).toFixed(1) : "--"}</td>
        <td class="muted">${esc(mealTypes || "--")}</td>
      </tr>`;
    }).join("");
    return `<table class="history-table">
      <thead><tr><th>日期</th><th>摄入 kcal</th><th>运动 kcal</th><th>体重 kg</th><th>已记录餐次</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>`;
  }

  function exerciseCard(e) {
    const mins = Number(e.duration_min) || 0;
    const mm = Math.floor(mins), ss = Math.round((mins - mm) * 60);
    const duration = mm + ":" + String(ss).padStart(2, "0");
    return `<article class="exercise-card">
      <div class="exercise-top">
        <div><div class="exercise-date">${esc(e.date)}</div><div class="exercise-title">${esc(e.type || "运动")}</div></div>
        <div class="exercise-kcal">${Number(e.active_kcal) || 0} <small>kcal 动态</small></div>
      </div>
      <div class="exercise-meta">
        <span>${Number(e.distance_km) || 0} km</span>
        <span>${duration}</span>
        ${e.pace ? `<span>配速 ${esc(e.pace)}</span>` : ""}
        ${e.avg_hr ? `<span>平均心率 ${Number(e.avg_hr)}</span>` : ""}
        ${e.max_hr ? `<span>最高 ${Number(e.max_hr)}</span>` : ""}
      </div>
      ${e.note ? `<p class="exercise-note">${esc(e.note)}</p>` : ""}
    </article>`;
  }

  function mealGallery(meals) {
    const items = meals.filter((m) => m.image_url).slice(0, galleryLimit);
    if (!items.length) return `<div class="missing-meals">还没有餐食照片。以后发送的餐食缩略图会保存在这里。</div>`;
    return items.map((m) => `<figure class="gallery-item">
      <div class="gallery-photo"><img src="${esc(m.image_url)}" alt="${esc(shortDate(m.date))} ${esc(mealLabel(m.meal_type))}" loading="lazy"></div>
      <figcaption><b>${esc(shortDate(m.date))} · ${esc(mealLabel(m.meal_type))}</b><span>${Number(m.kcal) || 0} kcal</span></figcaption>
    </figure>`).join("");
  }

  function goalInfo(weight, profile) {
    if (!weight || !profile.target_weight_kg || !profile.target_date) return null;
    const days = Math.ceil((Date.parse(profile.target_date + "T00:00:00+08:00") - Date.parse(today + "T00:00:00+08:00")) / 86400000);
    const remaining = Math.max(0, weight - Number(profile.target_weight_kg));
    const weeks = days / 7;
    return {
      target: Number(profile.target_weight_kg),
      date: profile.target_date,
      days,
      remaining,
      weekly: days > 0 ? remaining / weeks : null
    };
  }

  function render() {
    if (!data) return;
    const profile = data.profile || {};
    const weights = [...(data.weights || [])].sort((a, b) => a.date < b.date ? -1 : 1);
    const meals = data.meals || [];
    const exercises = data.exercises || [];
    const sleeps = data.sleeps || [];
    const waters = data.waters || [];
    const todayMeals = meals.filter((m) => m.date === today).sort((a, b) => MEAL_ORDER.indexOf(a.meal_type) - MEAL_ORDER.indexOf(b.meal_type));
    const todayExercises = exercises.filter((e) => e.date === today);
    const latestWeight = weights[weights.length - 1];
    const todayIntake = sum(todayMeals, "kcal");
    const todayProtein = sum(todayMeals, "protein_g");
    const todayExercise = sum(todayExercises, "active_kcal");
    const todayWater = sum(waters.filter((w) => w.date === today), "amount_ml");
    const weight = latestWeight ? Number(latestWeight.weight_kg) : null;
    const bmr = weight ? calcBmr(profile, weight) : null;
    const maintenance = bmr ? Math.round(bmr * 1.2) : null;
    const target = Number(profile.daily_target_kcal) || 1900;
    const proteinTarget = Number(profile.protein_target_g) || 130;
    const missingMeals = ["breakfast", "lunch", "dinner"].filter((t) => !todayMeals.some((m) => m.meal_type === t));
    const mealCount = new Set(todayMeals.map((m) => m.meal_type)).size;
    const latestExercise = exercises[0];
    const latestSleep = sleeps[0];
    const firstDataDate = [...weights.map((w) => w.date), ...meals.map((m) => m.date), ...exercises.map((e) => e.date)]
      .filter(Boolean).sort()[0] || "";

    $("subtitle").textContent = weight
      ? `${weight.toFixed(1)} kg · ${Number(profile.height_cm)} cm · ${profile.age} 岁 · ${profile.sex === "female" ? "女" : "男"}`
      : "等待第一条体重记录";

    $("weightValue").textContent = weight ? weight.toFixed(1) : "--";
    $("weightMeta").textContent = latestWeight ? `最近称重 ${latestWeight.date}${latestWeight.note ? " · " + latestWeight.note : ""}` : "尚未记录体重";
    $("bmiValue").textContent = weight ? calcBmi(weight, profile.height_cm).toFixed(1) : "--";
    if (weights.length >= 2) {
      const diff = weight - Number(weights[0].weight_kg);
      $("weightChange").textContent = (diff > 0 ? "+" : "") + diff.toFixed(1) + " kg";
    } else {
      $("weightChange").textContent = weights.length ? "基线" : "--";
    }
    $("targetWeight").textContent = profile.target_weight_kg ? Number(profile.target_weight_kg).toFixed(1) + " kg" : "未设";
    $("targetDate").textContent = profile.target_date || "";
    const goal = goalInfo(weight, profile);

    $("todayIntake").textContent = todayMeals.length ? todayIntake : "--";
    $("intakeNote").textContent = todayMeals.length ? `目标 ${target} kcal · 蛋白 ${todayProtein}/${proteinTarget} g` : "今天还没有饮食记录";
    $("todayExercise").textContent = todayExercises.length ? todayExercise : 0;
    $("exerciseNote").textContent = latestExercise ? `最近 ${shortDate(latestExercise.date)} · ${latestExercise.active_kcal} kcal` : "还没有运动记录";
    $("maintenance").textContent = maintenance || "--";
    $("maintenanceNote").textContent = bmr ? `BMR ${bmr} · 目标缺口 ${Math.max(0, maintenance - target)} kcal` : "需要体重估算 BMR";
    $("mealCount").textContent = mealCount;
    $("mealCountNote").textContent = missingMeals.length ? `缺${missingMeals.map(mealLabel).join("、")}` : "三餐已记录";

    $("weightChart").innerHTML = weightSvg(weights, profile);
    $("calorieChart").innerHTML = calorieSvg(meals, exercises, profile, maintenance, firstDataDate);
    $("sleepSummary").innerHTML = `<div class="sleep-summary">${sleepSummary(sleeps)}</div>`;
    $("sleepChart").innerHTML = sleepSvg(sleeps);
    $("waterTarget").textContent = `目标 ${formatWater((Number(profile.water_target_l) || 1.8) * 1000)}`;
    $("waterToday").textContent = formatWater(todayWater);
    $("waterChart").innerHTML = waterSvg(waters, profile);

    $("todayLabel").textContent = shortDate(today);
    $("todayMeals").innerHTML = todayMeals.length ? todayMeals.map(mealCard).join("") :
      `<div class="missing-meals"><strong>今天还没有餐食记录。</strong> 等你发来早饭/午饭/晚饭照片后会自动出现在这里。</div>`;
    $("missingMeals").innerHTML = todayMeals.length && missingMeals.length
      ? `<div class="missing-meals">今日还缺：<strong>${missingMeals.map(mealLabel).join("、")}</strong>。当前热量和蛋白数据不完整。</div>` : "";
    $("exerciseList").innerHTML = exercises.length ? exercises.slice(0, 4).map(exerciseCard).join("") :
      `<div class="missing-meals"><strong>还没有运动记录。</strong> 发来 Apple Watch 运动截图后会自动记录。</div>`;

    const tips = [];
    if (goal && goal.weekly !== null) {
      if (goal.weekly > 1.05) {
        tips.push(`目标 ${goal.target}kg · ${goal.date} 还需 ${goal.remaining.toFixed(1)}kg、${goal.days} 天，约 ${goal.weekly.toFixed(1)}kg/周；高于常用安全速度 0.5–1kg/周，建议把该阶段目标先设到 91–94kg。`);
      } else {
        tips.push(`目标 ${goal.target}kg · ${goal.date} 还需 ${goal.remaining.toFixed(1)}kg、${goal.days} 天，约 ${goal.weekly.toFixed(1)}kg/周。`);
      }
    } else if (goal && goal.days <= 0) {
      tips.push(`目标日期 ${goal.date} 已到；请更新目标体重或日期。`);
    }
    if (!todayMeals.length) tips.push("今天还没有饮食记录；先拍早餐/午餐/晚餐，再判断今日缺口。");
    if (missingMeals.length && todayMeals.length) tips.push(`今天还缺 ${missingMeals.map(mealLabel).join("、")}，当前记录不完整。`);
    if (todayMeals.length && missingMeals.length === 0 && todayIntake < 1500) tips.push(`今日记录摄入仅 ${todayIntake} kcal，低于基础代谢/常规安全范围；即使想减脂也不建议长期这样，优先保证蛋白质和蔬菜。`);
    if (todayMeals.length && todayProtein < proteinTarget && profile.sex === "male") tips.push(`已记录蛋白 ${todayProtein}g，目标 ${proteinTarget}g；晚餐优先鱼虾、鸡胸、瘦牛肉或豆腐。`);
    if (latestExercise) tips.push(`最近运动：${shortDate(latestExercise.date)} ${latestExercise.type} ${latestExercise.distance_km} km；运动后做 5–10 分钟小腿拉伸。`);
    else tips.push("今天还没有运动；饭后走 10 分钟，或安排一次 5 km 左右的快走。");
    if (latestSleep && Number(latestSleep.duration_min) < 420) tips.push(`最近睡眠 ${fmtMinutes(latestSleep.duration_min)}，少于 7 小时；睡眠不足会影响食欲和恢复，尽量固定作息。`);
    tips.push("吃饭顺序：先蔬菜，再蛋白/脂肪，最后主食；含糖饮料、油炸糕点和零食尽量戒掉。");
    tips.push(`饮水目标 ${Number(profile.water_target_l) || 1.8} L；水果一拳放在白天；蛋黄每日不超过 1 个。`);
    $("tips").innerHTML = tips.map((t) => `<li>${esc(t)}</li>`).join("");

    const times = [
      ...weights.map((x) => x.created_at || 0),
      ...meals.map((x) => x.updated_at || x.created_at || 0),
      ...exercises.map((x) => x.created_at || 0),
      ...sleeps.map((x) => x.updated_at || x.created_at || 0),
      ...waters.map((x) => x.created_at || 0)
    ].filter(Boolean);
    $("lastUpdated").textContent = times.length ? `最近更新 ${dateTime(Math.max(...times))}` : "暂无记录";
    $("historyTable").innerHTML = historyTable(meals, exercises, weights);
    const imageMeals = meals.filter((m) => m.image_url);
    $("mealGallery").innerHTML = mealGallery(meals);
    $("moreMeals").style.display = imageMeals.length > galleryLimit ? "" : "none";
    $("moreMeals").textContent = imageMeals.length > galleryLimit ? `查看更早的餐食（还有 ${imageMeals.length - galleryLimit} 张）` : "查看更早的餐食";
  }

  async function refresh() {
    $("subtitle").textContent = "正在读取云端记录…";
    try {
      data = await api("/api/slimming/overview");
      render();
    } catch (e) {
      $("subtitle").textContent = "读取失败：" + e.message + (e.status === 401 ? "（请重新登录）" : "");
      if (e.status === 401) setTimeout(() => APS.logout(), 1200);
    }
  }

  function openSettings() {
    const p = data && data.profile ? data.profile : {};
    $("setHeight").value = p.height_cm || 178.5;
    $("setAge").value = p.age || 21;
    $("setSex").value = p.sex || "male";
    $("setTarget").value = p.target_weight_kg || "";
    $("setTargetDate").value = p.target_date || "";
    $("setDaily").value = p.daily_target_kcal || 1900;
    $("setProtein").value = p.protein_target_g || 130;
    $("setWater").value = p.water_target_l || 1.8;
    $("settingsMsg").textContent = "";
    $("settingsDialog").showModal();
  }

  async function saveSettings() {
    const msg = $("settingsMsg");
    msg.className = "form-msg"; msg.textContent = "保存中…";
    try {
      const targetRaw = $("setTarget").value.trim();
      await api("/api/slimming/profile", {
        method: "PUT",
        body: {
          height_cm: Number($("setHeight").value),
          age: Number($("setAge").value),
          sex: $("setSex").value,
          target_weight_kg: targetRaw === "" ? null : Number(targetRaw),
          target_date: $("setTargetDate").value || null,
          daily_target_kcal: Number($("setDaily").value),
          protein_target_g: Number($("setProtein").value),
          water_target_l: Number($("setWater").value)
        }
      });
      msg.className = "form-msg ok"; msg.textContent = "已保存";
      $("settingsDialog").close();
      await refresh();
    } catch (e) {
      msg.textContent = e.message;
    }
  }

  function openWeight() {
    $("weightDate").value = today;
    $("weightInput").value = data && data.weights && data.weights.length ? data.weights[data.weights.length - 1].weight_kg : "";
    $("weightNote").value = "";
    $("weightMsg").textContent = "";
    $("weightDialog").showModal();
  }

  async function saveWeight() {
    const msg = $("weightMsg");
    msg.className = "form-msg"; msg.textContent = "保存中…";
    try {
      await api("/api/slimming/weight", {
        method: "POST",
        body: { date: $("weightDate").value, weight_kg: Number($("weightInput").value), note: $("weightNote").value.trim() }
      });
      msg.className = "form-msg ok"; msg.textContent = "已保存";
      $("weightDialog").close();
      await refresh();
    } catch (e) {
      msg.textContent = e.message;
    }
  }

  function updateWaterPrompt() {
    if (!waterManualMode) return;
    const amount = Math.round(Number($("waterInput").value) || 0);
    $("waterPrompt").innerHTML = amount > 0
      ? `确认添加 <strong>${esc(formatWater(amount))}</strong> 饮水记录？`
      : "请输入饮水量后确认添加饮水记录";
  }

  function openWaterDialog(amount, manual) {
    pendingWaterAmount = amount;
    waterManualMode = !!manual;
    $("waterManualWrap").classList.toggle("hidden", !waterManualMode);
    $("waterInput").value = "";
    $("waterMsg").textContent = "";
    $("waterMsg").className = "form-msg";
    if (waterManualMode) {
      updateWaterPrompt();
    } else {
      $("waterPrompt").innerHTML = `确认添加 <strong>${esc(formatWater(amount))}</strong> 饮水记录？`;
    }
    $("waterDialog").showModal();
    if (waterManualMode) setTimeout(() => $("waterInput").focus(), 50);
  }

  async function confirmWater() {
    const amount = waterManualMode ? Math.round(Number($("waterInput").value) || 0) : pendingWaterAmount;
    const msg = $("waterMsg");
    if (!amount || amount < 1 || amount > 5000) {
      msg.className = "form-msg";
      msg.textContent = "请输入 1–5000 mL 之间的饮水量";
      return;
    }
    msg.className = "form-msg";
    msg.textContent = "添加中…";
    try {
      await api("/api/slimming/water", {
        method: "POST",
        body: { date: today, amount_ml: amount }
      });
      msg.className = "form-msg ok";
      msg.textContent = "已添加";
      $("waterDialog").close();
      await refresh();
    } catch (e) {
      msg.textContent = e.message;
    }
  }

  async function boot() {
    today = todayString();
    const ok = await APS.requireAdmin();
    if (!ok) return;
    $("refreshBtn").addEventListener("click", refresh);
    $("settingsBtn").addEventListener("click", openSettings);
    $("logoutBtn").addEventListener("click", () => APS.logout());
    $("weightBtn").addEventListener("click", openWeight);
    $("moreMeals").addEventListener("click", () => { galleryLimit += 12; render(); });
    $("saveSettingsBtn").addEventListener("click", saveSettings);
    $("saveWeightBtn").addEventListener("click", saveWeight);
    document.querySelectorAll("[data-water]").forEach((btn) => {
      btn.addEventListener("click", () => openWaterDialog(Number(btn.dataset.water), false));
    });
    $("waterManualBtn").addEventListener("click", () => openWaterDialog(0, true));
    $("waterInput").addEventListener("input", updateWaterPrompt);
    $("waterForm").addEventListener("submit", (event) => event.preventDefault());
    $("confirmWaterBtn").addEventListener("click", confirmWater);
    document.querySelectorAll("[data-close-dialog]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const dialog = btn.closest("dialog");
        if (dialog) dialog.close();
      });
    });
    document.querySelectorAll("dialog.dialog").forEach((dialog) => {
      dialog.addEventListener("click", (event) => {
        if (event.target === dialog) dialog.close();
      });
    });
    const previewDialog = $("imagePreview");
    document.addEventListener("click", (event) => {
      const img = event.target.closest(".meal-photo img, .gallery-photo img");
      if (!img) return;
      $("imagePreviewImg").src = img.currentSrc || img.src;
      $("imagePreviewImg").alt = img.alt || "餐食照片";
      previewDialog.showModal();
    });
    previewDialog.addEventListener("click", () => previewDialog.close());
    await refresh();
  }

  boot();
})();
