const PALETTE = ["#488758", "#6da876", "#b8842d", "#4f7d78", "#2d6b36", "#8c9c56"];
const DARK_THEMES = new Set(["night", "espresso", "midnight"]);
const THEME_ACCENTS = {
  grove: "#365c48",
  paper: "#8a5a2b",
  dusk: "#6a568a",
  night: "#68a373",
  matcha: "#4a7852",
  terracotta: "#b8583c",
  ocean: "#2e7382",
  blossom: "#a64d6e",
  espresso: "#c98b55",
  midnight: "#7c8ee6",
};
const THEME_SURFACES = {
  grove: { surface: "#f7f3fa", ink: "#292536" },
  paper: { surface: "#fbf7ed", ink: "#352f26" },
  dusk: { surface: "#f6f3f8", ink: "#332f40" },
  night: { surface: "#2b342d", ink: "#edf0e8" },
  matcha: { surface: "#f8faf4", ink: "#1f2b21" },
  terracotta: { surface: "#fcf6f1", ink: "#382620" },
  ocean: { surface: "#f3f9fa", ink: "#1d2e33" },
  blossom: { surface: "#fdf7f9", ink: "#36242d" },
  espresso: { surface: "#302722", ink: "#f2e9e1" },
  midnight: { surface: "#242838", ink: "#e8eaf4" },
};
const HEATMAP_SCHEMES = {
  forest: ["#c2dec3", "#8bc28e", "#559c5b", "#2d6b36"],
  matcha: ["#d6e6c5", "#a8cc8c", "#6da352", "#38692c"],
  ocean: ["#bfe5ec", "#7bc6d4", "#3696a8", "#165c6b"],
  sunset: ["#f6dc9c", "#f0a763", "#dc6a48", "#a62b38"],
  berry: ["#f2c5d8", "#dc82ac", "#ad467b", "#6e1d4a"],
  lavender: ["#ded3f6", "#b49be8", "#845ec9", "#502f94"],
  citrus: ["#f5e99b", "#eec057", "#e0822d", "#b34712"],
  autumn: ["#ecd4a6", "#d9a15b", "#b86132", "#78331a"],
  blossom: ["#f9d5e2", "#ed9cb8", "#d65c8a", "#9c2a56"],
  aurora: ["#a8e6cf", "#58c7d4", "#4a7ae0", "#6b45b8"],
  monochrome: ["#d3d6dc", "#9ea5b0", "#646c78", "#282c34"],
  monochromeDark: ["#4a505e", "#767f92", "#adb6c7", "#eef1f7"],
};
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
  mapProjects: [],
  heatmapYear: String(new Date().getFullYear()),
  availableYears: [new Date().getFullYear()],
  noteDays: new Set(),
  selectedDayNote: { day: localTodayStr(), content: "", updated_at: "" },
  notebookOpen: false,
  notebookDay: localTodayStr(),
  notebookYear: String(new Date().getFullYear()),
  notebookQuarter: Math.floor(new Date().getMonth() / 3) + 1,
  notebookFilter: "all",
  notebookExpandedWeek: "",
  notebookNotesByDay: new Map(),
  notebookDirty: false,
  notebookTimer: null,
  sessionsScope: "all",
  sessionsQuery: "",
  sessionsItems: [],
  sessionsHasMore: false,
  sessionsNextBeforeDay: "",
  sessionsPaginated: false,
  sessionsSearchTimer: null,
  paused: false,
  stopped: false,
  liveExe: null,
  live: null,
  trackedApps: [],
  manualProjects: [],
  runningApps: [],
  todayByRule: {},
  searchQuery: "",
};

let displayedAppTimer = null;
let appAdjustPending = false;
let appActionPending = false;
let pinnedAppTimerKey = null;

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

function quarterForDay(dayStr) {
  const month = Number((dayStr || "").slice(5, 7)) || 1;
  return Math.floor((month - 1) / 3) + 1;
}

function mondayOfWeek(dayStr) {
  const [y, m, d] = dayStr.split("-").map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  const offset = (dt.getDay() + 6) % 7;
  dt.setDate(dt.getDate() - offset);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
}

function formatShortMonthDay(dayStr) {
  const [y, m, d] = dayStr.split("-").map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  return dt.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function formatWeekdayShortDate(dayStr) {
  const [y, m, d] = dayStr.split("-").map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  return dt.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}

function formatNotebookSheetDate(dayStr) {
  const [y, m, d] = dayStr.split("-").map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  return dt.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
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

function computeHeatmapScale(days) {
  const nonZero = days
    .map((d) => d.active_seconds)
    .filter((s) => s > 0)
    .sort((a, b) => a - b);
  if (nonZero.length === 0) {
    return {
      empty: true,
      max: 0,
      anchor: 0,
      t1: 0,
      t2: 0,
      t3: 0,
      levelFor: () => 0,
    };
  }
  const max = nonZero[nonZero.length - 1];
  let anchor = nonZero.length >= 12 ? nonZero[Math.floor((nonZero.length - 1) * 0.95)] : max;
  anchor = Math.max(anchor, 1);
  const t1 = anchor * 0.25;
  const t2 = anchor * 0.50;
  const t3 = anchor * 0.75;
  return {
    empty: false,
    max,
    anchor,
    t1,
    t2,
    t3,
    levelFor(sec) {
      if (!sec || sec <= 0) return 0;
      if (sec < t1) return 1;
      if (sec < t2) return 2;
      if (sec < t3) return 3;
      return 4;
    },
  };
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
  const apps = (state.trackedApps || []).filter((app) => !app.finished);
  card.hidden = apps.length === 0;
  if (!apps.length) { displayedAppTimer = null; return; }

  const foregroundApp = live?.foreground_exe
    ? apps.find((app) => app.enabled
      && app.exe_name.toLowerCase() === live.foreground_exe.toLowerCase()
      && (!live.foreground_display_name || app.display_name === live.foreground_display_name))
    : null;
  const enabledApps = apps.filter((app) => app.enabled);
  const choices = enabledApps.length ? enabledApps : apps;
  // Keep the displayed target steady while its controls are being used.
  const interacting = card.matches(":hover, :focus-within")
    ? apps.find((app) => app.rule_key === displayedAppTimer?.key) : null;
  const pinned = apps.find((app) => app.rule_key === pinnedAppTimerKey && !app.enabled);
  const selected = interacting || foregroundApp || pinned || choices[Math.floor(Date.now() / 8000) % choices.length];
  const isFocused = Boolean(live?.is_active && foregroundApp?.rule_key === selected.rule_key);
  const key = selected.rule_key || selected.exe_name;
  const todaySeconds = Number(state.todayByRule?.[key] || 0);
  const seconds = isFocused ? Number(live.session_active_seconds || 0) : todaySeconds;
  displayedAppTimer = { key, sessionId: isFocused ? live.session_id : null, seconds, enabled: selected.enabled };
  document.querySelectorAll("[data-app-adjust]").forEach((button) => {
    button.disabled = appAdjustPending || appActionPending || (Number(button.dataset.appAdjust) < 0 && seconds <= 0);
  });

  let kicker = "NOT IN FOCUS";
  if (!selected.enabled) {
    kicker = "PAUSED";
  } else if (live?.paused) {
    kicker = "TRACKING PAUSED";
  } else if (live?.status === "idle_focused" && foregroundApp?.rule_key === selected.rule_key) {
    kicker = "IDLE IN APP";
  } else if (isFocused) {
    kicker = "APP IN FOCUS";
  }

  card.classList.toggle("is-inactive", !isFocused);
  document.getElementById("appTimerKicker").textContent = kicker;
  document.getElementById("appTimerLarge").textContent = fmtClock(seconds);
  document.getElementById("appTimerName").textContent = selected.display_name;
  const pause = document.getElementById("toggleAppPause");
  pause.textContent = selected.enabled ? "Pause" : "Resume";
  pause.setAttribute("aria-pressed", String(!selected.enabled));
  pause.classList.toggle("is-paused", !selected.enabled);
  pause.disabled = appActionPending || appAdjustPending;
  document.getElementById("finishAppButton").disabled = appActionPending || appAdjustPending;
}

async function updateDisplayedAppTimer(change) {
  if (!displayedAppTimer || appActionPending || appAdjustPending) return;
  const timer = { ...displayedAppTimer };
  const feedback = document.getElementById("appAdjustFeedback");
  const finish = document.getElementById("finishAppButton");
  appActionPending = true;
  feedback.textContent = "";
  if (change.finished) finish.textContent = "Finishing…";
  paintAppSessionTimer(state.live);
  try {
    const result = await api("/api/tracked-apps", {
      method: "PATCH",
      body: JSON.stringify({ rule_key: timer.key, ...change }),
    });
    if (!result.ok) throw new Error("Could not update app");
    pinnedAppTimerKey = change.enabled === false ? timer.key : null;
    const app = state.trackedApps.find((item) => item.rule_key === timer.key);
    if (app && change.finished) { app.finished = true; app.enabled = false; }
    if (app && typeof change.enabled === "boolean") { app.enabled = change.enabled; if (change.enabled) app.finished = false; }
    paintAppSessionTimer(state.live);
    await Promise.allSettled([refreshAll()]);
  } catch {
    feedback.textContent = "Couldn’t update this app. Try again.";
  } finally {
    appActionPending = false;
    finish.textContent = "Finish activity";
    paintAppSessionTimer(state.live);
  }
}

document.getElementById("toggleAppPause").addEventListener("click", () => {
  if (displayedAppTimer) updateDisplayedAppTimer({ enabled: !displayedAppTimer.enabled });
});
document.getElementById("finishAppButton").addEventListener("click", () => {
  updateDisplayedAppTimer({ finished: true });
});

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

document.querySelectorAll("[data-app-adjust]").forEach((button) => {
  button.addEventListener("click", async () => {
    if (!displayedAppTimer || appAdjustPending || appActionPending) return;
    const timer = { ...displayedAppTimer };
    const feedback = document.getElementById("appAdjustFeedback");
    appAdjustPending = true;
    feedback.textContent = "";
    paintAppSessionTimer(state.live);
    try {
      const result = await api("/api/adjust-app-time", {
        method: "POST",
        body: JSON.stringify({ rule_key: timer.key, session_id: timer.sessionId ?? null, delta: Number(button.dataset.appAdjust) }),
      });
      if (!result.ok) throw new Error("Could not adjust time");
      state.todayByRule[timer.key] = result.day_seconds;
      if (timer.sessionId != null && state.live?.session_id === timer.sessionId) {
        state.live.session_active_seconds = result.session_seconds;
      }
      await Promise.all([loadHeatmap(), loadBreakdown()]);
    } catch {
      feedback.textContent = "Couldn’t adjust time. Try again.";
    } finally {
      appAdjustPending = false;
      paintAppSessionTimer(state.live);
    }
  });
});

async function loadTrackedApps(force = false) {
  const todayStr = localTodayStr();
  const [data, todayB, projectData] = await Promise.all([
    api("/api/tracked-apps"),
    api(`/api/breakdown?day=${encodeURIComponent(todayStr)}`),
    api("/api/manual-projects"),
  ]);
  state.trackedApps = data.apps || [];
  state.manualProjects = projectData.projects || [];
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
      const project = findMapProject(app.exe_name, app.display_name);
      item.className = `sidebar-tracker${project?.key === state.heatmapApp ? " active" : ""}`;
      item.dataset.exe = app.exe_name;
      item.dataset.name = app.display_name;
      item.innerHTML = `<span class="color-dot" style="background:${app.color}"></span><span>${escapeHtml(app.display_name)}</span>`;
      item.title = `Show ${app.display_name} on the map`;
      item.addEventListener("click", async () => {
        const logged = findMapProject(app.exe_name, app.display_name);
        state.heatmapApp = logged?.key || "all";
        switchTab("overview");
        await Promise.all([loadTrackedApps(), loadHeatmap()]);
      });
      sidebarTrackers.appendChild(item);
    }
  }
  state.todayByRule = todayB.tracked_totals || {};
  renderSidebarProjects();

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
        <span class="row-time">${app.finished ? "Finished" : (todaySec > 0 ? fmtShortDuration(todaySec) : (app.enabled ? "—" : "Paused"))}</span>
        <button class="row-action rename-btn" type="button">Rename</button>
        <button class="row-action toggle-btn">${app.finished ? "Start" : (app.enabled ? "Pause" : "Resume")}</button>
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
      await refreshAll();
    });
    container.appendChild(row);
  });
  paintAppSessionTimer(state.live);
}

function renderSidebarProjects() {
  const shelf = document.getElementById("sidebarProjectShelf");
  const list = document.getElementById("sidebarProjects");
  if (!shelf || !list) return;
  const projects = state.manualProjects || [];
  const choices = document.getElementById("manualProjectChoices");
  if (choices) {
    choices.replaceChildren(...projects.map((project) => {
      const option = document.createElement("option");
      option.value = project.name;
      return option;
    }));
  }
  shelf.hidden = false;
  list.replaceChildren();
  if (projects.length === 0) {
    const empty = document.createElement("div");
    empty.className = "sidebar-empty";
    empty.textContent = "Log time to start a project.";
    list.appendChild(empty);
    return;
  }
  for (const project of projects) {
    const item = document.createElement("div");
    item.className = "sidebar-project-item";
    item.title = `${project.name} · ${fmtShortDuration(project.seconds)} total`;
    item.innerHTML = `<span class="color-dot" style="background:var(--accent)"></span><span class="sidebar-project-name">${escapeHtml(project.name)}</span><span class="sidebar-project-time">${fmtShortDuration(project.seconds)}</span>`;
    list.appendChild(item);
  }
}

document.getElementById("addSidebarProject")?.addEventListener("click", () => {
  switchTab("overview");
  const details = document.getElementById("manualLogDetails");
  const name = document.getElementById("manualLogProject");
  details.open = true;
  details.scrollIntoView({ behavior: "smooth", block: "center" });
  window.setTimeout(() => name.focus(), 180);
});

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

function findMapProject(exe, name) {
  return state.mapProjects.find((project) =>
    project.exe_name.toLowerCase() === String(exe).toLowerCase() &&
    project.name.toLowerCase() === String(name).toLowerCase());
}

let projectMenuSignature = "";
let heatmapRequest = 0;
function renderMapProjects(data) {
  state.mapProjects = data.projects || [];
  state.heatmapApp = data.selected_project || "all";
  const project = state.mapProjects.find((item) => item.key === state.heatmapApp);
  const select = document.getElementById("heatmapProjectSelect");
  const colorSelect = document.getElementById("projectColorSelect");
  const signature = JSON.stringify(state.mapProjects);
  if (signature !== projectMenuSignature) {
    projectMenuSignature = signature;
    const previousColor = colorSelect.value;
    select.replaceChildren(...state.mapProjects.map((item) => new Option(item.name, item.key)), new Option("All activity", "all"));
    colorSelect.replaceChildren(new Option(state.mapProjects.length ? "Choose a project" : "No logged projects", ""),
      ...state.mapProjects.map((item) => new Option(item.name, item.key)));
    colorSelect.disabled = state.mapProjects.length === 0;
    if (state.mapProjects.some((item) => item.key === previousColor)) colorSelect.value = previousColor;
    updateProjectColorInput();
  }
  select.value = state.heatmapApp;
  const section = document.getElementById("mapSection");
  section.classList.toggle("project-colored", Boolean(project));
  if (project) section.style.setProperty("--map-color", project.color);
  else section.style.removeProperty("--map-color");
  document.querySelectorAll(".sidebar-tracker").forEach((item) => {
    item.classList.toggle("active", findMapProject(item.dataset.exe, item.dataset.name)?.key === state.heatmapApp);
  });
}

function updateProjectColorInput() {
  const selected = document.getElementById("projectColorSelect").value;
  const project = state.mapProjects.find((item) => item.key === selected);
  const input = document.getElementById("projectColorInput");
  input.disabled = !project;
  if (project) input.value = project.color;
}

document.getElementById("heatmapProjectSelect").addEventListener("change", (event) => {
  state.heatmapApp = event.target.value;
  loadHeatmap();
});
document.getElementById("projectColorSelect").addEventListener("change", () => {
  document.getElementById("projectColorStatus").textContent = "";
  updateProjectColorInput();
});
document.getElementById("projectColorInput").addEventListener("change", async (event) => {
  const key = document.getElementById("projectColorSelect").value;
  const status = document.getElementById("projectColorStatus");
  if (!key) return;
  try {
    const result = await api("/api/project-color", { method: "POST", body: JSON.stringify({ key, color: event.target.value }) });
    if (!result.ok) throw new Error("Color was not saved");
    status.textContent = "Color saved";
    await loadHeatmap();
  } catch {
    status.textContent = "Couldn’t save this color.";
  }
});

function syncYearSelectors(years) {
  state.availableYears = years && years.length ? years : [new Date().getFullYear()];
  const mapSelect = document.getElementById("heatmapYearSelect");
  if (mapSelect) {
    const currentVal = state.heatmapYear;
    const values = [...state.availableYears.map(String), "rolling"];
    if ([...mapSelect.options].map((option) => option.value).join(",") !== values.join(",")) {
      mapSelect.replaceChildren(...state.availableYears.map((yr) => new Option(String(yr), String(yr))), new Option("Last 365 days", "rolling"));
    }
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
  syncNotebookYearSelect();
}

function syncNotebookYearSelect() {
  const nbSelect = document.getElementById("notebookYearSelect");
  if (!nbSelect) return;
  const yearSet = new Set(state.availableYears.map(String));
  if (state.notebookYear) yearSet.add(state.notebookYear);
  const sortedYears = [...yearSet].sort((a, b) => Number(b) - Number(a));
  nbSelect.innerHTML = "";
  for (const yr of sortedYears) {
    const opt = document.createElement("option");
    opt.value = yr;
    opt.textContent = yr;
    nbSelect.appendChild(opt);
  }
  if (!yearSet.has(state.notebookYear)) {
    state.notebookYear = sortedYears[0] || String(new Date().getFullYear());
  }
  nbSelect.value = state.notebookYear;
}

async function loadHeatmap() {
  const request = ++heatmapRequest;
  const yearQuery = state.heatmapYear === "rolling"
    ? "days=365"
    : `year=${encodeURIComponent(state.heatmapYear)}`;
  const data = await api(`/api/heatmap?${yearQuery}&project=${encodeURIComponent(state.heatmapApp)}`);
  if (request !== heatmapRequest) return;
  renderMapProjects(data);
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

  const scale = computeHeatmapScale(days);
  const minLabel = document.getElementById("legendMinLabel");
  const maxLabel = document.getElementById("legendMaxLabel");
  if (minLabel) minLabel.textContent = "0m";
  if (maxLabel) {
    maxLabel.textContent = scale.empty
      ? "0m"
      : (scale.max > scale.anchor ? `${fmtShortDuration(scale.anchor)}+` : fmtShortDuration(scale.max));
  }
  const legendCells = document.querySelectorAll(".legend .cell");
  if (legendCells.length >= 5) {
    legendCells[0].title = "No activity (0m)";
    if (scale.empty) {
      for (let i = 1; i <= 4; i++) legendCells[i].title = "No activity yet";
    } else {
      legendCells[1].title = `> 0m – ${fmtShortDuration(scale.t1)}`;
      legendCells[2].title = `${fmtShortDuration(scale.t1)} – ${fmtShortDuration(scale.t2)}`;
      legendCells[3].title = `${fmtShortDuration(scale.t2)} – ${fmtShortDuration(scale.t3)}`;
      legendCells[4].title = scale.max > scale.anchor
        ? `${fmtShortDuration(scale.t3)}+ (peak: ${fmtShortDuration(scale.max)})`
        : `${fmtShortDuration(scale.t3)} – ${fmtShortDuration(scale.max)}`;
    }
  }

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
    const lvl = scale.levelFor(item.active_seconds);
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
      await Promise.all([loadHeatmap(), loadBreakdown(), loadSelectedDayNote(item.day)]);
      if (state.activeTab === "insights" && state.sessionsScope === "day") {
        await loadSessionsLog({ force: true });
      }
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
}

function updateScopeButtons() {
  document.getElementById("scopeDayBtn").classList.toggle("active", state.breakdownScope === "day");
  document.getElementById("scope30dBtn").classList.toggle("active", state.breakdownScope === "30d");
}

function updateLogScopeButtons() {
  document.getElementById("logScopeAllBtn")?.classList.toggle("active", state.sessionsScope === "all");
  document.getElementById("logScopeDayBtn")?.classList.toggle("active", state.sessionsScope === "day");
}

function resolveEntryColor(exeName, color) {
  if (!color || color === "#3d7a52" || String(exeName || "").startsWith("manual:")) {
    return "var(--accent)";
  }
  return color;
}

async function loadBreakdown() {
  const isDay = state.breakdownScope === "day";
  const breakdownUrl = isDay
    ? `/api/breakdown?day=${encodeURIComponent(state.selectedDay)}`
    : `/api/breakdown?days=30`;
  document.getElementById("breakdownTitle").textContent = isDay
    ? `Time by App (${state.selectedDay})`
    : "Time by App (30 Days)";

  const todayStr = localTodayStr();
  const [bData, todayB] = await Promise.all([
    api(breakdownUrl),
    api(`/api/breakdown?day=${encodeURIComponent(todayStr)}`),
  ]);

  const topToday = (todayB.items || [])[0];
  document.getElementById("statTopApp").textContent = topToday ? topToday.display_name : "—";
  state.todayByRule = todayB.tracked_totals || {};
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
      const swatch = resolveEntryColor(item.exe_name, item.color);
      const el = document.createElement("div");
      el.className = "breakdown-row";
      el.innerHTML = `
        <div class="breakdown-name">
          <span class="color-dot" style="background:${swatch}"></span>
          <span>${escapeHtml(item.display_name)}</span>
        </div>
        <div class="bar-track">
          <div class="bar-fill" style="width:${pct}%;background:${swatch}"></div>
        </div>
        <div class="breakdown-time">${fmtDuration(item.active_seconds)}</div>
      `;
      bList.appendChild(el);
    }
  }
}

async function loadSessionsLog({ force = false, append = false } = {}) {
  const sList = document.getElementById("sessionsList");
  const loadMoreWrap = document.getElementById("sessionsLoadMoreWrap");
  const loadMoreBtn = document.getElementById("loadEarlierDaysBtn");
  const badge = document.getElementById("sessionsDayBadge");
  if (!sList) return;
  if (!force && !append && sList.querySelector(".rename-app-form")) return;

  updateLogScopeButtons();

  const params = new URLSearchParams();
  if (state.sessionsScope === "day") {
    params.set("day", state.selectedDay);
  } else {
    if (state.insightsYear) params.set("year", state.insightsYear);
    else params.set("days", String(state.insightsDays));
    params.set("day_limit", "14");
    if (append && state.sessionsNextBeforeDay) {
      params.set("before_day", state.sessionsNextBeforeDay);
    }
  }
  const q = state.sessionsQuery.trim();
  if (q) params.set("q", q);

  if (append && loadMoreBtn) {
    loadMoreBtn.disabled = true;
    loadMoreBtn.textContent = "Loading…";
  }

  let sData;
  try {
    sData = await api(`/api/sessions?${params.toString()}`);
  } finally {
    if (loadMoreBtn) {
      loadMoreBtn.disabled = false;
      loadMoreBtn.textContent = "Load earlier days";
    }
  }

  const incoming = sData.sessions || [];
  if (append) {
    state.sessionsPaginated = true;
    const seenIds = new Set(state.sessionsItems.map((item) => item.id));
    for (const item of incoming) {
      if (!seenIds.has(item.id)) {
        state.sessionsItems.push(item);
        seenIds.add(item.id);
      }
    }
  } else {
    state.sessionsPaginated = false;
    state.sessionsItems = incoming;
  }

  state.sessionsHasMore = Boolean(sData.has_more);
  state.sessionsNextBeforeDay = sData.next_before_day
    || (state.sessionsItems.length ? state.sessionsItems[state.sessionsItems.length - 1].day : "");

  const sessions = state.sessionsItems;
  const byDay = new Map();
  for (const s of sessions) {
    const day = s.day || (s.started_at || "").slice(0, 10);
    if (!day) continue;
    if (!byDay.has(day)) byDay.set(day, []);
    byDay.get(day).push(s);
  }
  const orderedDays = [...byDay.keys()].sort((a, b) => b.localeCompare(a));

  const todayStr = localTodayStr();
  if (badge) {
    const scopeLabel = state.sessionsScope === "day"
      ? (state.selectedDay === todayStr ? `Today (${state.selectedDay})` : formatNotebookSheetDate(state.selectedDay))
      : (state.insightsYear ? `${state.insightsYear}` : `Last ${state.insightsDays} days`);
    const dayWord = orderedDays.length === 1 ? "day" : "days";
    const sessWord = sessions.length === 1 ? "session" : "sessions";
    const qNote = q ? ` · matching "${q}"` : "";
    badge.textContent = sessions.length > 0
      ? `${scopeLabel} · ${orderedDays.length} ${dayWord}, ${sessions.length} ${sessWord}${qNote}`
      : `${scopeLabel}${qNote}`;
  }

  if (loadMoreWrap) {
    loadMoreWrap.hidden = !(state.sessionsScope === "all" && state.sessionsHasMore);
  }

  if (orderedDays.length === 0) {
    sList.innerHTML = `<div class="empty-state">${q ? "No sessions match your search." : "No logged sessions in this range yet."}</div>`;
    return;
  }

  sList.innerHTML = "";
  for (const day of orderedDays) {
    const daySessions = byDay.get(day) || [];
    const dayTotalSec = daySessions.reduce((acc, item) => acc + (item.active_seconds || 0), 0);

    const group = document.createElement("div");
    group.className = "session-day-group";

    const header = document.createElement("div");
    header.className = "session-day-header";
    const dayTitle = day === todayStr ? `Today · ${formatLongDay(day)}` : formatLongDay(day);
    header.innerHTML = `
      <div class="session-day-header-left">
        <span class="session-day-title">${escapeHtml(dayTitle)}</span>
        <span class="session-day-total">${fmtShortDuration(dayTotalSec)}</span>
      </div>
      <button class="quiet-danger-btn day-clear-btn" type="button" title="Remove all logged time for ${escapeHtml(day)}">Clear day</button>
    `;
    header.querySelector(".day-clear-btn").addEventListener("click", async () => {
      await api(`/api/stats?day=${encodeURIComponent(day)}`, { method: "DELETE" });
      await Promise.all([loadHeatmap(), loadBreakdown(), loadInsights()]);
    });
    group.appendChild(header);

    const rowsWrap = document.createElement("div");
    rowsWrap.className = "session-day-rows";
    for (const s of daySessions) {
      const startTime = (s.started_at || "").slice(11, 16);
      const endTime = (s.ended_at || "").slice(11, 16);
      const rate = s.focused_seconds > 0 ? Math.round((s.active_seconds / s.focused_seconds) * 100) : 0;
      const swatch = resolveEntryColor(s.exe_name, s.color);
      const projectLabel = s.project_name && s.project_name.toLocaleLowerCase() !== s.display_name.toLocaleLowerCase()
        ? `Project · ${s.project_name}` : (s.window_title || "");
      const el = document.createElement("div");
      el.className = "session-row";
      el.innerHTML = `
        <div class="session-left">
          <span class="color-dot" style="background:${swatch}"></span>
          <span class="session-clock">${startTime}–${endTime}</span>
          <strong class="session-name">${escapeHtml(s.display_name)}</strong>
          <span class="session-title">${escapeHtml(projectLabel)}</span>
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
            loadSessionsLog({ force: true });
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
            await Promise.all([loadHeatmap(), loadBreakdown(), loadInsights()]);
          }
        });
        form.querySelector(".rename-cancel").addEventListener("click", () => loadSessionsLog({ force: true }));
      });
      el.querySelector(".del-session-btn").addEventListener("click", async () => {
        await api(`/api/sessions?id=${encodeURIComponent(s.id)}`, { method: "DELETE" });
        await Promise.all([loadHeatmap(), loadBreakdown(), loadInsights()]);
      });
      rowsWrap.appendChild(el);
    }
    group.appendChild(rowsWrap);
    sList.appendChild(group);
  }
}

async function loadInsights() {
  const query = state.insightsYear
    ? `year=${encodeURIComponent(state.insightsYear)}`
    : `days=${state.insightsDays}`;
  const [data] = await Promise.all([
    api(`/api/insights?${query}`),
    loadSessionsLog({ force: true }),
  ]);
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

  // App Share Mosaic Graph
  const mosaic = document.getElementById("appMosaic");
  const legend = document.getElementById("donutLegend");
  const activeApps = apps
    .filter((a) => a.active_seconds > 0)
    .sort((a, b) => b.active_seconds - a.active_seconds);
  const totalAct = activeApps.reduce((acc, a) => acc + a.active_seconds, 0);

  if (totalAct <= 0) {
    if (mosaic) mosaic.innerHTML = "";
    if (legend) legend.innerHTML = "";
    return;
  }

  const accentHex = readAppearance().accent || "#365c48";
  const accentRgb = parseHexRgb(accentHex);
  const fallbackSwatches = [
    accentHex,
    rgbToHex(mixRgb(accentRgb, [215, 165, 78], 0.45)),
    rgbToHex(mixRgb(accentRgb, [84, 154, 168], 0.48)),
    rgbToHex(mixRgb(accentRgb, [176, 108, 146], 0.45)),
    rgbToHex(mixRgb(accentRgb, [126, 168, 108], 0.48)),
    rgbToHex(mixRgb(accentRgb, [210, 118, 92], 0.48)),
  ];
  let fallbackIdx = 0;
  const coloredApps = activeApps.map((app) => {
    const isDefault = !app.color || app.color === "#3d7a52" || String(app.exe_name || "").startsWith("manual:");
    const hex = isDefault
      ? fallbackSwatches[fallbackIdx++ % fallbackSwatches.length]
      : app.color;
    return { ...app, mosaicColor: hex };
  });

  // Group tiny trailing slices (< 2% past top 7) into "Other" so mosaic tiles stay clean
  let mosaicEntries = coloredApps;
  if (coloredApps.length > 7) {
    const head = coloredApps.slice(0, 6);
    const tail = coloredApps.slice(6);
    const tailSec = tail.reduce((acc, a) => acc + a.active_seconds, 0);
    mosaicEntries = [
      ...head,
      {
        display_name: `Other (${tail.length})`,
        exe_name: "other",
        active_seconds: tailSec,
        mosaicColor: rgbToHex(mixRgb(accentRgb, [130, 136, 145], 0.6)),
      },
    ];
  }

  // Squarified treemap layout over 100 x 100 percentage box (aspect ~ 2.8:1 -> virtual 280 x 100)
  function squarifyMosaic(items, w, h) {
    const total = items.reduce((s, x) => s + x.active_seconds, 0);
    if (!total) return [];
    const areaTotal = w * h;
    const nodes = items.map((item) => ({
      item,
      area: (item.active_seconds / total) * areaTotal,
    }));
    const rects = [];
    function worstRatio(row, shortSide) {
      if (!row.length || shortSide <= 0) return Infinity;
      const sum = row.reduce((s, n) => s + n.area, 0);
      let maxA = 0;
      let minA = Infinity;
      for (const n of row) {
        if (n.area > maxA) maxA = n.area;
        if (n.area < minA) minA = n.area;
      }
      const s2 = shortSide * shortSide;
      return Math.max((s2 * maxA) / (sum * sum), (sum * sum) / (s2 * minA));
    }
    function layoutRow(row, box) {
      const sum = row.reduce((s, n) => s + n.area, 0);
      if (box.w >= box.h) {
        const colW = sum / box.h;
        let cy = box.y;
        for (const n of row) {
          const rh = n.area / colW;
          rects.push({ item: n.item, x: box.x, y: cy, w: colW, h: rh });
          cy += rh;
        }
        return { x: box.x + colW, y: box.y, w: Math.max(0, box.w - colW), h: box.h };
      }
      const rowH = sum / box.w;
      let cx = box.x;
      for (const n of row) {
        const rw = n.area / rowH;
        rects.push({ item: n.item, x: cx, y: box.y, w: rw, h: rowH });
        cx += rw;
      }
      return { x: box.x, y: box.y + rowH, w: box.w, h: Math.max(0, box.h - rowH) };
    }
    let remaining = [...nodes];
    let box = { x: 0, y: 0, w, h };
    let row = [];
    while (remaining.length) {
      const shortSide = Math.min(box.w, box.h);
      const next = remaining[0];
      const withNext = [...row, next];
      if (!row.length || worstRatio(withNext, shortSide) <= worstRatio(row, shortSide)) {
        row.push(remaining.shift());
      } else {
        box = layoutRow(row, box);
        row = [];
      }
    }
    if (row.length) layoutRow(row, box);
    return rects.map((r) => ({
      item: r.item,
      xPct: (r.x / w) * 100,
      yPct: (r.y / h) * 100,
      wPct: (r.w / w) * 100,
      hPct: (r.h / h) * 100,
    }));
  }

  if (mosaic) {
    const rects = squarifyMosaic(mosaicEntries, 280, 100);
    mosaic.innerHTML = "";
    for (const tile of rects) {
      const app = tile.item;
      const pct = Math.max(1, Math.round((app.active_seconds / totalAct) * 100));
      const tileRgb = parseHexRgb(app.mosaicColor);
      const tileInk = relLuminance(tileRgb) > 0.42 ? "#171a18" : "#ffffff";
      const el = document.createElement("div");
      el.className = "mosaic-tile";
      el.style.left = `${tile.xPct.toFixed(2)}%`;
      el.style.top = `${tile.yPct.toFixed(2)}%`;
      el.style.width = `${tile.wPct.toFixed(2)}%`;
      el.style.height = `${tile.hPct.toFixed(2)}%`;
      el.style.background = app.mosaicColor;
      el.style.color = tileInk;
      el.title = `${app.display_name}: ${pct}% · ${fmtDuration(app.active_seconds)}`;
      if (tile.wPct >= 18 && tile.hPct >= 34) {
        el.innerHTML = `<span class="mosaic-tile-name">${escapeHtml(app.display_name)}</span><span class="mosaic-tile-pct">${pct}%</span>`;
      } else if (tile.wPct >= 11 && tile.hPct >= 22) {
        el.innerHTML = `<span class="mosaic-tile-pct">${pct}%</span>`;
      }
      mosaic.appendChild(el);
    }
  }

  legend.innerHTML = coloredApps
    .slice(0, 6)
    .map((app) => {
      const pct = Math.round((app.active_seconds / totalAct) * 100);
      return `
        <div class="donut-item">
          <div class="donut-item-left">
            <span class="color-dot" style="background:${app.mosaicColor}"></span>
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
  if (content.trim()) {
    state.noteDays.add(day);
    state.notebookNotesByDay.set(day, result.content ?? content);
  } else {
    state.noteDays.delete(day);
    state.notebookNotesByDay.delete(day);
  }
  if (day === state.selectedDay) {
    state.selectedDayNote = {
      day,
      content: result.content || "",
      updated_at: result.updated_at || "",
    };
    paintSelectedDayNoteCard();
  }
  if (saveStatus) saveStatus.textContent = content.trim() ? "Saved" : "Cleared";
  await Promise.all([loadHeatmap(), loadNotebookIndex(state.notebookYear)]);
}

function getQuarterWeeks(yearNum, quarterNum) {
  const startMonth = (quarterNum - 1) * 3;
  const qStart = new Date(yearNum, startMonth, 1);
  const qEnd = new Date(yearNum, startMonth + 3, 0);
  const offset = (qStart.getDay() + 6) % 7;
  const cur = new Date(yearNum, startMonth, 1 - offset);
  const weeks = [];
  while (cur <= qEnd) {
    const days = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(cur.getFullYear(), cur.getMonth(), cur.getDate() + i);
      days.push(
        `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
      );
    }
    const weekStartStr = days[0];
    const weekEndStr = days[6];
    weeks.push({
      weekStartStr,
      weekEndStr,
      label: `${formatShortMonthDay(weekStartStr)} – ${formatShortMonthDay(weekEndStr)}`,
      days,
    });
    cur.setDate(cur.getDate() + 7);
  }
  return weeks.reverse();
}

function renderNotebookBook() {
  const list = document.getElementById("notebookWeeksList");
  if (!list) return;

  const yearStr = state.notebookYear;
  const quarterCounts = [0, 0, 0, 0];
  for (const [day, content] of state.notebookNotesByDay.entries()) {
    if (day.startsWith(`${yearStr}-`) && (content || "").trim()) {
      const q = quarterForDay(day);
      quarterCounts[q - 1] += 1;
    }
  }

  document.querySelectorAll(".notebook-quarter-tab").forEach((tab) => {
    const q = Number(tab.dataset.quarter);
    tab.classList.toggle("active", q === state.notebookQuarter);
    const pill = tab.querySelector(".notebook-quarter-count");
    if (pill) {
      const count = quarterCounts[q - 1] || 0;
      pill.textContent = String(count);
      pill.hidden = count === 0;
    }
  });

  document.getElementById("notebookAllWeeksBtn")?.classList.toggle("active", state.notebookFilter === "all");
  document.getElementById("notebookWithNotesBtn")?.classList.toggle("active", state.notebookFilter === "notes");

  const weeks = getQuarterWeeks(Number(yearStr), state.notebookQuarter);
  const visibleWeeks = weeks.filter((week) => {
    if (state.notebookFilter !== "notes") return true;
    return week.days.some((d) => (state.notebookNotesByDay.get(d) || "").trim() !== "");
  });

  list.innerHTML = "";
  if (visibleWeeks.length === 0) {
    const empty = document.createElement("div");
    empty.className = "sidebar-empty";
    empty.textContent = `No saved notes in Q${state.notebookQuarter} ${yearStr} yet.`;
    list.appendChild(empty);
    return;
  }

  for (const week of visibleWeeks) {
    const noteCount = week.days.reduce(
      (acc, d) => acc + ((state.notebookNotesByDay.get(d) || "").trim() ? 1 : 0),
      0
    );
    const isExpanded = week.weekStartStr === state.notebookExpandedWeek;
    const card = document.createElement("div");
    card.className = `notebook-week-card${noteCount > 0 ? " has-notes" : " is-empty"}${isExpanded ? " is-expanded" : ""}`;

    const headBtn = document.createElement("button");
    headBtn.type = "button";
    headBtn.className = "notebook-week-head";
    headBtn.setAttribute("aria-expanded", String(isExpanded));
    headBtn.innerHTML = `
      <span class="notebook-week-range">${escapeHtml(week.label)}</span>
      <span class="notebook-week-pill">${noteCount} ${noteCount === 1 ? "note" : "notes"}</span>
    `;
    headBtn.addEventListener("click", () => {
      state.notebookExpandedWeek = isExpanded ? "" : week.weekStartStr;
      renderNotebookBook();
    });
    card.appendChild(headBtn);

    if (isExpanded) {
      const daysWrap = document.createElement("div");
      daysWrap.className = "notebook-week-days";
      for (const day of week.days) {
        const noteText = (state.notebookNotesByDay.get(day) || "").trim();
        const hasNote = noteText.length > 0;
        const snippet = hasNote ? noteText.replace(/\s+/g, " ") : "";
        const dayBtn = document.createElement("button");
        dayBtn.type = "button";
        dayBtn.className = `notebook-day-row${hasNote ? " has-note" : ""}${day === state.notebookDay ? " active" : ""}`;
        dayBtn.innerHTML = `
          <div class="notebook-day-row-top">
            <span class="notebook-day-label">${escapeHtml(formatWeekdayShortDate(day))}</span>
            ${hasNote ? '<span class="notebook-day-bookmark" aria-hidden="true"></span>' : ""}
          </div>
          ${hasNote ? `<span class="notebook-day-preview">${escapeHtml(snippet)}</span>` : ""}
        `;
        dayBtn.addEventListener("click", async () => {
          state.selectedDay = day;
          state.breakdownScope = "day";
          updateScopeButtons();
          await switchNotebookDay(day);
          await Promise.all([loadHeatmap(), loadBreakdown(), loadSelectedDayNote(day)]);
          if (state.activeTab === "insights" && state.sessionsScope === "day") {
            await loadSessionsLog({ force: true });
          }
        });
        daysWrap.appendChild(dayBtn);
      }
      card.appendChild(daysWrap);
    }

    list.appendChild(card);
  }
}

async function loadNotebookIndex(yearStr) {
  state.notebookYear = String(yearStr);
  syncNotebookYearSelect();
  const data = await api(`/api/notes?year=${encodeURIComponent(yearStr)}`);
  const notes = data.notes || [];
  const notesMap = new Map();
  for (const item of notes) {
    if ((item.content || "").trim()) {
      notesMap.set(item.day, item.content);
    }
  }
  state.notebookNotesByDay = notesMap;
  renderNotebookBook();
}

async function switchNotebookDay(day) {
  if (state.notebookDirty && state.notebookDay !== day) {
    await flushNotebookSave();
  }
  state.notebookDay = day;
  state.notebookYear = day.slice(0, 4);
  state.notebookQuarter = quarterForDay(day);
  state.notebookExpandedWeek = mondayOfWeek(day);
  state.notebookDirty = false;
  syncNotebookYearSelect();

  const editor = document.getElementById("notebookEditor");
  const titleEl = document.getElementById("notebookSheetTitle");
  const saveStatus = document.getElementById("notebookSaveStatus");
  const exportStatus = document.getElementById("notebookExportStatus");
  if (exportStatus) exportStatus.textContent = "";

  if (titleEl) {
    titleEl.textContent = `Q${state.notebookQuarter} · ${formatNotebookSheetDate(day)}`;
  }
  if (saveStatus) saveStatus.textContent = "Loading…";

  const noteData = await api(`/api/notes?day=${encodeURIComponent(day)}`);
  if (editor) editor.value = noteData.content || "";
  if (saveStatus) saveStatus.textContent = (noteData.content || "").trim() ? "Saved" : "Blank page";

  await loadNotebookIndex(state.notebookYear);
  const activeDayEl = document.querySelector("#notebookWeeksList .notebook-day-row.active");
  activeDayEl?.scrollIntoView({ block: "nearest" });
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

async function exportWeekNotes(statusEl = null) {
  const weekMonday = state.notebookExpandedWeek || mondayOfWeek(state.notebookDay);
  const weekDays = Array.from({ length: 7 }, (_, i) => shiftDay(weekMonday, i));
  const years = [...new Set(weekDays.map((d) => d.slice(0, 4)))];
  const notesByDay = new Map(state.notebookNotesByDay);
  const extraYears = years.filter((yr) => yr !== state.notebookYear);
  if (extraYears.length > 0) {
    const responses = await Promise.all(extraYears.map((yr) => api(`/api/notes?year=${encodeURIComponent(yr)}`)));
    for (const res of responses) {
      for (const n of res.notes || []) {
        if ((n.content || "").trim()) notesByDay.set(n.day, n.content);
      }
    }
  }
  const entries = weekDays
    .map((day) => ({ day, content: (notesByDay.get(day) || "").trimEnd() }))
    .filter((item) => item.content.trim().length > 0);
  if (entries.length === 0) {
    if (statusEl) statusEl.textContent = "No notes in this week.";
    return;
  }
  const weekRangeLabel = `${formatShortMonthDay(weekDays[0])} – ${formatShortMonthDay(weekDays[6])}, ${weekDays[6].slice(0, 4)}`;
  const md = [
    `# HabitMap Weekly Notes — ${weekRangeLabel}`,
    "",
    ...entries.flatMap((entry) => [`## ${formatLongDay(entry.day)} (${entry.day})`, "", entry.content, ""]),
  ].join("\n");
  try {
    await saveTextFile(`habitmap-week-${weekMonday}.md`, md, "text/markdown;charset=utf-8", ".md", "Markdown Notes");
    if (statusEl) statusEl.textContent = `${entries.length} ${entries.length === 1 ? "note" : "notes"} exported`;
  } catch (error) {
    if (statusEl) statusEl.textContent = error?.name === "AbortError" ? "Export cancelled." : "Export failed.";
  }
}

async function refreshAll() {
  await Promise.all([
    loadStatus(),
    loadTrackedApps(true),
    loadHeatmap(),
    loadBreakdown(),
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

const appearanceDefaults = {
  theme: "grove",
  accent: "#365c48",
  heatmapScheme: "accent",
  heatmapCustom: ["#c2dec3", "#8bc28e", "#559c5b", "#2d6b36"],
};
let appearanceSyncTimer = null;
function parseHexRgb(hex, fallback = [54, 92, 72]) {
  const m = String(hex || "").trim().match(/^#([0-9a-f]{6})$/i);
  if (!m) return fallback;
  return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16));
}
function rgbToHex([r, g, b]) {
  return `#${[r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("")}`;
}
function mixRgb(a, b, t) {
  return [
    a[0] * (1 - t) + b[0] * t,
    a[1] * (1 - t) + b[1] * t,
    a[2] * (1 - t) + b[2] * t,
  ];
}
function relLuminance([r, g, b]) {
  const lin = [r, g, b].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
}
function contrastRatio(rgbA, rgbB) {
  const l1 = relLuminance(rgbA);
  const l2 = relLuminance(rgbB);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}
function pickReadableAccentText(accentRgb, surfaceRgb, inkRgb) {
  if (contrastRatio(accentRgb, surfaceRgb) >= 4.2) return rgbToHex(accentRgb);
  for (let step = 1; step <= 10; step += 1) {
    const candidate = mixRgb(accentRgb, inkRgb, step / 10);
    if (contrastRatio(candidate, surfaceRgb) >= 4.5) return rgbToHex(candidate);
  }
  return rgbToHex(inkRgb);
}
function resolveHeatmapLevels(settings) {
  const isDark = DARK_THEMES.has(settings.theme);
  const scheme = settings.heatmapScheme || "accent";
  if (scheme === "custom" && Array.isArray(settings.heatmapCustom) && settings.heatmapCustom.length === 4) {
    return settings.heatmapCustom;
  }
  if (scheme === "monochrome") {
    return isDark ? HEATMAP_SCHEMES.monochromeDark : HEATMAP_SCHEMES.monochrome;
  }
  if (HEATMAP_SCHEMES[scheme]) {
    return HEATMAP_SCHEMES[scheme];
  }
  const surf = parseHexRgb((THEME_SURFACES[settings.theme] || THEME_SURFACES.grove).surface);
  const acc = parseHexRgb(settings.accent);
  return [
    rgbToHex(mixRgb(surf, acc, 0.24)),
    rgbToHex(mixRgb(surf, acc, 0.46)),
    rgbToHex(mixRgb(surf, acc, 0.72)),
    rgbToHex(acc),
  ];
}
function readAppearance() {
  try {
    const parsed = JSON.parse(localStorage.getItem("habitmap-appearance") || "{}");
    const custom = Array.isArray(parsed.heatmapCustom) && parsed.heatmapCustom.length === 4
      ? parsed.heatmapCustom
      : [...appearanceDefaults.heatmapCustom];
    return { ...appearanceDefaults, ...parsed, heatmapCustom: custom };
  } catch {
    return { ...appearanceDefaults, heatmapCustom: [...appearanceDefaults.heatmapCustom] };
  }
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
  const accentRgb = parseHexRgb(settings.accent);
  const paletteInfo = THEME_SURFACES[settings.theme] || THEME_SURFACES.grove;
  const surfaceRgb = parseHexRgb(paletteInfo.surface);
  const inkRgb = parseHexRgb(paletteInfo.ink);
  const accentInk = relLuminance(accentRgb) > 0.36 ? "#171a18" : "#ffffff";
  const accentText = pickReadableAccentText(accentRgb, surfaceRgb, inkRgb);
  const levels = resolveHeatmapLevels(settings);

  document.documentElement.dataset.theme = settings.theme;
  document.documentElement.dataset.mode = DARK_THEMES.has(settings.theme) ? "dark" : "light";
  document.documentElement.style.setProperty("--accent", settings.accent);
  document.documentElement.style.setProperty("--accent-ink", accentInk);
  document.documentElement.style.setProperty("--accent-text", accentText);
  document.documentElement.style.setProperty("--accent-soft", `color-mix(in srgb, ${settings.accent} 15%, transparent)`);
  document.documentElement.style.setProperty("--green", settings.accent);
  document.documentElement.style.setProperty("--green-soft", `color-mix(in srgb, ${settings.accent} 15%, transparent)`);
  document.documentElement.style.setProperty("--lvl-1", levels[0]);
  document.documentElement.style.setProperty("--lvl-2", levels[1]);
  document.documentElement.style.setProperty("--lvl-3", levels[2]);
  document.documentElement.style.setProperty("--lvl-4", levels[3]);

  const themeEl = document.getElementById("themeSelect");
  const accentEl = document.getElementById("accentColor");
  const schemeEl = document.getElementById("heatmapSchemeSelect");
  const customWrap = document.getElementById("customHeatmapWrap");
  if (themeEl) themeEl.value = settings.theme;
  if (accentEl) accentEl.value = settings.accent;
  if (schemeEl) schemeEl.value = settings.heatmapScheme || "accent";
  if (customWrap) customWrap.hidden = (settings.heatmapScheme || "accent") !== "custom";
  ["hmCustom1", "hmCustom2", "hmCustom3", "hmCustom4"].forEach((id, idx) => {
    const input = document.getElementById(id);
    if (input) input.value = (settings.heatmapCustom && settings.heatmapCustom[idx]) || levels[idx];
  });
}
function saveAppearance(immediate = true) {
  const scheme = document.getElementById("heatmapSchemeSelect")?.value || "accent";
  const customStops = ["hmCustom1", "hmCustom2", "hmCustom3", "hmCustom4"].map(
    (id, idx) => document.getElementById(id)?.value || appearanceDefaults.heatmapCustom[idx]
  );
  const settings = {
    theme: document.getElementById("themeSelect").value,
    accent: document.getElementById("accentColor").value,
    heatmapScheme: scheme,
    heatmapCustom: customStops,
  };
  localStorage.setItem("habitmap-appearance", JSON.stringify(settings));
  applyAppearance(settings);
  syncAppearanceToHost(settings, immediate);
  if (state.activeTab === "insights") loadInsights();
  requestAnimationFrame(positionSettingsPopover);
}
const initialAppearance = readAppearance();
applyAppearance(initialAppearance);
syncAppearanceToHost(initialAppearance, true);
document.getElementById("themeSelect").addEventListener("change", (e) => {
  const defaultAccent = THEME_ACCENTS[e.target.value];
  if (defaultAccent) {
    document.getElementById("accentColor").value = defaultAccent;
  }
  saveAppearance(true);
});
document.getElementById("accentColor").addEventListener("input", () => saveAppearance(false));
document.getElementById("accentColor").addEventListener("change", () => saveAppearance(true));
document.getElementById("heatmapSchemeSelect")?.addEventListener("change", (e) => {
  if (e.target.value === "custom") {
    const current = readAppearance();
    if (current.heatmapScheme !== "custom") {
      const activeLevels = resolveHeatmapLevels(current);
      ["hmCustom1", "hmCustom2", "hmCustom3", "hmCustom4"].forEach((id, idx) => {
        const input = document.getElementById(id);
        if (input) input.value = activeLevels[idx];
      });
    }
  }
  saveAppearance(true);
});
["hmCustom1", "hmCustom2", "hmCustom3", "hmCustom4"].forEach((id) => {
  document.getElementById(id)?.addEventListener("input", () => saveAppearance(false));
  document.getElementById(id)?.addEventListener("change", () => saveAppearance(true));
});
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
  const choices = document.getElementById("manualActivityChoices");
  if (choices) {
    choices.replaceChildren(...activityHistory.map((name) => {
      const option = document.createElement("option");
      option.value = name;
      return option;
    }));
  }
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
  await loadBreakdown();
});

document.getElementById("scope30dBtn").addEventListener("click", async () => {
  state.breakdownScope = "30d";
  updateScopeButtons();
  await loadBreakdown();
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

document.getElementById("logScopeAllBtn")?.addEventListener("click", async () => {
  state.sessionsScope = "all";
  state.sessionsNextBeforeDay = "";
  await loadSessionsLog({ force: true });
});
document.getElementById("logScopeDayBtn")?.addEventListener("click", async () => {
  state.sessionsScope = "day";
  state.sessionsNextBeforeDay = "";
  await loadSessionsLog({ force: true });
});
document.getElementById("sessionSearchInput")?.addEventListener("input", (e) => {
  state.sessionsQuery = e.target.value;
  clearTimeout(state.sessionsSearchTimer);
  state.sessionsSearchTimer = setTimeout(() => {
    state.sessionsNextBeforeDay = "";
    loadSessionsLog({ force: true });
  }, 200);
});
document.getElementById("loadEarlierDaysBtn")?.addEventListener("click", async () => {
  await loadSessionsLog({ append: true });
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
document.getElementById("notebookYearSelect")?.addEventListener("change", async (e) => {
  state.notebookYear = e.target.value;
  state.notebookExpandedWeek = "";
  await loadNotebookIndex(state.notebookYear);
});
document.querySelectorAll(".notebook-quarter-tab").forEach((tab) => {
  tab.addEventListener("click", () => {
    state.notebookQuarter = Number(tab.dataset.quarter);
    const weeks = getQuarterWeeks(Number(state.notebookYear), state.notebookQuarter);
    const containsExpanded = weeks.some((w) => w.weekStartStr === state.notebookExpandedWeek);
    if (!containsExpanded) {
      const firstWithNotes = weeks.find((w) => w.days.some((d) => (state.notebookNotesByDay.get(d) || "").trim()));
      state.notebookExpandedWeek = (firstWithNotes || weeks[0])?.weekStartStr || "";
    }
    renderNotebookBook();
  });
});
document.getElementById("notebookAllWeeksBtn")?.addEventListener("click", () => {
  state.notebookFilter = "all";
  renderNotebookBook();
});
document.getElementById("notebookWithNotesBtn")?.addEventListener("click", () => {
  state.notebookFilter = "notes";
  renderNotebookBook();
});
document.getElementById("notebookTodayBtn")?.addEventListener("click", async () => {
  const today = localTodayStr();
  state.selectedDay = today;
  state.breakdownScope = "day";
  updateScopeButtons();
  await switchNotebookDay(today);
  await Promise.all([loadHeatmap(), loadBreakdown(), loadSelectedDayNote(today)]);
  if (state.activeTab === "insights" && state.sessionsScope === "day") {
    await loadSessionsLog({ force: true });
  }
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
document.getElementById("notebookExportWeekBtn")?.addEventListener("click", async () => {
  await flushNotebookSave();
  const statusEl = document.getElementById("notebookExportStatus");
  await exportWeekNotes(statusEl);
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
      const columns = ["id", "activity", "project_name", "exe_name", "title", "started_at", "ended_at", "day", "active_seconds", "focused_seconds"];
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
  document.querySelectorAll("[data-manual-adjust]").forEach((button) => {
    button.disabled = Number(button.dataset.manualAdjust) < 0 ? elapsed <= 0 : elapsed >= 86400;
  });
  activityReadout.textContent = `${offlineActivity.name} · ${offlineActivity.paused ? "Paused · " : ""}${fmtDuration(elapsed)}`;
  document.getElementById("activityTimerLarge").textContent = fmtClock(elapsed);
  document.getElementById("activityTimerName").textContent = offlineActivity.name;
  const pauseButton = document.getElementById("toggleActivityPause");
  pauseButton.textContent = offlineActivity.paused ? "Resume" : "Pause";
  pauseButton.setAttribute("aria-pressed", String(offlineActivity.paused));
  pauseButton.classList.toggle("is-paused", offlineActivity.paused);
}
document.querySelectorAll("[data-manual-adjust]").forEach((button) => {
  button.addEventListener("click", () => {
    if (!offlineActivity || document.getElementById("finishActivityButton").disabled) return;
    const now = Date.now();
    const elapsed = offlineActivity.elapsedMs + (offlineActivity.paused ? 0 : now - offlineActivity.startedAt);
    offlineActivity.elapsedMs = Math.max(0, Math.min(86400000, elapsed + Number(button.dataset.manualAdjust) * 1000));
    offlineActivity.startedAt = now;
    paintOfflineTimer();
  });
});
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
  const seconds = Math.max(0, Math.floor(elapsedMs / 1000));
  const name = offlineActivity.name;
  const finishButton = document.getElementById("finishActivityButton");
  finishButton.disabled = true;
  finishButton.textContent = "Saving…";
  try {
    if (seconds > 0) {
      const result = await api("/api/manual-sessions", { method: "POST", body: JSON.stringify({ name, seconds }) });
      if (!result.ok) throw new Error("Could not save activity");
    }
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
  activityReadout.textContent = seconds > 0 ? `${name} logged` : `${name} finished without logging time`;
  await Promise.all([loadHeatmap(), loadBreakdown()]);
  if (state.activeTab === "insights") await loadInsights();
});

const manualLogForm = document.getElementById("manualLogForm");
manualLogForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const name = document.getElementById("manualLogName").value.trim();
  const projectInput = document.getElementById("manualLogProject");
  const projectName = projectInput.value.trim() || name;
  const hoursInput = document.getElementById("manualLogHours");
  const minutesInput = document.getElementById("manualLogMinutes");
  const status = document.getElementById("manualLogStatus");
  const button = document.getElementById("manualLogButton");
  status.textContent = "";
  status.classList.remove("manual-log-status-error");
  if (!name || !manualLogForm.reportValidity()) return;
  const hours = Number(hoursInput.value);
  const minutes = Number(minutesInput.value);
  const seconds = (hours * 60 + minutes) * 60;
  if (!Number.isInteger(hours) || !Number.isInteger(minutes) || seconds < 1 || seconds > 86400) {
    status.textContent = "Enter a time between 1 minute and 24 hours.";
    status.classList.add("manual-log-status-error");
    return;
  }
  button.disabled = true;
  button.textContent = "Adding…";
  try {
    const result = await api("/api/manual-sessions", {
      method: "POST",
      body: JSON.stringify({ name, project_name: projectName, seconds }),
    });
    if (!result.ok) throw new Error(result.error || "Could not add time");
    try { rememberActivity(name); } catch { /* A saved session should still succeed if browser storage is full. */ }
    document.getElementById("manualLogName").value = "";
    hoursInput.value = "0";
    minutesInput.value = "0";
    status.textContent = projectName.toLocaleLowerCase() === name.toLocaleLowerCase()
      ? `Added ${fmtDuration(seconds)} for ${name} today.`
      : `Added ${fmtDuration(seconds)} of ${name} to ${projectName}.`;
    try { await refreshAll(); } catch { /* Keep the saved entry confirmed even if a view refresh is delayed. */ }
  } catch {
    status.textContent = "Couldn’t add time. Your entry is still here to retry.";
    status.classList.add("manual-log-status-error");
  } finally {
    button.disabled = false;
    button.textContent = "Add to today";
  }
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
    loadBreakdown();
    if (state.activeTab === "insights" && !state.sessionsPaginated) {
      loadSessionsLog();
    }
  }
}, 5000);

