const PALETTE = ["#488758", "#6da876", "#b8842d", "#4f7d78", "#2d6b36", "#8c9c56"];
const PRESETS = [
  { exe_name: "code.exe", display_name: "VS Code" },
  { exe_name: "chrome.exe", display_name: "Chrome" },
  { exe_name: "cursor.exe", display_name: "Cursor" },
  { exe_name: "obsidian.exe", display_name: "Obsidian" },
  { exe_name: "windowsterminal.exe", display_name: "Terminal" },
  { exe_name: "discord.exe", display_name: "Discord" },
];

function localTodayStr() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

const state = {
  activeTab: "overview",
  lastKnownToday: localTodayStr(),
  selectedDay: localTodayStr(),
  breakdownScope: "day",
  insightsDays: 7,
  insightsYear: "",
  heatmapApp: "all",
  heatmapYear: String(new Date().getFullYear()),
  availableYears: [new Date().getFullYear()],
  noteDays: new Set(),
  selectedDayNote: { day: localTodayStr(), content: "", updated_at: "" },
  notebookOpen: false,
  notebookDay: localTodayStr(),
  notebookDirty: false,
  notebookTimer: null,
  paused: false,
  stopped: false,
  liveExe: null,
  live: null,
  trackedApps: [],
  runningApps: [],
  todayByRule: {},
  searchQuery: "",
};

function shiftDay(dayStr, deltaDays) {
  const [y, m, d] = dayStr.split("-").map(Number);
  const dt = new Date(y, (m || 1) - 1, (d || 1) + deltaDays);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, "0");
  const dd = String(dt.getDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

function formatLongDay(dayStr) {
  const [y, m, d] = dayStr.split("-").map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  return dt.toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

async function saveTextFile(suggestedName, content, mime, extension, description) {
  if (typeof window.showSaveFilePicker === "function") {
    const handle = await window.showSaveFilePicker({
      suggestedName,
      types: [{ description, accept: { [mime.split(";")[0]]: [extension] } }],
    });
    const writable = await handle.createWritable();
    await writable.write(new Blob(["\ufeff", content], { type: mime }));
    await writable.close();
    return true;
  }
  const blob = new Blob(["\ufeff", content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = suggestedName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  return true;
}

function fmtDuration(seconds) {
  const s = Math.max(0, Math.round(seconds || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${rem}s`;
  return `${rem}s`;
}

function fmtShortDuration(seconds) {
  const s = Math.max(0, Math.round(seconds || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m`;
  return `${s}s`;
}

function fmtClock(seconds) {
  const s = Math.max(0, Math.floor(seconds || 0));
  const h = String(Math.floor(s / 3600)).padStart(2, "0");
  const m = String(Math.floor((s % 3600) / 60)).padStart(2, "0");
  const sec = String(s % 60).padStart(2, "0");
  return `${h}:${m}:${sec}`;
}

async function api(url, options = {}) {
  const res = await fetch(url, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

function levelForSeconds(sec) {
  if (!sec || sec <= 0) return 0;
  if (sec < 1800) return 1;
  if (sec < 3600) return 2;
  if (sec < 10800) return 3;
  return 4;
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function switchTab(tabName) {
  state.activeTab = tabName;
  document.querySelectorAll(".nav-item").forEach((b) => {
    b.classList.toggle("active", b.dataset.tab === tabName);
  });
  document.querySelectorAll(".panel").forEach((p) => {
    p.classList.toggle("active", p.id === `tab-${tabName}`);
  });
  if (tabName === "apps") loadRunningApps();
  if (tabName === "insights") loadInsights();
}

async function loadStatus() {
  if (state.stopped) return;
  try {
    const data = await api("/api/status");
    const live = data.live;
    state.live = live;
    state.paused = Boolean(live.paused);
    state.liveExe = live.is_active ? live.foreground_exe : null;
    paintAppSessionTimer(live);

    const pill = document.getElementById("livePill");
    pill.className = `live-status status-${live.status || "starting"}`;

    let text = "Starting...";
    if (live.status === "active") {
      const appName = live.foreground_display_name || live.foreground_exe || "App";
      text = `Tracking ${appName} · ${fmtShortDuration(live.session_active_seconds || 0)}`;
    } else if (live.status === "idle_focused") {
      text = `Idle (${live.idle_seconds}s / ${live.idle_threshold_seconds}s)`;
    } else if (live.status === "untracked_app") {
      text = live.foreground_exe ? `Not tracking (${live.foreground_exe})` : "Waiting";
    } else if (live.status === "paused") {
      text = "Paused";
    }

    document.getElementById("liveText").textContent = text;
    document.getElementById("pauseBtn").textContent = state.paused ? "Resume" : "Pause";

    const thresh = String(data.settings.idle_threshold_seconds);
    document.querySelectorAll(".idle-chip").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.sec === thresh);
    });
  } catch (_) {}
}

function paintAppSessionTimer(live = state.live) {
  const card = document.getElementById("appTimerCard");
  if (!card) return;
  const apps = state.trackedApps || [];
  card.hidden = apps.length === 0;
  if (!apps.length) return;

  const foregroundApp = live?.foreground_exe
    ? apps.find((app) => app.enabled
      && app.exe_name.toLowerCase() === live.foreground_exe.toLowerCase()
      && (!live.foreground_display_name || app.display_name === live.foreground_display_name))
    : null;
  const isFocused = Boolean(live?.is_active && foregroundApp);
  const enabledApps = apps.filter((app) => app.enabled);
  const choices = enabledApps.length ? enabledApps : apps;
  const selected = foregroundApp || choices[Math.floor(Date.now() / 8000) % choices.length];
  const key = selected.rule_key || selected.exe_name;
  const todaySeconds = Number(state.todayByRule?.[key] || 0);
  const seconds = isFocused ? Number(live.session_active_seconds || 0) : todaySeconds;

  let kicker = "NOT IN FOCUS";
  let note = "Today’s tracked time · switches to the app in focus.";
  if (live?.paused) {
    kicker = foregroundApp ? "PAUSED" : "TRACKING PAUSED";
    note = "Tracking is paused · today’s time shown.";
  } else if (live?.status === "idle_focused" && foregroundApp) {
    kicker = "IDLE IN APP";
    note = "Timer pauses while you’re idle.";
  } else if (isFocused) {
    kicker = "APP IN FOCUS";
    note = "Counting time in this app now.";
  }

  card.classList.toggle("is-inactive", !isFocused);
  document.getElementById("appTimerKicker").textContent = kicker;
  document.getElementById("appTimerLarge").textContent = fmtClock(seconds);
  document.getElementById("appTimerName").textContent = selected.display_name;
  document.getElementById("appTimerNote").textContent = note;
}

async function addTrackedApp(exeName, displayName, titleFilter = "") {
  const color = PALETTE[state.trackedApps.length % PALETTE.length];
  await api("/api/tracked-apps", {
    method: "POST",
    body: JSON.stringify({
      exe_name: exeName,
      title_filter: titleFilter,
      display_name: displayName || (titleFilter || exeName),
      color,
    }),
  });
  await refreshAll();
}

async function loadTrackedApps(force = false) {
  const todayStr = localTodayStr();
  const [data, todayB] = await Promise.all([
    api("/api/tracked-apps"),
    api(`/api/breakdown?day=${encodeURIComponent(todayStr)}`),
  ]);
  state.trackedApps = data.apps || [];
  const sidebarTrackers = document.getElementById("sidebarTrackers");
  const sidebarShelf = document.querySelector(".sidebar-tracker-shelf");
  sidebarTrackers.innerHTML = "";
  sidebarShelf.hidden = state.trackedApps.length === 0;
  if (!state.trackedApps.length) {
    // Keep the shelf clean until there is something to show.
  } else {
    for (const app of state.trackedApps) {
      const key = app.rule_key || app.exe_name;
      const item = document.createElement("button");
      item.className = `sidebar-tracker${state.heatmapApp === key ? " active" : ""}`;
      item.innerHTML = `<span class="color-dot" style="background:${app.color}"></span><span>${escapeHtml(app.display_name)}</span>`;
      item.title = `Show ${app.display_name} on the map`;
      item.addEventListener("click", async () => {
        state.heatmapApp = key;
        switchTab("overview");
        await Promise.all([loadTrackedApps(), loadHeatmap()]);
      });
      sidebarTrackers.appendChild(item);
    }
  }
  state.todayByRule = {};
  for (const item of todayB.items || []) {
    state.todayByRule[item.rule_key || item.exe_name] = item.active_seconds || 0;
  }

  const chipBar = document.getElementById("heatmapAppChips");
  chipBar.innerHTML = "";
  const allBtn = document.createElement("button");
  allBtn.className = `filter-chip${state.heatmapApp === "all" ? " active" : ""}`;
  allBtn.textContent = "All";
  allBtn.addEventListener("click", async () => {
    state.heatmapApp = "all";
    await Promise.all([loadTrackedApps(), loadHeatmap()]);
  });
  chipBar.appendChild(allBtn);

  for (const app of state.trackedApps) {
    const key = app.rule_key || app.exe_name;
    const chip = document.createElement("button");
    chip.className = `filter-chip${state.heatmapApp === key ? " active" : ""}`;
    chip.innerHTML = `<span class="color-dot" style="background:${app.color}"></span>${escapeHtml(app.display_name)}`;
    chip.addEventListener("click", async () => {
      state.heatmapApp = key;
      await Promise.all([loadTrackedApps(), loadHeatmap()]);
    });
    chipBar.appendChild(chip);
  }

  const trackedWholeExes = new Set(
    state.trackedApps.filter((a) => !a.title_filter).map((a) => a.exe_name)
  );
  const presetBox = document.getElementById("presetChips");
  presetBox.innerHTML = "";
  for (const p of PRESETS) {
    if (trackedWholeExes.has(p.exe_name)) continue;
    const btn = document.createElement("button");
    btn.className = "preset-chip";
    btn.textContent = `+ ${p.display_name}`;
    btn.addEventListener("click", () => addTrackedApp(p.exe_name, p.display_name));
    presetBox.appendChild(btn);
  }

  const container = document.getElementById("trackedAppsList");
  if (!force && container.querySelector(".rename-app-form")) {
    paintAppSessionTimer(state.live);
    return;
  }
  if (state.trackedApps.length === 0) {
    container.innerHTML = "";
    container.hidden = true;
    paintAppSessionTimer(state.live);
    return;
  }

  container.hidden = false;
  container.innerHTML = "";
  state.trackedApps.forEach((app) => {
    const key = app.rule_key || app.exe_name;
    const todaySec = state.todayByRule[key] || 0;
    const isLiveNow = Boolean(
      state.liveExe
      && state.liveExe.toLowerCase() === app.exe_name.toLowerCase()
      && (!state.live?.foreground_display_name || app.display_name === state.live.foreground_display_name)
      && app.enabled
    );
    const subtitle = app.title_filter
      ? `${app.exe_name} · "${app.title_filter}"`
      : app.exe_name;
    const row = document.createElement("div");
    row.className = `app-row${app.enabled ? "" : " paused"}`;
    row.innerHTML = `
      <div class="app-row-left">
        <span class="color-dot" style="background:${app.color || "#3b7a4b"}"></span>
        <div class="app-row-meta">
          <strong class="app-display-name">${escapeHtml(app.display_name)}</strong>
          <span>${escapeHtml(subtitle)}</span>
        </div>
      </div>
      <div class="app-row-right">
        ${isLiveNow ? `<span class="live-tag">Active</span>` : ""}
        <span class="row-time">${todaySec > 0 ? fmtShortDuration(todaySec) : (app.enabled ? "—" : "Paused")}</span>
        <button class="row-action rename-btn" type="button">Rename</button>
        <button class="row-action toggle-btn">${app.enabled ? "Pause" : "Resume"}</button>
        <button class="row-action del remove-btn">Remove</button>
      </div>
    `;
    row.querySelector(".rename-btn").addEventListener("click", () => {
      const meta = row.querySelector(".app-row-meta");
      meta.innerHTML = `<form class="rename-app-form"><input class="clean-input rename-app-input" maxlength="80" aria-label="Application display name" value="${escapeHtml(app.display_name)}"><button class="row-action" type="submit">Save</button><button class="row-action rename-cancel" type="button">Cancel</button></form><span>${escapeHtml(subtitle)}</span>`;
      const form = meta.querySelector(".rename-app-form");
      const input = meta.querySelector(".rename-app-input");
      input.focus(); input.select();
      form.addEventListener("submit", async (event) => {
        event.preventDefault();
        const displayName = input.value.trim();
        if (!displayName) { input.focus(); return; }
        const result = await api("/api/tracked-apps", { method: "PATCH", body: JSON.stringify({ rule_key: key, display_name: displayName }) });
        if (result.ok) {
          form.remove();
          await refreshAll();
        }
      });
      meta.querySelector(".rename-cancel").addEventListener("click", () => loadTrackedApps(true));
    });
    row.querySelector(".toggle-btn").addEventListener("click", async () => {
      await api("/api/tracked-apps", {
        method: "PATCH",
        body: JSON.stringify({ rule_key: key, enabled: !app.enabled }),
      });
      await refreshAll();
    });
    row.querySelector(".remove-btn").addEventListener("click", async () => {
      await api(`/api/tracked-apps?rule_key=${encodeURIComponent(key)}`, { method: "DELETE" });
      if (state.heatmapApp === key) state.heatmapApp = "all";
      await refreshAll();
    });
    container.appendChild(row);
  });
  paintAppSessionTimer(state.live);
}

function renderRunningApps() {
  const trackedWholeExes = new Set(
    state.trackedApps.filter((a) => !a.title_filter).map((a) => a.exe_name)
  );
  const container = document.getElementById("runningAppsList");
  const q = state.searchQuery.trim().toLowerCase();
  const apps = state.runningApps.filter(
    (a) =>
      !q ||
      a.display_name.toLowerCase().includes(q) ||
      a.exe_name.toLowerCase().includes(q) ||
      a.sample_title.toLowerCase().includes(q)
  );

  const picker = document.getElementById("runningAppSelect");
  if (picker) {
    const previous = picker.value;
    picker.innerHTML = '<option value="">Choose an open app…</option>';
    for (const app of apps) {
      if (trackedWholeExes.has(app.exe_name)) continue;
      const option = document.createElement("option");
      option.value = app.exe_name;
      option.textContent = app.display_name;
      picker.appendChild(option);
    }
    if ([...picker.options].some((option) => option.value === previous)) picker.value = previous;
  }

  if (apps.length === 0) {
    container.innerHTML = `<div class="empty-state">No matching open windows.</div>`;
    return;
  }

  container.innerHTML = "";
  for (const app of apps) {
    const isTracked = trackedWholeExes.has(app.exe_name);
    const btn = document.createElement("button");
    btn.className = "win-tile";
    btn.disabled = isTracked;
    btn.title = app.sample_title || app.exe_name;
    btn.innerHTML = `
      <div class="win-info">
        <strong>${escapeHtml(app.display_name)}</strong>
        <span>${escapeHtml(app.sample_title || app.exe_name)}</span>
      </div>
      <span class="win-action">${isTracked ? "Added" : "Track"}</span>
    `;
    if (!isTracked) {
      btn.addEventListener("click", () => addTrackedApp(app.exe_name, app.display_name));
    }
    container.appendChild(btn);
  }
}

async function loadRunningApps() {
  const data = await api("/api/running-apps");
  state.runningApps = data.apps || [];
  renderRunningApps();
}

function syncYearSelectors(years) {
  state.availableYears = years && years.length ? years : [new Date().getFullYear()];
  const mapSelect = document.getElementById("heatmapYearSelect");
  if (mapSelect) {
    const currentVal = state.heatmapYear;
    mapSelect.innerHTML = "";
    for (const yr of state.availableYears) {
      const opt = document.createElement("option");
      opt.value = String(yr);
      opt.textContent = String(yr);
      mapSelect.appendChild(opt);
    }
    const rolling = document.createElement("option");
    rolling.value = "rolling";
    rolling.textContent = "Last 365 days";
    mapSelect.appendChild(rolling);
    const validValues = new Set([...state.availableYears.map(String), "rolling"]);
    if (!validValues.has(currentVal)) state.heatmapYear = String(state.availableYears[0]);
    mapSelect.value = state.heatmapYear;
  }
  const insSelect = document.getElementById("insightsYearSelect");
  if (insSelect) {
    insSelect.innerHTML = "";
    const rollingOpt = document.createElement("option");
    rollingOpt.value = "";
    rollingOpt.textContent = "Recent range";
    insSelect.appendChild(rollingOpt);
    for (const yr of state.availableYears) {
      const opt = document.createElement("option");
      opt.value = String(yr);
      opt.textContent = `${yr} (full year)`;
      insSelect.appendChild(opt);
    }
    if (state.insightsYear && !state.availableYears.map(String).includes(state.insightsYear)) {
      state.insightsYear = "";
    }
    insSelect.value = state.insightsYear;
  }
}

async function loadHeatmap() {
  const yearQuery = state.heatmapYear === "rolling"
    ? "days=365"
    : `year=${encodeURIComponent(state.heatmapYear)}`;
  const data = await api(`/api/heatmap?${yearQuery}&app=${encodeURIComponent(state.heatmapApp)}`);
  const days = data.days || [];
  if (Array.isArray(data.available_years)) {
    syncYearSelectors(data.available_years);
  }
  state.noteDays = new Set(data.note_days || []);

  const todayStr = data.today || localTodayStr();
  const todayObj = days.find((d) => d.day === todayStr) || {
    active_seconds: Number(data.today_active_seconds || 0),
    focused_seconds: Number(data.today_focused_seconds || 0),
  };
  const todayPct = todayObj.focused_seconds > 0
    ? Math.round((todayObj.active_seconds / todayObj.focused_seconds) * 100)
    : 0;

  document.getElementById("statTodayActive").textContent = fmtShortDuration(todayObj.active_seconds);
  document.getElementById("statTodayFocused").textContent = `${fmtShortDuration(todayObj.focused_seconds)} focused · ${todayPct}%`;
  document.getElementById("statCurrentStreak").textContent = `${data.current_streak}d`;
  document.getElementById("statLongestStreak").textContent = `Best: ${data.longest_streak}d · ${data.active_days} days`;
  const totalPrefix = state.heatmapYear === "rolling" ? "365d total" : `${state.heatmapYear} total`;
  document.getElementById("statTotalActive").textContent = `${totalPrefix}: ${fmtShortDuration(data.total_active_seconds)}`;

  const grid = document.getElementById("heatmapGrid");
  const monthsBar = document.getElementById("heatmapMonths");
  const tooltip = document.getElementById("tooltip");
  grid.innerHTML = "";
  monthsBar.innerHTML = "";

  if (days.length === 0) return;

  const firstWeekday = days[0].weekday;
  for (let i = 0; i < firstWeekday; i++) {
    const empty = document.createElement("div");
    empty.className = "cell empty";
    grid.appendChild(empty);
  }

  let lastMonth = -1;
  const totalCols = Math.ceil((firstWeekday + days.length) / 7);
  for (let col = 0; col < totalCols; col++) {
    const idx = col * 7 - firstWeekday;
    const sample = days[Math.max(0, idx)];
    const monthSpan = document.createElement("span");
    if (sample) {
      const m = new Date(sample.day + "T00:00:00").getMonth();
      if (m !== lastMonth) {
        monthSpan.textContent = new Date(sample.day + "T00:00:00").toLocaleString("en-US", { month: "short" });
        lastMonth = m;
      }
    }
    monthsBar.appendChild(monthSpan);
  }

  for (const item of days) {
    const cell = document.createElement("div");
    const lvl = levelForSeconds(item.active_seconds);
    const hasNote = state.noteDays.has(item.day);
    cell.className = `cell level-${lvl}${item.day === state.selectedDay ? " selected" : ""}${hasNote ? " has-note" : ""}`;
    cell.addEventListener("mouseenter", (e) => {
      const pct = item.focused_seconds > 0
        ? Math.round((item.active_seconds / item.focused_seconds) * 100)
        : 0;
      const noteLine = state.noteDays.has(item.day) ? "<br/><em>Notebook note saved</em>" : "";
      tooltip.innerHTML = `
        <strong>${item.day}</strong><br/>
        Active: ${fmtDuration(item.active_seconds)}<br/>
        Focused: ${fmtDuration(item.focused_seconds)} (${pct}%)${noteLine}
      `;
      tooltip.style.left = `${e.clientX + 12}px`;
      tooltip.style.top = `${e.clientY + 12}px`;
      tooltip.classList.remove("hidden");
    });
    cell.addEventListener("mousemove", (e) => {
      tooltip.style.left = `${e.clientX + 12}px`;
      tooltip.style.top = `${e.clientY + 12}px`;
    });
    cell.addEventListener("mouseleave", () => tooltip.classList.add("hidden"));
    cell.addEventListener("click", async () => {
      state.selectedDay = item.day;
      state.breakdownScope = "day";
      updateScopeButtons();
      await Promise.all([loadHeatmap(), loadBreakdownAndSessions(), loadSelectedDayNote(item.day)]);
      if (state.notebookOpen) await switchNotebookDay(item.day);
    });
    cell.addEventListener("dblclick", async () => {
      state.selectedDay = item.day;
      await openNotebook(item.day);
    });
    grid.appendChild(cell);
  }

  const label = state.selectedDay === todayStr ? `Today (${todayStr})` : state.selectedDay;
  document.getElementById("selectedDayBanner").textContent = label;
  document.getElementById("sessionsDayBadge").textContent = label;
}

function updateScopeButtons() {
  document.getElementById("scopeDayBtn").classList.toggle("active", state.breakdownScope === "day");
  document.getElementById("scope30dBtn").classList.toggle("active", state.breakdownScope === "30d");
}

async function loadBreakdownAndSessions(force = false) {
  const isDay = state.breakdownScope === "day";
  const breakdownUrl = isDay
    ? `/api/breakdown?day=${encodeURIComponent(state.selectedDay)}`
    : `/api/breakdown?days=30`;
  document.getElementById("breakdownTitle").textContent = isDay
    ? `Time by App (${state.selectedDay})`
    : "Time by App (30 Days)";

  const todayStr = localTodayStr();
  const [bData, sData, todayB] = await Promise.all([
    api(breakdownUrl),
    api(`/api/sessions?day=${encodeURIComponent(state.selectedDay)}&limit=50`),
    api(`/api/breakdown?day=${encodeURIComponent(todayStr)}`),
  ]);

  const topToday = (todayB.items || [])[0];
  document.getElementById("statTopApp").textContent = topToday ? topToday.display_name : "—";
  state.todayByRule = {};
  for (const item of todayB.items || []) {
    state.todayByRule[item.rule_key || item.exe_name] = item.active_seconds || 0;
  }
  paintAppSessionTimer(state.live);

  const bList = document.getElementById("breakdownList");
  const items = bData.items || [];
  if (items.length === 0) {
    bList.innerHTML = "";
  } else {
    const maxSec = Math.max(...items.map((i) => i.active_seconds), 1);
    bList.innerHTML = "";
    for (const item of items) {
      const pct = Math.round((item.active_seconds / maxSec) * 100);
      const el = document.createElement("div");
      el.className = "breakdown-row";
      el.innerHTML = `
        <div class="breakdown-name">
          <span class="color-dot" style="background:${item.color}"></span>
          <span>${escapeHtml(item.display_name)}</span>
        </div>
        <div class="bar-track">
          <div class="bar-fill" style="width:${pct}%;background:${item.color}"></div>
        </div>
        <div class="breakdown-time">${fmtDuration(item.active_seconds)}</div>
      `;
      bList.appendChild(el);
    }
  }

  const sList = document.getElementById("sessionsList");
  if (!force && sList.querySelector(".rename-app-form")) return;
  const sessions = sData.sessions || [];
  if (sessions.length === 0) {
    sList.innerHTML = "";
  } else {
    sList.innerHTML = "";
    for (const s of sessions) {
      const startTime = (s.started_at || "").slice(11, 16);
      const endTime = (s.ended_at || "").slice(11, 16);
      const rate = s.focused_seconds > 0 ? Math.round((s.active_seconds / s.focused_seconds) * 100) : 0;
      const el = document.createElement("div");
      el.className = "session-row";
      el.innerHTML = `
        <div class="session-left">
          <span class="color-dot" style="background:${s.color || "#3d7a52"}"></span>
          <span class="session-clock">${startTime}–${endTime}</span>
          <strong class="session-name">${escapeHtml(s.display_name)}</strong>
          <span class="session-title">${escapeHtml(s.window_title || "")}</span>
        </div>
        <div class="session-right">
          <span>${fmtDuration(s.active_seconds)} (${rate}%)</span>
          <button class="row-action rename-session-btn" type="button" title="Rename this session">Rename</button>
          <button class="row-action del del-session-btn" type="button" title="Remove this session">Remove</button>
        </div>
      `;
      const renameBtn = el.querySelector(".rename-session-btn");
      renameBtn.addEventListener("click", () => {
        const left = el.querySelector(".session-left");
        const nameEl = left.querySelector(".session-name");
        if (!nameEl) return;
        renameBtn.hidden = true;
        const form = document.createElement("form");
        form.className = "rename-app-form";
        form.autocomplete = "off";
        form.innerHTML = `<input type="text" class="clean-input rename-app-input" maxlength="80" autocomplete="new-password" aria-label="Session name" value="${escapeHtml(s.display_name)}"><button class="row-action" type="submit">Save</button><button class="row-action rename-cancel" type="button">Cancel</button>`;
        nameEl.replaceWith(form);
        const input = form.querySelector(".rename-app-input");
        input.focus();
        input.select();
        input.addEventListener("keydown", (event) => {
          if (event.key === "Escape") {
            event.stopPropagation();
            loadBreakdownAndSessions(true);
          }
        });
        form.addEventListener("submit", async (event) => {
          event.preventDefault();
          const displayName = input.value.trim();
          if (!displayName) {
            input.focus();
            return;
          }
          const result = await api("/api/sessions", {
            method: "PATCH",
            body: JSON.stringify({ id: s.id, display_name: displayName }),
          });
          if (result.ok) {
            await Promise.all([loadHeatmap(), loadBreakdownAndSessions(true)]);
            if (state.activeTab === "insights") await loadInsights();
          }
        });
        form.querySelector(".rename-cancel").addEventListener("click", () => loadBreakdownAndSessions(true));
      });
      el.querySelector(".del-session-btn").addEventListener("click", async () => {
        await api(`/api/sessions?id=${encodeURIComponent(s.id)}`, { method: "DELETE" });
        await Promise.all([loadHeatmap(), loadBreakdownAndSessions(true)]);
        if (state.activeTab === "insights") await loadInsights();
      });
      sList.appendChild(el);
    }
  }
}

async function loadInsights() {
  const query = state.insightsYear
    ? `year=${encodeURIComponent(state.insightsYear)}`
    : `days=${state.insightsDays}`;
  const data = await api(`/api/insights?${query}`);
  if (Array.isArray(data.available_years)) {
    syncYearSelectors(data.available_years);
  }
  const hourly = data.hourly_seconds || [];
  const weekdays = data.weekday_seconds || [];
  const apps = data.apps || [];

  const fmtHour = (h) => {
    if (h === null || h === undefined) return "—";
    if (h === 0) return "12 AM";
    if (h < 12) return `${h} AM`;
    if (h === 12) return "12 PM";
    return `${h - 12} PM`;
  };
  const wdNames = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const wdFull = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

  const peakH = data.peak_hour;
  const peakW = data.peak_weekday;
  document.getElementById("peakHourStamp").textContent = `Peak: ${fmtHour(peakH)}`;
  document.getElementById("peakWeekdayStamp").textContent =
    peakW !== null && peakW !== undefined ? `Best: ${wdFull[peakW]}` : "Best: —";
  document.getElementById("focusRateStamp").textContent = `${data.focus_rate || 0}% active`;

  if (data.total_active_seconds > 0 && peakH !== null) {
    document.getElementById("insightSummaryLine").textContent =
      `Most active around ${fmtHour(peakH)} on ${wdFull[peakW]}s · ${fmtShortDuration(data.total_active_seconds)} logged (${data.focus_rate}% hands-on)`;
  } else {
    document.getElementById("insightSummaryLine").textContent =
      "Log a few sessions to see your peak hours and weekly rhythm.";
  }

  // 24-hour chart
  const hBox = document.getElementById("hourlyChart");
  const maxH = Math.max(...hourly, 60);
  hBox.innerHTML = "";
  for (let h = 0; h < 24; h++) {
    const sec = hourly[h] || 0;
    const pct = sec > 0 ? Math.max(6, Math.round((sec / maxH) * 100)) : 3;
    const lbl = h % 3 === 0 ? (h === 0 ? "12a" : h < 12 ? `${h}a` : h === 12 ? "12p" : `${h - 12}p`) : "";
    const col = document.createElement("div");
    col.className = "hour-col";
    col.title = `${fmtHour(h)}: ${fmtDuration(sec)}`;
    col.innerHTML = `
      <div class="hour-bar${h === peakH && sec > 0 ? " peak" : ""}" style="height:${pct}%; opacity:${sec > 0 ? 1 : 0.25}"></div>
      <span class="hour-lbl">${lbl}</span>
    `;
    hBox.appendChild(col);
  }

  // Weekday chart
  const wBox = document.getElementById("weekdayChart");
  const maxW = Math.max(...weekdays, 60);
  wBox.innerHTML = "";
  for (let w = 0; w < 7; w++) {
    const sec = weekdays[w] || 0;
    const pct = sec > 0 ? Math.max(6, Math.round((sec / maxW) * 100)) : 4;
    const col = document.createElement("div");
    col.className = "wd-col";
    col.title = `${wdFull[w]}: ${fmtDuration(sec)}`;
    col.innerHTML = `
      <div class="wd-bar${w === peakW && sec > 0 ? " peak" : ""}" style="height:${pct}%; opacity:${sec > 0 ? 1 : 0.25}"></div>
      <span class="wd-lbl">${wdNames[w]}</span>
    `;
    wBox.appendChild(col);
  }

  // App Share SVG Donut
  const svg = document.getElementById("appDonutSvg");
  const legend = document.getElementById("donutLegend");
  const activeApps = apps.filter((a) => a.active_seconds > 0);
  const totalAct = activeApps.reduce((acc, a) => acc + a.active_seconds, 0);
  const r = 44;
  const circ = 2 * Math.PI * r;

  if (totalAct <= 0) {
    svg.innerHTML = "";
    legend.innerHTML = "";
    return;
  }

  let offset = 0;
  let circles = "";
  for (const app of activeApps) {
    const frac = app.active_seconds / totalAct;
    const len = frac * circ;
    circles += `<circle cx="60" cy="60" r="${r}" fill="none" stroke="${app.color}" stroke-width="18" stroke-dasharray="${len} ${circ - len}" stroke-dashoffset="${-offset}" />`;
    offset += len;
  }
  svg.innerHTML = circles;

  legend.innerHTML = activeApps
    .slice(0, 5)
    .map((app) => {
      const pct = Math.round((app.active_seconds / totalAct) * 100);
      return `
        <div class="donut-item">
          <div class="donut-item-left">
            <span class="color-dot" style="background:${app.color}"></span>
            <span>${escapeHtml(app.display_name)}</span>
          </div>
          <span class="donut-pct">${pct}% · ${fmtShortDuration(app.active_seconds)}</span>
        </div>
      `;
    })
    .join("");
}

async function loadSelectedDayNote(day = state.selectedDay) {
  const data = await api(`/api/notes?day=${encodeURIComponent(day)}`);
  state.selectedDayNote = {
    day: data.day || day,
    content: data.content || "",
    updated_at: data.updated_at || "",
  };
  paintSelectedDayNoteCard();
}

function paintSelectedDayNoteCard() {
  const note = state.selectedDayNote;
  const todayStr = localTodayStr();
  const label = document.getElementById("dayNoteLabel");
  const preview = document.getElementById("dayNotePreview");
  const editBtn = document.getElementById("editDayNoteBtn");
  const exportBtn = document.getElementById("exportDayNoteBtn");
  if (!label || !preview || !editBtn || !exportBtn) return;

  const dayTitle = note.day === todayStr ? `Today (${note.day})` : note.day;
  label.textContent = `Notebook · ${dayTitle}`;
  const trimmed = (note.content || "").trim();
  if (trimmed) {
    const singleLine = trimmed.replace(/\s+/g, " ");
    preview.textContent = singleLine.length > 150 ? `${singleLine.slice(0, 147)}…` : singleLine;
    preview.classList.remove("is-empty");
    editBtn.textContent = "Open note";
    exportBtn.hidden = false;
  } else {
    preview.textContent = "No note for this day yet. Click to open your notebook page.";
    preview.classList.add("is-empty");
    editBtn.textContent = "Write note";
    exportBtn.hidden = true;
  }
}

async function flushNotebookSave() {
  clearTimeout(state.notebookTimer);
  state.notebookTimer = null;
  if (!state.notebookDirty) return;
  const editor = document.getElementById("notebookEditor");
  const saveStatus = document.getElementById("notebookSaveStatus");
  const content = editor ? editor.value : "";
  const day = state.notebookDay;
  if (saveStatus) saveStatus.textContent = "Saving…";
  const result = await api("/api/notes", {
    method: "POST",
    body: JSON.stringify({ day, content }),
  });
  state.notebookDirty = false;
  if (content.trim()) state.noteDays.add(day);
  else state.noteDays.delete(day);
  if (day === state.selectedDay) {
    state.selectedDayNote = {
      day,
      content: result.content || "",
      updated_at: result.updated_at || "",
    };
    paintSelectedDayNoteCard();
  }
  if (saveStatus) saveStatus.textContent = content.trim() ? "Saved" : "Cleared";
  await Promise.all([loadHeatmap(), loadNotebookIndex(day.slice(0, 4))]);
}

async function loadNotebookIndex(yearStr) {
  const list = document.getElementById("notebookIndexList");
  const heading = document.getElementById("notebookIndexLabel");
  if (!list || !heading) return;
  heading.textContent = `Notes in ${yearStr}`;
  const data = await api(`/api/notes?year=${encodeURIComponent(yearStr)}`);
  const notes = data.notes || [];
  list.innerHTML = "";
  if (!notes.length) {
    const empty = document.createElement("div");
    empty.className = "sidebar-empty";
    empty.textContent = `No saved notes in ${yearStr} yet.`;
    list.appendChild(empty);
    return;
  }
  for (const item of notes) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `notebook-index-item${item.day === state.notebookDay ? " active" : ""}`;
    const snippet = (item.content || "").trim().replace(/\s+/g, " ");
    btn.innerHTML = `<strong>${escapeHtml(item.day)}</strong><span>${escapeHtml(snippet)}</span>`;
    btn.addEventListener("click", async () => {
      state.selectedDay = item.day;
      state.breakdownScope = "day";
      updateScopeButtons();
      await switchNotebookDay(item.day);
      await Promise.all([loadHeatmap(), loadBreakdownAndSessions(), loadSelectedDayNote(item.day)]);
    });
    list.appendChild(btn);
  }
}

async function switchNotebookDay(day) {
  if (state.notebookDirty && state.notebookDay !== day) {
    await flushNotebookSave();
  }
  state.notebookDay = day;
  state.notebookDirty = false;
  const editor = document.getElementById("notebookEditor");
  const titleEl = document.getElementById("notebookDateTitle");
  const subEl = document.getElementById("notebookDaySub");
  const statsEl = document.getElementById("notebookDayStats");
  const saveStatus = document.getElementById("notebookSaveStatus");
  const exportStatus = document.getElementById("notebookExportStatus");
  if (exportStatus) exportStatus.textContent = "";

  const todayStr = localTodayStr();
  if (titleEl) titleEl.textContent = day === todayStr ? "Today" : day;
  if (subEl) subEl.textContent = formatLongDay(day);
  if (saveStatus) saveStatus.textContent = "Loading…";

  const [noteData, dayB] = await Promise.all([
    api(`/api/notes?day=${encodeURIComponent(day)}`),
    api(`/api/breakdown?day=${encodeURIComponent(day)}`),
  ]);

  if (editor) editor.value = noteData.content || "";
  if (saveStatus) saveStatus.textContent = (noteData.content || "").trim() ? "Saved" : "Blank page";

  if (statsEl) {
    const items = dayB.items || [];
    const totalSec = items.reduce((acc, item) => acc + (item.active_seconds || 0), 0);
    if (totalSec > 0) {
      const top = items.slice(0, 3).map((item) => `${item.display_name} (${fmtShortDuration(item.active_seconds)})`).join(" · ");
      statsEl.innerHTML = `<strong>${fmtDuration(totalSec)} tracked</strong><br/>${escapeHtml(top)}`;
    } else {
      statsEl.textContent = "No tracked time logged on this day.";
    }
  }
  await loadNotebookIndex(day.slice(0, 4));
}

async function openNotebook(day = state.selectedDay) {
  const modal = document.getElementById("notebookModal");
  if (!modal) return;
  modal.classList.remove("hidden");
  state.notebookOpen = true;
  await switchNotebookDay(day);
  document.getElementById("notebookEditor")?.focus();
}

async function closeNotebook() {
  if (!state.notebookOpen) return;
  await flushNotebookSave();
  document.getElementById("notebookModal")?.classList.add("hidden");
  state.notebookOpen = false;
}

async function exportSingleNote(day, content, statusEl = null) {
  const text = (content || "").trim();
  if (!text) return;
  const md = `# ${formatLongDay(day)} (${day})\n\n${content.trimEnd()}\n`;
  try {
    await saveTextFile(`habitmap-note-${day}.md`, md, "text/markdown;charset=utf-8", ".md", "Markdown Note");
    if (statusEl) statusEl.textContent = "Note exported";
  } catch (error) {
    if (statusEl) statusEl.textContent = error?.name === "AbortError" ? "Export cancelled." : "Export failed.";
  }
}

async function refreshAll() {
  await Promise.all([
    loadStatus(),
    loadTrackedApps(true),
    loadHeatmap(),
    loadBreakdownAndSessions(true),
    loadSelectedDayNote(state.selectedDay),
  ]);
  await loadRunningApps();
  if (state.activeTab === "insights") await loadInsights();
}

document.querySelectorAll(".nav-item").forEach((tab) => {
  tab.addEventListener("click", () => switchTab(tab.dataset.tab));
});

const settingsBtn = document.getElementById("settingsBtn");
const settingsPopover = document.getElementById("settingsPopover");
function positionSettingsPopover() {
  if (settingsPopover.classList.contains("hidden")) return;
  const anchor = settingsBtn.getBoundingClientRect();
  const box = settingsPopover.getBoundingClientRect();
  const margin = 12;
  const left = Math.max(margin, Math.min(anchor.left, window.innerWidth - box.width - margin));
  let top = anchor.top - box.height - 8;
  if (top < margin) top = Math.min(anchor.bottom + 8, window.innerHeight - box.height - margin);
  top = Math.max(margin, Math.min(top, window.innerHeight - box.height - margin));
  settingsPopover.style.left = `${left}px`;
  settingsPopover.style.top = `${top}px`;
}
settingsBtn.addEventListener("click", (e) => {
  e.stopPropagation();
  const opening = settingsPopover.classList.contains("hidden");
  settingsPopover.classList.toggle("hidden", !opening);
  if (opening) { settingsPopover.scrollTop = 0; requestAnimationFrame(positionSettingsPopover); }
});
window.addEventListener("resize", positionSettingsPopover);
document.addEventListener("click", (e) => {
  if (!settingsPopover.contains(e.target) && e.target !== settingsBtn) {
    settingsPopover.classList.add("hidden");
  }
});

document.getElementById("pauseBtn").addEventListener("click", async () => {
  await api("/api/pause", { method: "POST", body: JSON.stringify({ paused: !state.paused }) });
  await loadStatus();
});

const appearanceDefaults = { theme: "grove", accent: "#365c48" };
let appearanceSyncTimer = null;
function readAppearance() {
  try { return { ...appearanceDefaults, ...JSON.parse(localStorage.getItem("habitmap-appearance") || "{}") }; }
  catch { return { ...appearanceDefaults }; }
}
function syncAppearanceToHost(settings, immediate = false) {
  clearTimeout(appearanceSyncTimer);
  const send = () => {
    api("/api/settings", {
      method: "POST",
      body: JSON.stringify({ theme: settings.theme, accent: settings.accent }),
    }).catch(() => {});
  };
  if (immediate) send();
  else appearanceSyncTimer = setTimeout(send, 50);
}
function applyAppearance(settings = readAppearance()) {
  const rgb = settings.accent.match(/^#([0-9a-f]{6})$/i)?.[1] || "365c48";
  const channels = [0, 2, 4].map((i) => parseInt(rgb.slice(i, i + 2), 16));
  const accentInk = channels[0] * 0.299 + channels[1] * 0.587 + channels[2] * 0.114 > 160 ? "#1c211d" : "#ffffff";
  document.documentElement.dataset.theme = settings.theme;
  document.documentElement.style.setProperty("--accent", settings.accent);
  document.documentElement.style.setProperty("--accent-ink", accentInk);
  document.documentElement.style.setProperty("--accent-soft", `color-mix(in srgb, ${settings.accent} 14%, transparent)`);
  document.documentElement.style.setProperty("--green", settings.accent);
  document.documentElement.style.setProperty("--green-soft", `color-mix(in srgb, ${settings.accent} 14%, transparent)`);
  document.documentElement.style.setProperty("--lvl-3", `color-mix(in srgb, ${settings.accent} 68%, white)`);
  document.documentElement.style.setProperty("--lvl-4", settings.accent);
  document.getElementById("themeSelect").value = settings.theme;
  document.getElementById("accentColor").value = settings.accent;
}
function saveAppearance(immediate = true) {
  const settings = {
    theme: document.getElementById("themeSelect").value,
    accent: document.getElementById("accentColor").value,
  };
  localStorage.setItem("habitmap-appearance", JSON.stringify(settings));
  applyAppearance(settings);
  syncAppearanceToHost(settings, immediate);
}
const initialAppearance = readAppearance();
applyAppearance(initialAppearance);
syncAppearanceToHost(initialAppearance, true);
document.getElementById("themeSelect").addEventListener("change", () => saveAppearance(true));
document.getElementById("accentColor").addEventListener("input", () => saveAppearance(false));
document.getElementById("accentColor").addEventListener("change", () => saveAppearance(true));
const activityHistoryKey = "habitmap-manual-activities";
function readActivityHistory() {
  let names = [];
  try {
    const saved = JSON.parse(localStorage.getItem(activityHistoryKey) || "[]");
    if (Array.isArray(saved)) names = saved.filter((name) => typeof name === "string");
  } catch { /* A malformed local history should not block tracking. */ }
  const last = localStorage.getItem("habitmap-last-manual-activity") || "";
  if (last) names.unshift(last);
  const seen = new Set();
  return names.map((name) => name.trim()).filter((name) => {
    const key = name.toLocaleLowerCase();
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, 12);
}
let activityHistory = readActivityHistory();
function renderActivityHistory() {
  const shelf = document.getElementById("activityPresets");
  shelf.replaceChildren();
  shelf.hidden = activityHistory.length === 0;
  for (const name of activityHistory) {
    const item = document.createElement("span");
    item.className = "activity-history-item";
    const button = document.createElement("button");
    button.type = "button";
    button.className = "activity-quick";
    button.textContent = name;
    button.disabled = document.getElementById("manualActivityName").disabled;
    button.addEventListener("click", () => {
      if (activityName.disabled) return;
      activityName.value = name;
      activityForm.requestSubmit();
    });
    const removeButton = document.createElement("button");
    removeButton.type = "button";
    removeButton.className = "activity-remove";
    removeButton.textContent = "×";
    removeButton.title = `Remove ${name} from saved activities`;
    removeButton.setAttribute("aria-label", `Remove ${name} from saved activities`);
    removeButton.addEventListener("click", () => {
      activityHistory = activityHistory.filter((item) => item.toLocaleLowerCase() !== name.toLocaleLowerCase());
      localStorage.setItem(activityHistoryKey, JSON.stringify(activityHistory));
      const last = localStorage.getItem("habitmap-last-manual-activity") || "";
      if (last.toLocaleLowerCase() === name.toLocaleLowerCase()) localStorage.removeItem("habitmap-last-manual-activity");
      renderActivityHistory();
    });
    item.append(button, removeButton);
    shelf.appendChild(item);
  }
}
function rememberActivity(name) {
  activityHistory = [name, ...activityHistory.filter((item) => item.toLocaleLowerCase() !== name.toLocaleLowerCase())].slice(0, 12);
  localStorage.setItem(activityHistoryKey, JSON.stringify(activityHistory));
  localStorage.setItem("habitmap-last-manual-activity", name);
  renderActivityHistory();
}
renderActivityHistory();

document.querySelectorAll(".idle-chip").forEach((btn) => {
  btn.addEventListener("click", async () => {
    await api("/api/settings", {
      method: "POST",
      body: JSON.stringify({ idle_threshold_seconds: Number(btn.dataset.sec) }),
    });
    await loadStatus();
    settingsPopover.classList.add("hidden");
  });
});

document.getElementById("refreshRunningBtn").addEventListener("click", loadRunningApps);
document.getElementById("addSelectedApp").addEventListener("click", async () => {
  const exe = document.getElementById("runningAppSelect").value;
  const app = state.runningApps.find((item) => item.exe_name === exe);
  if (app) await addTrackedApp(app.exe_name, app.display_name);
});
document.getElementById("runningSearchInput").addEventListener("input", (e) => {
  state.searchQuery = e.target.value;
  renderRunningApps();
});

document.getElementById("scopeDayBtn").addEventListener("click", async () => {
  state.breakdownScope = "day";
  updateScopeButtons();
  await loadBreakdownAndSessions();
});

document.getElementById("scope30dBtn").addEventListener("click", async () => {
  state.breakdownScope = "30d";
  updateScopeButtons();
  await loadBreakdownAndSessions();
});

document.getElementById("manualAddForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const exeInput = document.getElementById("manualExeInput");
  const filterInput = document.getElementById("manualFilterInput");
  const nameInput = document.getElementById("manualNameInput");
  const exeName = exeInput.value.trim();
  if (!exeName) return;
  const titleFilter = filterInput.value.trim();
  await addTrackedApp(exeName, nameInput.value.trim() || (titleFilter || exeName), titleFilter);
  exeInput.value = "";
  filterInput.value = "";
  nameInput.value = "";
});

document.getElementById("browserTabForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const browserSelect = document.getElementById("browserSelect");
  const keywordInput = document.getElementById("tabKeywordInput");
  const keyword = keywordInput.value.trim();
  if (!keyword) return;
  const browserLabel = browserSelect.options[browserSelect.selectedIndex].text.split(" ")[0];
  await addTrackedApp(browserSelect.value, `${keyword} (${browserLabel})`, keyword);
  keywordInput.value = "";
});

document.getElementById("clearDayBtn").addEventListener("click", async () => {
  await api(`/api/stats?day=${encodeURIComponent(state.selectedDay)}`, { method: "DELETE" });
  await Promise.all([loadHeatmap(), loadBreakdownAndSessions()]);
});

document.getElementById("heatmapYearSelect")?.addEventListener("change", async (e) => {
  state.heatmapYear = e.target.value;
  await loadHeatmap();
});
document.getElementById("insightsYearSelect")?.addEventListener("change", async (e) => {
  state.insightsYear = e.target.value;
  document.querySelectorAll(".insight-range").forEach((b) => {
    b.classList.toggle("active", !state.insightsYear && Number(b.dataset.days) === state.insightsDays);
  });
  await loadInsights();
});
document.getElementById("openNotebookBtn")?.addEventListener("click", () => openNotebook(state.selectedDay));
document.getElementById("editDayNoteBtn")?.addEventListener("click", () => openNotebook(state.selectedDay));
document.getElementById("dayNotePreview")?.addEventListener("click", () => openNotebook(state.selectedDay));
document.getElementById("exportDayNoteBtn")?.addEventListener("click", () => {
  exportSingleNote(state.selectedDayNote.day, state.selectedDayNote.content);
});
document.getElementById("notebookCloseBtn")?.addEventListener("click", closeNotebook);
document.getElementById("notebookDoneBtn")?.addEventListener("click", closeNotebook);
document.getElementById("notebookModal")?.addEventListener("click", (e) => {
  if (e.target.id === "notebookModal") closeNotebook();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && state.notebookOpen) closeNotebook();
});
document.getElementById("notebookPrevDayBtn")?.addEventListener("click", async () => {
  const prev = shiftDay(state.notebookDay, -1);
  state.selectedDay = prev;
  state.breakdownScope = "day";
  updateScopeButtons();
  await switchNotebookDay(prev);
  await Promise.all([loadHeatmap(), loadBreakdownAndSessions(), loadSelectedDayNote(prev)]);
});
document.getElementById("notebookTodayBtn")?.addEventListener("click", async () => {
  const today = localTodayStr();
  state.selectedDay = today;
  state.breakdownScope = "day";
  updateScopeButtons();
  await switchNotebookDay(today);
  await Promise.all([loadHeatmap(), loadBreakdownAndSessions(), loadSelectedDayNote(today)]);
});
document.getElementById("notebookNextDayBtn")?.addEventListener("click", async () => {
  const next = shiftDay(state.notebookDay, 1);
  state.selectedDay = next;
  state.breakdownScope = "day";
  updateScopeButtons();
  await switchNotebookDay(next);
  await Promise.all([loadHeatmap(), loadBreakdownAndSessions(), loadSelectedDayNote(next)]);
});
document.getElementById("notebookEditor")?.addEventListener("input", () => {
  state.notebookDirty = true;
  const saveStatus = document.getElementById("notebookSaveStatus");
  if (saveStatus) saveStatus.textContent = "Editing…";
  clearTimeout(state.notebookTimer);
  state.notebookTimer = setTimeout(() => { flushNotebookSave(); }, 400);
});
document.getElementById("notebookDeleteBtn")?.addEventListener("click", async () => {
  const editor = document.getElementById("notebookEditor");
  if (editor) editor.value = "";
  state.notebookDirty = true;
  await flushNotebookSave();
});
document.getElementById("notebookExportBtn")?.addEventListener("click", async () => {
  await flushNotebookSave();
  const editor = document.getElementById("notebookEditor");
  const statusEl = document.getElementById("notebookExportStatus");
  const text = editor ? editor.value : "";
  if (!text.trim()) {
    if (statusEl) statusEl.textContent = "Write a note first.";
    return;
  }
  await exportSingleNote(state.notebookDay, text, statusEl);
});

document.getElementById("exportActivityBtn").addEventListener("click", async () => {
  const button = document.getElementById("exportActivityBtn");
  const status = document.getElementById("exportStatus");
  const format = document.getElementById("exportFormat").value;
  const range = document.getElementById("exportRange").value;
  button.disabled = true;
  status.textContent = "Preparing…";
  try {
    const data = await api(`/api/export?range=${encodeURIComponent(range)}`);
    let content;
    let mime;
    let extension;
    let description;
    let labelCount;
    let labelNoun;
    if (format === "notes") {
      const notes = data.notes || [];
      content = [
        "# HabitMap Notebook Notes",
        "",
        ...notes.flatMap((n) => [`## ${n.day}`, "", (n.content || "").trim(), ""]),
      ].join("\n");
      mime = "text/markdown;charset=utf-8";
      extension = ".md";
      description = "Markdown Notes";
      labelCount = notes.length;
      labelNoun = notes.length === 1 ? "note" : "notes";
    } else if (format === "json") {
      content = JSON.stringify(data, null, 2);
      mime = "application/json";
      extension = ".json";
      description = "JSON";
      labelCount = (data.sessions || []).length;
      labelNoun = labelCount === 1 ? "session" : "sessions";
    } else {
      const columns = ["id", "activity", "exe_name", "title", "started_at", "ended_at", "day", "active_seconds", "focused_seconds"];
      const quote = (value) => `"${String(value ?? "").replace(/"/g, '""')}"`;
      content = [columns.join(","), ...(data.sessions || []).map((row) => columns.map((key) => quote(row[key])).join(","))].join("\r\n");
      mime = "text/csv;charset=utf-8";
      extension = ".csv";
      description = "CSV";
      labelCount = (data.sessions || []).length;
      labelNoun = labelCount === 1 ? "session" : "sessions";
    }
    const prefix = format === "notes" ? "habitmap-notes" : "habitmap-activity";
    await saveTextFile(`${prefix}-${range}-${localTodayStr()}${extension}`, content, mime, extension, description);
    status.textContent = `${labelCount} ${labelNoun} exported`;
  } catch (error) {
    status.textContent = error?.name === "AbortError" ? "Export cancelled." : "Export failed. Try again.";
  } finally {
    button.disabled = false;
  }
});

document.querySelectorAll(".insight-range").forEach((btn) => {
  btn.addEventListener("click", async () => {
    state.insightsYear = "";
    state.insightsDays = Number(btn.dataset.days);
    const insSelect = document.getElementById("insightsYearSelect");
    if (insSelect) insSelect.value = "";
    document.querySelectorAll(".insight-range").forEach((b) => {
      b.classList.toggle("active", b === btn);
    });
    await loadInsights();
  });
});

refreshAll();
let offlineActivity = null;
let offlineTick = null;
const activityForm = document.getElementById("manualActivityForm");
const activityName = document.getElementById("manualActivityName");
const activityButton = document.getElementById("manualActivityButton");
const activityReadout = document.getElementById("manualTimerReadout");
function paintOfflineTimer() {
  if (!offlineActivity) return;
  const elapsedMs = offlineActivity.elapsedMs + (offlineActivity.paused ? 0 : Date.now() - offlineActivity.startedAt);
  const elapsed = Math.floor(elapsedMs / 1000);
  activityReadout.textContent = `${offlineActivity.name} · ${offlineActivity.paused ? "Paused · " : ""}${fmtDuration(elapsed)}`;
  document.getElementById("activityTimerLarge").textContent = fmtClock(elapsed);
  document.getElementById("activityTimerName").textContent = offlineActivity.name;
  const pauseButton = document.getElementById("toggleActivityPause");
  pauseButton.textContent = offlineActivity.paused ? "Resume" : "Pause";
  pauseButton.setAttribute("aria-pressed", String(offlineActivity.paused));
  pauseButton.classList.toggle("is-paused", offlineActivity.paused);
}
activityForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!offlineActivity) {
    const name = activityName.value.trim();
    if (!name) return;
    offlineActivity = { name, startedAt: Date.now(), elapsedMs: 0, paused: false };
    rememberActivity(name);
    document.getElementById("activityTimerCard").hidden = false;
    activityName.disabled = true;
    activityButton.hidden = true;
    renderActivityHistory();
    paintOfflineTimer();
    offlineTick = setInterval(paintOfflineTimer, 1000);
    return;
  }
});
document.getElementById("toggleActivityPause").addEventListener("click", () => {
  if (!offlineActivity) return;
  if (offlineActivity.paused) {
    offlineActivity.paused = false;
    offlineActivity.startedAt = Date.now();
    offlineTick = setInterval(paintOfflineTimer, 1000);
  } else {
    offlineActivity.elapsedMs += Date.now() - offlineActivity.startedAt;
    offlineActivity.paused = true;
    clearInterval(offlineTick);
    offlineTick = null;
  }
  paintOfflineTimer();
});
document.getElementById("finishActivityButton").addEventListener("click", async () => {
  if (!offlineActivity) return;
  const elapsedMs = offlineActivity.elapsedMs + (offlineActivity.paused ? 0 : Date.now() - offlineActivity.startedAt);
  const seconds = Math.max(1, Math.floor(elapsedMs / 1000));
  const name = offlineActivity.name;
  const finishButton = document.getElementById("finishActivityButton");
  finishButton.disabled = true;
  finishButton.textContent = "Saving…";
  try {
    await api("/api/manual-sessions", { method: "POST", body: JSON.stringify({ name, seconds }) });
  } catch (error) {
    finishButton.disabled = false;
    finishButton.textContent = "Finish activity";
    activityReadout.textContent = "Couldn’t save. Your timer is still running.";
    return;
  }
  clearInterval(offlineTick);
  offlineTick = null;
  offlineActivity = null;
  document.getElementById("activityTimerCard").hidden = true;
  activityName.value = "";
  activityName.disabled = false;
  activityButton.hidden = false;
  finishButton.disabled = false;
  finishButton.textContent = "Finish activity";
  renderActivityHistory();
  activityReadout.textContent = `${name} logged`;
  await Promise.all([loadHeatmap(), loadBreakdownAndSessions()]);
});
function checkDayRollover() {
  const nowToday = localTodayStr();
  if (nowToday === state.lastKnownToday) return false;
  const oldToday = state.lastKnownToday;
  const oldYear = oldToday.slice(0, 4);
  const newYear = nowToday.slice(0, 4);
  if (state.selectedDay === oldToday) state.selectedDay = nowToday;
  if (newYear !== oldYear && state.heatmapYear === oldYear) state.heatmapYear = newYear;
  state.lastKnownToday = nowToday;
  refreshAll();
  return true;
}

window.addEventListener("focus", checkDayRollover);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) checkDayRollover();
});
setInterval(loadStatus, 1000);
setInterval(() => {
  if (state.stopped) return;
  if (!checkDayRollover()) {
    loadHeatmap();
    loadBreakdownAndSessions();
  }
}, 5000);

