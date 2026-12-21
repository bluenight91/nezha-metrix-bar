export function normalizeBaseURL(raw) {
  const s = String(raw || "").trim();
  if (!s) return "";
  let u = s.replace(/\/+$/, "");
  if (!/^https?:\/\//i.test(u)) u = "https://" + u;
  try {
    const url = new URL(u);
    if (!url.hostname) return "";
    return url.origin;
  } catch {
    return "";
  }
}

export function unwrapNezha(body) {
  if (!body || typeof body !== "object") throw new Error("Invalid response");
  if (body.error || body.success === false) {
    throw new Error(String(body.error || "Request failed"));
  }
  return body.data;
}

export function isServerOnline(server, nowMs = Date.now(), windowMs = 30000) {
  if (!server) return false;
  if (typeof server.online === "boolean") return server.online;
  const la = server.last_active;
  if (!la) return false;
  const t = Date.parse(la);
  if (!Number.isFinite(t)) return false;
  return nowMs - t < windowMs;
}

export function mergeServerFrame(prevMap, frame) {
  const next = new Map(prevMap);
  const list = Array.isArray(frame?.servers) ? frame.servers : [];
  const onlineArr = Array.isArray(frame?.online) ? new Set(frame.online) : null;
  for (const s of list) {
    if (!s || s.id == null) continue;
    const id = String(s.id);
    const prev = next.get(id) || {};
    const merged = { ...prev, ...s };
    if (s.public_note === undefined && prev.public_note !== undefined) {
      merged.public_note = prev.public_note;
    }
    if (onlineArr) merged.online = onlineArr.has(s.id) || onlineArr.has(Number(s.id)) || onlineArr.has(id);
    next.set(id, merged);
  }
  return next;
}

export function mergeServerList(prevMap, list) {
  const next = new Map();
  for (const s of Array.isArray(list) ? list : []) {
    if (!s || s.id == null) continue;
    const id = String(s.id);
    const prev = prevMap.get(id) || {};
    const merged = { ...prev, ...s };
    if (s.public_note === undefined && prev.public_note !== undefined) {
      merged.public_note = prev.public_note;
    }
    if (s.online === undefined) delete merged.online;
    next.set(id, merged);
  }
  return next;
}

export function buildGroupIndex(groupPayload) {
  const byServer = new Map();
  const groups = [];
  const arr = Array.isArray(groupPayload) ? groupPayload : [];
  for (const item of arr) {
    const g = item?.group || item;
    if (!g || g.id == null) continue;
    const id = String(g.id);
    const name = g.name || id;
    const servers = Array.isArray(item.servers) ? item.servers.map(String) : [];
    groups.push({ id, name, servers });
    for (const sid of servers) {
      const key = String(sid);
      const memberships = byServer.get(key) || [];
      if (!memberships.some(group => group.id === id)) memberships.push({ id, name });
      byServer.set(key, memberships);
    }
  }
  groups.sort((a, b) => a.name.localeCompare(b.name));
  return { groups, byServer };
}

export function resolveGroupSelection(selectedGroup, groups) {
  if (!selectedGroup || selectedGroup === "all") return "all";
  const list = Array.isArray(groups) ? groups : [];
  return list.some(g => String(g.id) === String(selectedGroup)) ? String(selectedGroup) : "all";
}

export function scopedServers({
  servers,
  groupId = "all",
  watchMode = "all",
  watchlist = new Set(),
  byServerGroup = new Map(),
}) {
  let list = Array.from(servers.values());
  if (groupId && groupId !== "all") {
    list = list.filter(s => {
      const memberships = byServerGroup.get(String(s.id)) || [];
      return memberships.some(g => String(g.id) === String(groupId));
    });
  }
  if (watchMode === "starred" && watchlist && watchlist.size > 0) {
    list = list.filter(s => watchlist.has(String(s.id)));
  }
  return list;
}

export function summarizeScoped(list, nowMs = Date.now()) {
  let online = 0;
  let netDown = 0;
  let netUp = 0;
  let transferDown = 0;
  let transferUp = 0;
  let cpuSum = 0;
  let cpuN = 0;
  for (const s of list) {
    const on = isServerOnline(s, nowMs);
    const st = s.state || {};
    if (on) {
      online += 1;
      netDown += Number(st.net_in_speed) || 0;
      netUp += Number(st.net_out_speed) || 0;
    }
    transferDown += Number(st.net_in_transfer) || 0;
    transferUp += Number(st.net_out_transfer) || 0;
    if (on && Number.isFinite(Number(st.cpu))) {
      cpuSum += Number(st.cpu);
      cpuN += 1;
    }
  }
  return {
    online,
    total: list.length,
    offline: Math.max(0, list.length - online),
    netDown,
    netUp,
    transferDown,
    transferUp,
    avgCpu: cpuN ? cpuSum / cpuN : 0,
  };
}

export function formatRate(bytesPerSec, compact = false) {
  const n = Number(bytesPerSec) || 0;
  const abs = Math.abs(n);
  const units = ["B/s", "K/s", "M/s", "G/s", "T/s"];
  let v = abs;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i += 1;
  }
  const digits = compact ? (v >= 100 ? 0 : v >= 10 ? 1 : 2) : v >= 100 ? 0 : 1;
  return `${v.toFixed(digits)}${units[i]}`;
}

export function formatTrayRate(bytesPerSec) {
  const abs = Math.abs(Number(bytesPerSec) || 0);
  if (abs < 100) return `${"0".padStart(3, "\u2007")}K/s`;
  const units = ["K/s", "M/s", "G/s", "T/s"];
  let v = abs / 1024;
  let i = 0;
  while (v >= 999.5 && i < units.length - 1) {
    v /= 1024;
    i += 1;
  }
  const num = v < 9.95 ? v.toFixed(1) : String(Math.round(v));
  return `${num.padStart(3, "\u2007")}${units[i]}`;
}

export function pickRateScale(maxBytesPerSec) {
  const peak = Math.max(0, Number(maxBytesPerSec) || 0);
  if (peak >= 1024 ** 3) return { divisor: 1024 ** 3, unit: "GB/s" };
  if (peak >= 1024 ** 2) return { divisor: 1024 ** 2, unit: "MB/s" };
  if (peak >= 1024) return { divisor: 1024, unit: "KB/s" };
  return { divisor: 1, unit: "B/s" };
}

export function formatBytes(bytes, digits = 1, compact = false) {
  const n = Number(bytes) || 0;
  const abs = Math.abs(n);
  const units = compact ? ["B", "K", "M", "G", "T"] : ["B", "KB", "MB", "GB", "TB"];
  let v = abs;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i += 1;
  }
  const d = compact ? (v >= 100 ? 0 : v >= 10 ? 1 : 2) : digits;
  let text = v.toFixed(d);
  if (compact && d > 0) text = text.replace(/\.?0+$/, "");
  return compact ? `${text}${units[i]}` : `${text} ${units[i]}`;
}

export function pct(used, total) {
  const t = Number(total) || 0;
  if (t <= 0) return 0;
  return Math.max(0, Math.min(100, ((Number(used) || 0) / t) * 100));
}

export function serviceTypeLabel(type) {
  const t = Number(type);
  if (t === 1) return "HTTP";
  if (t === 2) return "Ping";
  if (t === 3) return "TCP";
  return "Other";
}

export function mergeServiceRows(listPayload, overviewPayload) {
  const list = Array.isArray(listPayload) ? listPayload : [];
  const overview =
    overviewPayload && typeof overviewPayload === "object"
      ? overviewPayload.services || overviewPayload
      : {};
  return list
    .map(item => {
      const ov = overview[String(item.id)] || overview[item.id] || {};
      const up = Number(ov.current_up) || 0;
      const down = Number(ov.current_down) || 0;
      const total = up + down;
      const delayArr = Array.isArray(ov.delay) ? ov.delay : [];
      const lastDelay = delayArr.length ? Number(delayArr[delayArr.length - 1]) : NaN;
      const upPercent = total > 0 ? (up / total) * 100 : 100;
      return {
        id: item.id,
        name: item.name || ov.service_name || String(item.id),
        display_index: item.display_index,
        type: item.type,
        typeLabel: serviceTypeLabel(item.type),
        target: item.target || "",
        currentUp: up,
        currentDown: down,
        upPercent,
        delay: Number.isFinite(lastDelay) ? lastDelay : null,
        failing: down > 0 && up === 0,
      };
    })
    .sort((a, b) => Number(a.display_index || 0) - Number(b.display_index || 0) || String(a.name).localeCompare(String(b.name)));
}

function maskHostLabel(label) {
  if (!label) return "";
  return label.length <= 1 ? "*" : `${label[0]}***`;
}

function maskHost(host) {
  const s = String(host || "").trim();
  if (!s) return "";
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(s)) {
    const parts = s.split(".");
    if (parts.every(p => Number(p) <= 255)) {
      return `${parts[0]}.*.*.${parts[3]}`;
    }
  }
  const bracketed = s.startsWith("[") && s.endsWith("]");
  const bare = bracketed ? s.slice(1, -1) : s;
  if (bare.includes(":")) {
    const segs = bare.split(":").filter(Boolean);
    let masked;
    if (segs.length >= 2) masked = `${segs[0]}:****:${segs[segs.length - 1]}`;
    else if (bare.startsWith("::")) masked = "::****";
    else masked = `${segs[0] || ""}:****`;
    return bracketed ? `[${masked}]` : masked;
  }
  if (s.includes(".")) {
    const labels = s.split(".");
    const last = labels[labels.length - 1];
    return `${labels.slice(0, -1).map(maskHostLabel).join(".")}.${last}`;
  }
  return maskHostLabel(s);
}

export function maskServiceTarget(raw) {
  const s = String(raw || "").trim();
  if (!s) return "";
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(s)) {
    try {
      const u = new URL(s);
      const auth = (u.username || u.password) ? "***@" : "";
      let host = maskHost(u.hostname);
      if (host.includes(":") && !host.startsWith("[")) host = `[${host}]`;
      const port = u.port ? `:${u.port}` : "";
      const hasPathOrQuery = (u.pathname && u.pathname !== "/") || Boolean(u.search) || Boolean(u.hash);
      return `${u.protocol}//${auth}${host}${port}${hasPathOrQuery ? "/***" : ""}`;
    } catch {}
  }
  const ipv6Port = s.match(/^(\[[^\]]+\])(?::(\d+))?$/);
  if (ipv6Port) {
    return `${maskHost(ipv6Port[1])}${ipv6Port[2] ? `:${ipv6Port[2]}` : ""}`;
  }
  if (/^[0-9a-fA-F:]+$/.test(s) && (s.match(/:/g) || []).length >= 2) {
    return maskHost(s);
  }
  const hostPort = s.match(/^([^\s/:]+)(?::(\d+))?$/);
  if (hostPort) {
    return `${maskHost(hostPort[1])}${hostPort[2] ? `:${hostPort[2]}` : ""}`;
  }
  return s.length <= 2 ? "***" : `${s[0]}***`;
}

export function buildAttention({ servers = [], services = [], alertRules = [], cycleTransfers = [], nowMs = Date.now() }) {
  const items = [];
  for (const s of servers) {
    if (!isServerOnline(s, nowMs)) {
      items.push({ kind: "offline", id: `srv-${s.id}`, serverId: String(s.id), title: s.name || String(s.id), meta: s.last_active || "" });
    }
  }
  for (const svc of services) {
    if (svc.failing || (svc.currentDown > 0 && svc.currentUp === 0)) {
      items.push({
        kind: "probe",
        id: `svc-${svc.id}`,
        serviceId: String(svc.id),
        title: svc.name,
        meta: `${svc.typeLabel} · down`,
      });
    }
  }
  for (const c of cycleTransfers) {
    if (c.pct < 80) continue;
    items.push({
      kind: "traffic",
      id: `traffic-${c.id}`,
      serverId: String(c.serverId),
      title: c.serverName,
      meta: `${c.cycle} · ${c.pct.toFixed(1)}% · ${formatBytes(c.remaining, 1, true)} left`,
      severity: c.pct >= 95 ? "critical" : "warning",
    });
  }
  const rules = Array.isArray(alertRules) ? alertRules : [];
  return { items, rules };
}

export function detectTrafficThresholds(previousLevels, cycleTransfers) {
  const nextLevels = new Map();
  const crossed = [];
  for (const c of Array.isArray(cycleTransfers) ? cycleTransfers : []) {
    const level = c.pct >= 95 ? 2 : c.pct >= 80 ? 1 : 0;
    const previous = Number(previousLevels.get(c.id)) || 0;
    nextLevels.set(c.id, level);
    if (level > previous) crossed.push({ ...c, level });
  }
  return { nextLevels, crossed };
}

export function computeCyclePace(cycle, nowMs = Date.now()) {
  if (!cycle || typeof cycle !== "object") return null;
  const timeInfo = computeCycleTimeProgress(cycle.from, cycle.to, nowMs);
  if (!timeInfo || timeInfo.ended) return null;
  const pct = Number(cycle.pct) || 0;
  const timePct = timeInfo.timePct;
  if (timePct < 10 || timePct >= 98 || pct <= 0) return null;
  const projectedPct = (pct / timePct) * 100;
  const aheadPct = pct - timePct;
  const warning = pct >= 25 && pct < 100 && aheadPct >= 15 && projectedPct >= 110;
  const used = Number(cycle.used) || 0;
  const remaining = Number(cycle.remaining) || Math.max(0, (Number(cycle.max) || 0) - used);
  let estExhaustMs = null;
  if (pct < 100 && timeInfo.elapsedMs > 0 && used > 0 && remaining > 0) {
    const ratePerMs = used / timeInfo.elapsedMs;
    if (ratePerMs > 0) estExhaustMs = remaining / ratePerMs;
  }
  return {
    warning,
    projectedPct,
    aheadPct,
    timePct,
    remainingMs: timeInfo.remainingMs,
    estExhaustMs,
  };
}

export function detectTrafficPaceAlerts(previousWarned, cycleTransfers, nowMs = Date.now()) {
  const prevSet = previousWarned instanceof Set ? previousWarned : new Set(Array.isArray(previousWarned) ? previousWarned : []);
  const nextWarned = new Set();
  const triggered = [];
  for (const c of Array.isArray(cycleTransfers) ? cycleTransfers : []) {
    const pace = computeCyclePace(c, nowMs);
    if (pace && pace.warning) {
      nextWarned.add(c.id);
      if (!prevSet.has(c.id) && (Number(c.pct) || 0) < 80) {
        triggered.push({ ...c, pace });
      }
    }
  }
  return { nextWarned, triggered };
}

export function buildBatchNotificationSummary(names, locale = "zh", maxItems = 3) {
  const list = (Array.isArray(names) ? names : [])
    .map(n => String(n || "").trim())
    .filter(Boolean);
  if (!list.length) return "";
  const limit = Math.max(1, Number(maxItems) || 3);
  const isZh = locale !== "en";
  const sep = isZh ? "、" : ", ";
  if (list.length <= limit) return list.join(sep);
  const shown = list.slice(0, limit).join(sep);
  return isZh ? `${shown} 等 ${list.length} 项` : `${shown} +${list.length - limit} more`;
}

export function filterServers(list, query) {
  const q = String(query || "").trim().toLowerCase();
  if (!q) return list;
  return list.filter(s => `${s.name || s.id || ""}\n${s.public_note || ""}`.toLowerCase().includes(q));
}

export function trayTitle(format, summary) {
  const on = `${summary.online}/${summary.total}`;
  const total = formatTrayRate(summary.netDown + summary.netUp);
  const down = formatTrayRate(summary.netDown);
  const up = formatTrayRate(summary.netUp);
  switch (format) {
    case "total":
      return total;
    case "online":
      return on;
    case "online_both":
    case "stacked_rate":
    case "rate_spark":
      return `${on} · ↑${up} ↓${down}`;
    case "cpu_spark":
      return `${on} · ${Math.round(Number(summary.avgCpu) || 0)}%`;
    case "online_total":
    default:
      return `${on} · ${total}`;
  }
}

export function buildCycleTransfers(payload) {
  const stats = (payload && payload.cycle_transfer_stats) || {};
  const out = [];
  for (const [cycleId, item] of Object.entries(stats)) {
    if (!item || typeof item !== "object") continue;
    const max = Number(item.max) || 0;
    if (max <= 0) continue;
    const names = item.server_name || {};
    const transfer = item.transfer || {};
    const nextUpdate = item.next_update || {};
    for (const serverId of Object.keys(names)) {
      const used = Number(transfer[serverId]) || 0;
      out.push({
        id: `${cycleId}:${serverId}`,
        cycle: String(item.name || cycleId),
        serverId: String(serverId),
        serverName: String(names[serverId] || serverId),
        from: String(item.from || ""),
        to: String(item.to || ""),
        nextUpdate: String(nextUpdate[serverId] || ""),
        max,
        used,
        remaining: Math.max(0, max - used),
        pct: Math.max(0, Math.min(100, (used / max) * 100)),
      });
    }
  }
  out.sort((a, b) => b.pct - a.pct || a.serverName.localeCompare(b.serverName));
  return out;
}

export function formatMonthDay(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getMonth() + 1}/${d.getDate()}/${d.getFullYear()}`;
}

export function formatMonthDayTime(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = n => String(n).padStart(2, "0");
  return `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function formatCycleRange(fromIso, toIso) {
  const from = new Date(fromIso);
  const to = new Date(toIso);
  const hasFrom = !Number.isNaN(from.getTime());
  const hasTo = !Number.isNaN(to.getTime());
  if (!hasFrom && !hasTo) return "";
  if (!hasFrom) return `${to.getMonth() + 1}/${to.getDate()}`;
  if (!hasTo) return `${from.getMonth() + 1}/${from.getDate()}`;
  if (from.getFullYear() === to.getFullYear()) {
    return `${from.getMonth() + 1}/${from.getDate()} – ${to.getMonth() + 1}/${to.getDate()}`;
  }
  const fy = String(from.getFullYear()).slice(-2);
  const ty = String(to.getFullYear()).slice(-2);
  return `${fy}/${from.getMonth() + 1}/${from.getDate()} – ${ty}/${to.getMonth() + 1}/${to.getDate()}`;
}

export function computeCycleTimeProgress(fromIso, toIso, nowMs = Date.now()) {
  const fromMs = Date.parse(fromIso);
  const toMs = Date.parse(toIso);
  if (!Number.isFinite(fromMs) || !Number.isFinite(toMs) || toMs <= fromMs) return null;
  const totalMs = toMs - fromMs;
  const elapsedMs = Math.max(0, Math.min(totalMs, nowMs - fromMs));
  const remainingMs = Math.max(0, toMs - nowMs);
  const timePct = Math.max(0, Math.min(100, (elapsedMs / totalMs) * 100));
  return { timePct, remainingMs, totalMs, elapsedMs, ended: nowMs >= toMs };
}

export function formatCycleRemaining(remainingMs, locale = "zh") {
  if (!Number.isFinite(remainingMs)) return "";
  const isZh = locale !== "en";
  if (remainingMs <= 0) return isZh ? "已结束" : "Ended";
  if (remainingMs < 3_600_000) {
    const mins = Math.max(1, Math.ceil(remainingMs / 60_000));
    return isZh ? `剩 ${mins} 分钟` : `${mins}m left`;
  }
  if (remainingMs < 23.5 * 3_600_000) {
    const hours = Math.max(1, Math.round(remainingMs / 3_600_000));
    return isZh ? `剩 ${hours} 小时` : `${hours}h left`;
  }
  const days = Math.max(1, Math.round(remainingMs / 86_400_000));
  return isZh ? `剩 ${days} 天` : `${days}d left`;
}

export function formatClockTime(ts) {
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return "";
  const pad = n => String(n).padStart(2, "0");
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function formatStaleNotice({ loadedAt = 0, error = "", nowMs = Date.now(), refreshSec = 5, locale = "zh" } = {}) {
  const ts = Number(loadedAt) || 0;
  if (ts <= 0) return null;
  const clock = formatClockTime(ts);
  if (!clock) return null;
  const isZh = locale !== "en";
  if (error) {
    return {
      failed: true,
      text: isZh ? `未更新 · 上次 ${clock}` : `Not updated · last ${clock}`,
    };
  }
  const staleAfterMs = Math.max(180_000, (Number(refreshSec) || 5) * 6000);
  if (nowMs - ts > staleAfterMs) {
    return {
      failed: false,
      text: isZh ? `数据较旧 · ${clock}` : `As of ${clock}`,
    };
  }
  return null;
}

export function formatDuration(seconds) {
  const s = Math.max(0, Math.round(Number(seconds) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h >= 24) {
    const d = Math.floor(h / 24);
    return `${d}d ${h % 24}h`;
  }
  return `${h}h ${m}m`;
}

export function downsamplePoints(points, maxPoints = 120) {
  if (!Array.isArray(points)) return [];
  if (points.length <= maxPoints || maxPoints < 2) return points.slice();
  const out = [];
  const step = (points.length - 1) / (maxPoints - 1);
  for (let i = 0; i < maxPoints; i++) {
    out.push(points[Math.round(i * step)]);
  }
  return out;
}

export function alignMonitorSeries(seriesPointsList, maxPoints = 120) {
  const list = Array.isArray(seriesPointsList) ? seriesPointsList : [];
  let minTs = Infinity;
  let maxTs = -Infinity;
  let maxLen = 0;
  for (const pts of list) {
    if (!Array.isArray(pts) || !pts.length) continue;
    if (pts.length > maxLen) maxLen = pts.length;
    for (const p of pts) {
      const t = Number(p.ts);
      if (!Number.isFinite(t)) continue;
      if (t < minTs) minTs = t;
      if (t > maxTs) maxTs = t;
    }
  }
  if (!Number.isFinite(minTs) || !Number.isFinite(maxTs)) return list.map(() => []);
  if (minTs === maxTs) {
    return list.map(pts => (Array.isArray(pts) && pts.length ? [{ ts: minTs, value: pts[0].value }] : []));
  }
  const count = Math.min(Math.max(2, maxPoints), Math.max(2, maxLen));
  const step = (maxTs - minTs) / (count - 1);
  const snapMin = step >= 60_000;
  const grid = [];
  for (let i = 0; i < count; i++) {
    const raw = minTs + i * step;
    let t = snapMin ? Math.round(raw / 60_000) * 60_000 : Math.round(raw);
    if (grid.length && t <= grid[grid.length - 1]) t = grid[grid.length - 1] + 1000;
    grid.push(t);
  }
  const tol = Math.max(step * 0.75, 90_000);
  return list.map(pts => {
    if (!Array.isArray(pts) || !pts.length) return [];
    let j = 0;
    const out = [];
    for (let i = 0; i < grid.length; i++) {
      const target = grid[i];
      while (j + 1 < pts.length && Math.abs(pts[j + 1].ts - target) <= Math.abs(pts[j].ts - target)) {
        j += 1;
      }
      if (Math.abs(pts[j].ts - target) <= tol) {
        out.push({ ts: target, value: pts[j].value });
      }
    }
    return out;
  });
}

export function resolveDetailPeriod(period, hasToken) {
  const p = String(period || "1d");
  if (!hasToken) return "1d";
  return p === "7d" || p === "30d" ? p : "1d";
}

export function periodDays(period) {
  return period === "30d" ? 30 : period === "7d" ? 7 : 1;
}

export function toggleMonitorSelection(selected, id, totalCount = 0) {
  const next = new Set(selected);
  const key = String(id);
  if (next.has(key)) next.delete(key);
  else next.add(key);
  if (totalCount > 0 && next.size >= totalCount) next.clear();
  return next;
}

export function buildMonitorRows(monitors) {
  const list = Array.isArray(monitors) ? monitors : [];
  const out = [];
  for (const m of list) {
    if (!m || typeof m !== "object") continue;
    const ts = Array.isArray(m.created_at) ? m.created_at : [];
    const delays = Array.isArray(m.avg_delay) ? m.avg_delay : [];
    const total = delays.length;
    let up = 0;
    let sumDelay = 0;
    let minDelay = Infinity;
    let maxDelay = -Infinity;
    let lastDelay = null;
    const points = [];
    for (let i = 0; i < delays.length; i++) {
      const v = delays[i];
      const num = Number(v);
      if (v == null || !Number.isFinite(num) || num <= 0) continue;
      up += 1;
      sumDelay += num;
      if (num < minDelay) minDelay = num;
      if (num > maxDelay) maxDelay = num;
      lastDelay = num;
      if (i < ts.length) points.push({ ts: Number(ts[i]), value: num });
    }
    const down = Math.max(0, total - up);
    out.push({
      id: String(m.monitor_id ?? m.service_id ?? m.id ?? m.monitor_name ?? ""),
      name: String(m.monitor_name || m.service_name || m.monitor_id || "?"),
      displayIndex: Number(m.display_index) || 0,
      total,
      up,
      down,
      lossPct: total > 0 ? (down / total) * 100 : 0,
      delay: lastDelay,
      avgDelay: up > 0 ? sumDelay / up : null,
      minDelay: up > 0 ? minDelay : null,
      maxDelay: up > 0 ? maxDelay : null,
      points,
    });
  }
  out.sort((a, b) => {
    if (b.displayIndex !== a.displayIndex) return b.displayIndex - a.displayIndex;
    const na = Number(a.id);
    const nb = Number(b.id);
    if (Number.isFinite(na) && Number.isFinite(nb) && na !== nb) return na - nb;
    return a.name.localeCompare(b.name);
  });
  return out;
}

export function buildOnlineSummary(online, windowSeconds) {
  const o = online && typeof online === "object" ? online : {};
  const onlineSeconds = Number(o.total_online_seconds) || 0;
  const win = Number(windowSeconds) > 0 ? Number(windowSeconds) : Math.max(1, onlineSeconds);
  const rate = Number(o.online_rate);
  return {
    currentlyOnline: !!o.currently_online,
    lastActive: String(o.last_active || ""),
    windowStart: String(o.window_start || ""),
    windowEnd: String(o.window_end || ""),
    onlineSeconds,
    offlineSeconds: Math.max(0, win - onlineSeconds),
    ratePct: Number.isFinite(rate) ? rate : (onlineSeconds / win) * 100,
    daily: Array.isArray(o.daily)
      ? o.daily.map(d => ({ date: String(d.date || ""), onlineSeconds: Number(d.online_seconds) || 0 }))
      : [],
  };
}

export function buildDailyOnlineRows(daily, nowMs = Date.now(), window = null) {
  const list = Array.isArray(daily) ? daily : [];
  const now = new Date(nowMs);
  const pad = n => String(n).padStart(2, "0");
  const todayKey = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const winStart = window && window.start ? new Date(window.start).getTime() : NaN;
  const winEnd = window && window.end ? new Date(window.end).getTime() : NaN;
  return list.map(d => {
    const onlineSeconds = Math.max(0, Number(d.onlineSeconds ?? d.online_seconds) || 0);
    const parts = String(d.date || "").split("-").map(Number);
    let expected = 86400;
    if (parts.length === 3 && parts.every(Number.isFinite)) {
      const dayStart = new Date(parts[0], parts[1] - 1, parts[2]).getTime();
      const dayEnd = dayStart + 86400 * 1000;
      const from = Number.isFinite(winStart) ? Math.max(dayStart, winStart) : dayStart;
      const to = Math.min(Number.isFinite(winEnd) ? winEnd : dayEnd, dayEnd, nowMs);
      expected = Math.max(1, Math.round((to - from) / 1000));
    }
    const pct = Math.max(0, Math.min(100, (onlineSeconds / expected) * 100));
    const color = pct >= 99 ? "success" : pct >= 95 ? "warning" : "danger";
    return { date: String(d.date || ""), onlineSeconds, expected, pct, color, isToday: d.date === todayKey };
  });
}

export function formatDailyDuration(seconds) {
  const s = Math.max(0, Math.round(Number(seconds) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return `${h}h ${m}m`;
}

export function detectTransitions(prevOnlineIds, nextOnlineIds) {
  const wentOffline = [];
  for (const id of prevOnlineIds) {
    if (!nextOnlineIds.has(id)) wentOffline.push(id);
  }
  return { wentOffline };
}


export function resourceColor(value) {
  const n = Number(value) || 0;
  if (n >= 90) return "danger";
  if (n >= 80) return "warning";
  return "accent";
}

export function formatRelativeTime(iso, nowMs = Date.now(), locale = "zh") {
  if (!iso) return "";
  const time = Date.parse(iso);
  if (!Number.isFinite(time)) return "";
  const seconds = Math.max(0, Math.floor((nowMs - time) / 1000));
  const zh = locale === "zh";
  if (seconds < 60) return zh ? "刚刚" : "now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return zh ? `${minutes} 分钟前` : `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return zh ? `${hours} 小时前` : `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return zh ? `${days} 天前` : `${days}d ago`;
}


export function resolveWidgetServer(servers, selector) {
  const list = Array.from((servers && typeof servers.values === "function" ? servers.values() : servers) || []);
  const query = String(selector || "").trim();
  if (!query) return { status: "empty" };
  const byId = list.find(server => String(server && server.id) === query);
  if (byId) return { status: "ok", server: byId };
  const normalized = query.toLowerCase();
  const matches = list.filter(server => String(server && server.name || "").toLowerCase() === normalized);
  if (matches.length === 1) return { status: "ok", server: matches[0] };
  return { status: matches.length > 1 ? "ambiguous" : "missing" };
}

export function pushFleetSample(history, summary, ts = Date.now(), maxLen = 60) {
  const prev = Array.isArray(history) ? history : [];
  const down = Number.isFinite(Number(summary?.netDown)) ? Math.max(0, Number(summary.netDown)) : 0;
  const up = Number.isFinite(Number(summary?.netUp)) ? Math.max(0, Number(summary.netUp)) : 0;
  const cpu = Number.isFinite(Number(summary?.avgCpu)) ? Math.max(0, Math.min(100, Number(summary.avgCpu))) : 0;
  const sample = {
    ts: Number.isFinite(Number(ts)) ? Number(ts) : Date.now(),
    cpu,
    down,
    up,
    totalRate: down + up,
    online: Number(summary?.online) || 0,
    total: Number(summary?.total) || 0,
  };
  const next = prev.length >= maxLen ? prev.slice(prev.length - maxLen + 1) : prev.slice();
  next.push(sample);
  return next;
}

export function buildSparkPoints(history, key, maxPoints = 36) {
  const list = Array.isArray(history) ? history.slice(-maxPoints) : [];
  const out = [];
  for (let i = 0; i < list.length; i += 1) {
    const val = Number(list[i]?.[key]);
    if (!Number.isFinite(val)) continue;
    out.push({ x: i, y: val });
  }
  return out;
}

export function formatShortRate(bytesPerSec) {
  const abs = Math.abs(Number(bytesPerSec) || 0);
  const units = ["B", "K", "M", "G", "T"];
  let v = abs;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i += 1;
  }
  const digits = v >= 10 ? 0 : i === 0 ? 0 : 1;
  return `${v.toFixed(digits)}${units[i]}`;
}

export function formatCompactNotchValue(metric, summary) {
  if (!summary || !summary.total) return "—";
  if (metric === "cpu") return `${Math.round(Number(summary.avgCpu) || 0)}%`;
  if (metric === "online") return `${summary.online}/${summary.total}`;
  if (metric === "down") return `↓${formatShortRate(summary.netDown)}`;
  if (metric === "up") return `↑${formatShortRate(summary.netUp)}`;
  return formatShortRate((Number(summary.netDown) || 0) + (Number(summary.netUp) || 0));
}

export function resolvePanelWidth(size) {
  if (size === "small") return 400;
  if (size === "large") return 520;
  return 460;
}

export function shouldUseWidePanel(viewportWidth, openMode) {
  if (openMode === "flyout" || openMode === "dialog") return false;
  if (openMode === "window" || openMode === "fullscreen") {
    return viewportWidth > 0 ? viewportWidth >= 860 : true;
  }
  return viewportWidth >= 860;
}

export function estimateGroupPillWidth(label) {
  let units = 0;
  for (const ch of Array.from(String(label || ""))) {
    const cp = ch.codePointAt(0) || 0;
    if (cp >= 0x1f1e6 && cp <= 0x1f1ff) units += 0.9;
    else if (cp > 0x2e80) units += 1.05;
    else if (ch === " ") units += 0.35;
    else units += 0.62;
  }
  return Math.ceil(units * 11) + 16;
}

export function chooseGroupNavMode(groupItems, availableWidth = 380) {
  const list = Array.isArray(groupItems) ? groupItems : [];
  if (list.length <= 1) return "none";
  if (list.length > 8) return "select";
  const totalWidth = list.reduce((sum, item) => sum + estimateGroupPillWidth(item?.label), 0)
    + Math.max(0, list.length - 1) * 2
    + 6;
  return totalWidth <= availableWidth ? "bar" : "scroll";
}

export function shouldUseFullDetailHeight({
  tab = "overview",
  loading = false,
  hasResourceChart = false,
  hasNetworkChart = false,
  monitorCount = 0,
  dailyCount = 0,
} = {}) {
  if (loading) return true;
  if (tab === "network") return monitorCount >= 3;
  if (tab === "online") return dailyCount > 5;
  return Boolean(hasResourceChart || hasNetworkChart || monitorCount > 0);
}

export function buildTrayContent({ format, summary, history = [], canIcon = false, showIcon = true, brandSvg = "" }) {
  if (!["stacked_rate", "rate_spark", "cpu_spark"].includes(format)) return null;
  const gap = 3;
  const iconNode = canIcon && showIcon && brandSvg
    ? { type: "Icon", props: { svg: brandSvg, width: 14, height: 14, fontSize: 14 }, children: [] }
    : null;
  if (format === "cpu_spark") {
    const pts = buildSparkPoints(history, "cpu", 32);
    const chart = pts.length > 1
      ? { type: "Chart", props: { type: "area", width: 38, height: 18, strokeWidth: 1.2, series: [{ name: "cpu", points: pts }] }, children: [] }
      : null;
    const label = `${Math.round(Number(summary?.avgCpu) || 0)}%`;
    const labelWidth = 34;
    const labelBox = {
      type: "Row",
      props: { width: labelWidth, height: 22, alignItems: "center", justify: "end" },
      children: [{ type: "Text", props: { text: label, fontSize: 12, fontWeight: 600, textAlign: "end" }, children: [] }],
    };
    const parts = [iconNode ? 14 : 0, labelWidth, chart ? 38 : 0].filter(Boolean);
    const width = parts.reduce((a, b) => a + b, 0) + Math.max(0, parts.length - 1) * gap + 2;
    return {
      type: "Row",
      props: { width: Math.max(16, Math.min(240, width)), height: 22, gap, alignItems: "center" },
      children: [iconNode, labelBox, chart].filter(Boolean),
    };
  }
  const upVal = formatShortRate(summary?.netUp);
  const downVal = formatShortRate(summary?.netDown);
  const colWidth = 40;
  const rateLine = (arrow, val) => ({
    type: "Row",
    props: { width: colWidth, alignItems: "center" },
    children: [
      { type: "Text", props: { text: arrow, fontSize: 9.5, fontWeight: 500 }, children: [] },
      { type: "Spacer", props: {}, children: [] },
      { type: "Text", props: { text: val, fontSize: 9.5, fontWeight: 500, textAlign: "end" }, children: [] },
    ],
  });
  const stacked = {
    type: "Column",
    props: { width: colWidth, height: 22, justify: "space-between" },
    children: [
      rateLine("↑", upVal),
      rateLine("↓", downVal),
    ],
  };
  const pts = format === "rate_spark" ? buildSparkPoints(history, "totalRate", 32) : [];
  const chart = pts.length > 1
    ? { type: "Chart", props: { type: "area", width: 36, height: 18, strokeWidth: 1.2, series: [{ name: "net", points: pts }] }, children: [] }
    : null;
  const parts = [iconNode ? 14 : 0, colWidth, chart ? 36 : 0].filter(Boolean);
  const width = parts.reduce((a, b) => a + b, 0) + Math.max(0, parts.length - 1) * gap + 2;
  return {
    type: "Row",
    props: { width: Math.max(16, Math.min(240, width)), height: 22, gap, alignItems: "center" },
    children: [iconNode, stacked, chart].filter(Boolean),
  };
}

export function sortServerList(list, sortKey = "cpu", sortDir = "desc", nowMs = Date.now()) {
  const dir = sortDir === "asc" ? 1 : -1;
  const arr = (Array.isArray(list) ? list : []).slice();
  const metric = s => {
    const st = s?.state || {};
    const host = s?.host || {};
    switch (sortKey) {
      case "name": return String(s?.name || s?.id || "");
      case "mem": return pct(st.mem_used, host.mem_total);
      case "disk": return pct(st.disk_used, host.disk_total);
      case "down": return Number(st.net_in_speed) || 0;
      case "up": return Number(st.net_out_speed) || 0;
      case "net": return (Number(st.net_in_speed) || 0) + (Number(st.net_out_speed) || 0);
      case "load": return Number(st.load_1) || 0;
      case "cpu":
      default: return Number(st.cpu) || 0;
    }
  };
  arr.sort((a, b) => {
    const onlineDiff = Number(isServerOnline(b, nowMs)) - Number(isServerOnline(a, nowMs));
    if (onlineDiff !== 0) return onlineDiff;
    if (sortKey === "name") {
      return dir * metric(a).localeCompare(metric(b));
    }
    const diff = metric(a) - metric(b);
    if (diff !== 0) return dir * diff;
    return String(a?.name || a?.id || "").localeCompare(String(b?.name || b?.id || ""));
  });
  return arr;
}

export function resolveOutputDemand(raw) {
  if (!raw || typeof raw !== "object") {
    return {
      known: false,
      tray: true,
      panel: true,
      notch: null,
      widgetKnown: false,
      widgetFamilies: ["small", "medium", "large"],
    };
  }
  const w = raw.widget && typeof raw.widget === "object" ? raw.widget : {};
  const widgetKnown = Boolean(w.known);
  const validFamilies = ["small", "medium", "large"];
  const families = widgetKnown && Array.isArray(w.families)
    ? validFamilies.filter(f => w.families.includes(f))
    : validFamilies;
  return {
    known: true,
    tray: raw.tray !== false,
    panel: Boolean(raw.panel),
    notch: typeof raw.notch === "string" ? raw.notch : null,
    widgetKnown,
    widgetFamilies: families,
  };
}

export function parseNotificationTarget(tag) {
  const s = String(tag || "");
  if (s === "nezha-off-batch") return { tab: "alerts" };
  if (s === "nezha-probe-batch") return { tab: "services" };
  if (s === "nezha-traffic-batch") return { tab: "traffic" };
  if (s === "nezha-inbox-batch") return { tab: "alerts" };
  if (s.startsWith("nezha-off-")) return { tab: "servers", serverId: s.slice(10) };
  if (s.startsWith("nezha-probe-")) return { tab: "services", serviceId: s.slice(12) };
  if (s.startsWith("nezha-traffic-")) {
    const rest = s.slice(14);
    const serverId = rest.split(":")[0] || "";
    return { tab: serverId ? "servers" : "traffic", serverId: serverId || null };
  }
  if (s.startsWith("nezha-inbox-")) return { tab: "alerts", inboxKey: s.slice(12) };
  return { tab: "alerts" };
}

export function inferAlertSeverity(text) {
  const s = String(text || "").toLowerCase();
  if (/(恢复|已恢复|online|recovered|resolved|ok\b)/.test(s)) return "info";
  if (/(离线|宕机|故障|失败|严重|offline|down|critical|error|fatal|unreachable|alert)/.test(s)) return "critical";
  if (/(警告|预警|过高|超限|阈值|warn|high|exceed|limit|80%|90%|95%)/.test(s)) return "warning";
  return "warning";
}

export function parseInboxAlert(entry, payload = null) {
  const src = String(entry?.source || "webhook");
  const baseTitle = String(entry?.subject || "").trim();
  const sender = String(entry?.sender || "").trim();
  let title = baseTitle;
  let body = "";
  let serverName = "";

  if (payload && typeof payload === "object" && !Array.isArray(payload)) {
    if (typeof payload.text === "string" && payload.subject !== undefined) {
      title = String(payload.subject || baseTitle || "(No subject)").trim();
      body = payload.text.trim();
    } else {
      title = String(payload.title || payload.rule || payload.event || payload.alert || baseTitle || "Webhook Alert").trim();
      serverName = String(payload.server?.name || payload.server_name || payload.host || payload.node || "").trim();
      body = String(payload.content || payload.message || payload.text || payload.description || payload.detail || "").trim();
      if (!body) {
        const parts = Object.entries(payload)
          .filter(([, v]) => v !== null && v !== undefined && typeof v !== "object")
          .slice(0, 6)
          .map(([k, v]) => `${k}: ${v}`);
        body = parts.join(" · ");
      }
    }
  } else if (typeof payload === "string" && payload.trim()) {
    const raw = payload.trim();
    if (src === "webhook" && raw.startsWith("{")) {
      try {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          return parseInboxAlert(entry, parsed);
        }
      } catch {}
    }
    const lines = raw.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    if (!title && lines.length) title = lines[0].slice(0, 120);
    body = lines.join("\n");
  }

  if (!title) title = src === "webhook" ? "Webhook Alert" : "(No subject)";
  const combined = `${title}\n${body}`;
  return {
    key: `${entry?.inbox_id || ""}:${entry?.seq ?? 0}`,
    inboxId: String(entry?.inbox_id || ""),
    seq: Number(entry?.seq) || 0,
    source: src,
    receivedAt: Number(entry?.received_at) || 0,
    sender,
    serverName,
    title: title.slice(0, 140),
    body: body.slice(0, 1200),
    severity: inferAlertSeverity(combined),
  };
}

const INBOX_READ_LIMIT = 500;

export function trackInboxArrival(storeBoxes, inboxId, latest) {
  const boxes = storeBoxes && typeof storeBoxes === "object" ? storeBoxes : {};
  const list = Array.isArray(latest) ? latest : [];
  const top = list.reduce((max, m) => Math.max(max, Number(m?.seq) || 0), 0);
  const existing = boxes[inboxId];
  if (!existing) {
    boxes[inboxId] = { base: top, top, read: [], unread: [] };
    return [];
  }
  if (!Array.isArray(existing.read)) existing.read = [];
  if (!Array.isArray(existing.unread)) existing.unread = [];
  const arrived = list.filter(m => (Number(m?.seq) || 0) > existing.top);
  if (top > existing.top) existing.top = top;
  return arrived;
}

export function isInboxUnread(storeBoxes, inboxId, seq) {
  const e = storeBoxes?.[inboxId];
  if (!e) return false;
  const n = Number(seq) || 0;
  return n > e.base ? !e.read.includes(n) : e.unread.includes(n);
}

export function setInboxRead(storeBoxes, inboxId, seq, read) {
  const e = storeBoxes?.[inboxId];
  if (!e) return false;
  const n = Number(seq) || 0;
  if (isInboxUnread(storeBoxes, inboxId, n) === !read) return false;
  const list = n > e.base ? e.read : e.unread;
  if (read === (n > e.base)) list.push(n);
  else {
    const idx = list.indexOf(n);
    if (idx >= 0) list.splice(idx, 1);
  }
  e.read.sort((a, b) => a - b);
  while (e.read.length > INBOX_READ_LIMIT) e.base = Math.max(e.base, e.read.shift());
  e.unread = e.unread.filter(s => s <= e.base).slice(-INBOX_READ_LIMIT);
  return true;
}

export function shouldHideTrayWhenHealthy({
  enabled = false,
  hasBaseURL = false,
  loadedAt = 0,
  error = "",
  forceAuthHint = false,
  offlineCount = 0,
  attentionCount = 0,
  unreadInboxCount = 0,
} = {}) {
  if (!enabled) return false;
  if (!hasBaseURL || !loadedAt) return false;
  if (error || forceAuthHint) return false;
  return offlineCount <= 0 && attentionCount <= 0 && unreadInboxCount <= 0;
}

export function buildTrayMenu({
  caps = {},
  t = {},
  baseURL = "",
  summary = { online: 0, total: 0, offline: 0 },
  groups = [],
  servers = new Map(),
  byServerGroup = new Map(),
  selectedGroup = "all",
  watchMode = "all",
  watchlist = new Set(),
  serviceRows = [],
  cycleTransfers = [],
  attentionCount = 0,
  unreadInbox = 0,
  masked = false,
  quickShortcut = "",
  authMode = "guest",
  liveUpdates = true,
  wsDegraded = false,
  actions = {},
} = {}) {
  const mk = raw => {
    const out = { label: raw.label };
    if (raw.onClick) out.onClick = raw.onClick;
    if (raw.disabled) out.disabled = true;
    if (raw.checked !== undefined) out.checked = Boolean(raw.checked);
    if (raw.danger) out.danger = true;
    if (raw.items) out.items = raw.items;
    if (caps.trayMenuId && raw.id) out.id = raw.id;
    if (caps.trayMenuIcon && raw.icon) out.icon = raw.icon;
    if (caps.trayMenuBadge && raw.badge) out.badge = String(raw.badge);
    if (caps.trayMenuSubtitle && raw.subtitle) out.subtitle = String(raw.subtitle);
    if (caps.trayMenuRadio && raw.radio) out.radio = true;
    if (caps.trayMenuKeepOpen && raw.keepOpen) out.keepOpen = true;
    if (caps.trayMenuShortcut && raw.shortcut) out.shortcut = String(raw.shortcut);
    return out;
  };

  let hostLabel = "";
  if (baseURL) {
    try { hostLabel = new URL(baseURL).host; } catch {}
  }
  const failingServices = Array.isArray(serviceRows) ? serviceRows.filter(r => r && r.failing).length : 0;
  const warnTraffic = Array.isArray(cycleTransfers)
    ? cycleTransfers.filter(c => Number(c?.usedPct) >= 80 || Boolean(c?.paceWarn)).length
    : 0;
  const totalAlerts = (Number(attentionCount) || 0) + (Number(unreadInbox) || 0);
  const modeHint = baseURL
    ? (authMode === "pat" ? "PAT · REST" : (liveUpdates && !wsDegraded ? "WS" : "REST"))
    : "";

  const menu = [
    mk({
      id: "refresh",
      label: t.refresh || "Refresh",
      icon: "lucide:refresh-cw",
      subtitle: modeHint || undefined,
      disabled: !baseURL,
      onClick: actions.onRefresh,
    }),
  ];

  const tabItems = [
    mk({
      id: "tab-servers",
      label: t.tabServers || "Servers",
      icon: "lucide:server",
      badge: summary.total > 0 ? `${summary.online}/${summary.total}` : undefined,
      onClick: () => actions.onOpenTab?.("servers"),
    }),
    mk({
      id: "tab-services",
      label: t.tabServices || "Services",
      icon: "lucide:activity",
      badge: failingServices > 0 ? `!${failingServices}` : (serviceRows.length > 0 ? String(serviceRows.length) : undefined),
      onClick: () => actions.onOpenTab?.("services"),
    }),
    mk({
      id: "tab-traffic",
      label: t.tabTraffic || "Traffic",
      icon: "lucide:arrow-up-down",
      badge: warnTraffic > 0 ? `!${warnTraffic}` : (cycleTransfers.length > 0 ? String(cycleTransfers.length) : undefined),
      onClick: () => actions.onOpenTab?.("traffic"),
    }),
    mk({
      id: "tab-alerts",
      label: t.tabAlerts || "Alerts",
      icon: "lucide:bell",
      badge: totalAlerts > 0 ? String(totalAlerts) : undefined,
      shortcut: quickShortcut || undefined,
      onClick: () => actions.onOpenTab?.("alerts"),
    }),
  ];
  menu.push(mk({
    id: "views",
    label: t.menuViews || "Open View",
    icon: "lucide:layout-grid",
    badge: totalAlerts > 0 ? String(totalAlerts) : undefined,
    items: tabItems,
  }));

  const groupList = Array.isArray(groups) ? groups : [];
  const watchCount = watchlist instanceof Set ? watchlist.size : 0;
  if (groupList.length > 0 || watchCount > 0) {
    const activeGroup = resolveGroupSelection(selectedGroup, groupList);
    const activeGroupObj = groupList.find(g => String(g.id) === activeGroup);
    const activeBadge = watchMode === "watch"
      ? (t.starred || "Watch")
      : (activeGroupObj ? activeGroupObj.name : (t.all || "All"));
    const countGroupServers = gid => {
      let n = 0;
      if (servers instanceof Map) {
        for (const s of servers.values()) {
          const memberships = byServerGroup instanceof Map ? byServerGroup.get(String(s.id)) : null;
          if (Array.isArray(memberships) && memberships.some(m => String(m?.id ?? m) === String(gid))) n += 1;
        }
      }
      return n;
    };
    const groupItems = [
      mk({
        id: "group-all",
        label: t.all || "All",
        radio: true,
        checked: watchMode !== "watch" && activeGroup === "all",
        badge: servers instanceof Map && servers.size > 0 ? String(servers.size) : undefined,
        onClick: () => actions.onSelectGroup?.("all"),
      }),
    ];
    if (watchCount > 0) {
      groupItems.push(mk({
        id: "group-watch",
        label: t.starred || "Watch",
        icon: "lucide:star",
        radio: true,
        checked: watchMode === "watch",
        badge: String(watchCount),
        onClick: () => actions.onSelectWatch?.(),
      }));
    }
    if (groupList.length > 0) {
      groupItems.push({ separator: true });
      for (const g of groupList) {
        const gid = String(g.id);
        const cnt = countGroupServers(gid);
        groupItems.push(mk({
          id: `group-${gid}`,
          label: String(g.name || gid),
          radio: true,
          checked: watchMode !== "watch" && activeGroup === gid,
          badge: cnt > 0 ? String(cnt) : undefined,
          onClick: () => actions.onSelectGroup?.(gid),
        }));
      }
    }
    menu.push(mk({
      id: "groups",
      label: t.menuGroups || "Server Group",
      icon: "lucide:layers",
      badge: activeBadge,
      items: groupItems,
    }));
  }

  menu.push({ separator: true });
  menu.push(mk({
    id: "mask-targets",
    label: t.maskTargets || "Mask service URLs & IPs",
    icon: masked ? "lucide:eye-off" : "lucide:eye",
    checked: Boolean(masked),
    keepOpen: true,
    onClick: actions.onToggleMask,
  }));
  menu.push(mk({
    id: "open-nezha",
    label: t.openNezha || "Open Nezha",
    icon: "lucide:external-link",
    subtitle: hostLabel || undefined,
    disabled: !baseURL,
    onClick: actions.onOpenWeb,
  }));
  menu.push(mk({
    id: "clear-watch",
    label: t.clearWatch || "Clear watchlist",
    icon: "lucide:trash-2",
    badge: watchCount > 0 ? String(watchCount) : undefined,
    disabled: watchCount === 0,
    danger: watchCount > 0,
    onClick: actions.onClearWatch,
  }));

  return menu;
}

export function isAppVersionAtLeast(appVersion, minMajor, minMinor, minPatch) {
  const m = String(appVersion || "").trim().replace(/^v/i, "").match(/^(\d+)\.(\d+)\.(\d+)/);
  if (!m) return false;
  const major = Number(m[1]);
  const minor = Number(m[2]);
  const patch = Number(m[3]);
  if (major !== minMajor) return major > minMajor;
  if (minor !== minMinor) return minor > minMinor;
  return patch >= minPatch;
}

export function supportsMulticolorWidgetLogo(appVersion) {
  return isAppVersionAtLeast(appVersion, 0, 4, 3);
}

export function supportsDestructiveDialogButton(appVersion) {
  return isAppVersionAtLeast(appVersion, 0, 5, 4);
}

export function resolveNotificationLevel(kind, { critical = false, info = false } = {}) {
  if (kind === "offline" || kind === "probe") return "timeSensitive";
  if (kind === "traffic") return critical ? "timeSensitive" : "passive";
  if (kind === "pace") return "passive";
  if (kind === "inbox") {
    if (critical) return "timeSensitive";
    if (info) return "passive";
    return "active";
  }
  return critical ? "timeSensitive" : (info ? "passive" : "active");
}

export function buildServerContextMenu({ caps = {}, t = {}, starred = false, baseURL = "", actions = {} } = {}) {
  const mk = raw => {
    const out = { label: raw.label };
    if (raw.onClick) out.onClick = raw.onClick;
    if (raw.disabled) out.disabled = true;
    if (raw.checked !== undefined) out.checked = Boolean(raw.checked);
    if (caps.trayMenuId && raw.id) out.id = raw.id;
    if (caps.trayMenuIcon && raw.icon) out.icon = raw.icon;
    return out;
  };
  const items = [
    mk({
      id: "srv-detail",
      label: t.viewDetail || "View Details",
      icon: "lucide:info",
      onClick: actions.onInspect,
    }),
    mk({
      id: "srv-star",
      label: starred ? (t.unstarServer || "Remove from Watchlist") : (t.starServer || "Add to Watchlist"),
      icon: "lucide:star",
      checked: Boolean(starred),
      onClick: actions.onToggleStar,
    }),
    mk({
      id: "srv-copy",
      label: t.copySummary || "Copy Summary",
      icon: "lucide:copy",
      onClick: actions.onCopy,
    }),
  ];
  if (baseURL) {
    items.push({ separator: true });
    items.push(mk({
      id: "srv-open",
      label: t.openNezha || "Open Nezha",
      icon: "lucide:external-link",
      onClick: actions.onOpenWeb,
    }));
  }
  return items;
}

export function shouldPollInbox({
  hasInboxCap = false,
  isPlus = false,
  force = false,
  lastInboxRefresh = 0,
  hasBoundBoxes = false,
  nowMs = Date.now(),
  intervalMs = 600000,
} = {}) {
  if (!hasInboxCap || !isPlus) return false;
  if (force || !lastInboxRefresh) return true;
  if (!hasBoundBoxes) return false;
  return nowMs - lastInboxRefresh >= intervalMs;
}

export function resolveWidgetFamilies(demand) {
  if (!demand || !demand.widgetKnown) return ["small", "medium", "large"];
  return Array.isArray(demand.widgetFamilies) ? demand.widgetFamilies : [];
}

export function shouldRebuildWidgetCache({
  hasCache = false,
  cachedAt = 0,
  cachedSig = "",
  nextSig = "",
  nowMs = Date.now(),
  throttleMs = 60000,
  force = false,
} = {}) {
  if (force || !hasCache) return true;
  if (cachedSig !== nextSig) return true;
  if (!Number.isFinite(cachedAt) || cachedAt <= 0) return true;
  if (nowMs < cachedAt) return true;
  return nowMs - cachedAt >= throttleMs;
}

export function computeScheduleDelayMs({ refreshSec = 5, wsHealthy = false } = {}) {
  const baseMs = Math.max(2, Number(refreshSec) || 5) * 1000;
  return wsHealthy ? Math.max(15000, baseMs) : baseMs;
}
