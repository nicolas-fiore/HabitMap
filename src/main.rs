#![windows_subsystem = "windows"]

use std::{
    collections::{HashMap, HashSet},
    path::Path,
    sync::{Arc, Mutex},
    thread,
    time::Duration,
};

use axum::{
    Json, Router,
    body::Body,
    extract::{Query, State},
    http::{HeaderValue, header},
    response::{Html, Response},
    routing::{get, post},
};
use chrono::{Datelike, Duration as ChronoDuration, Local, NaiveDate};
use rusqlite::{Connection, OptionalExtension, params};
use serde_json::{Value, json};
use tao::{
    event::{Event, WindowEvent},
    event_loop::{ControlFlow, EventLoopBuilder, EventLoopProxy},
    window::WindowBuilder,
};
use tao::platform::windows::WindowExtWindows;
use tokio::net::TcpListener;
use windows_sys::Win32::{
    Foundation::{CloseHandle, HWND, LPARAM},
    System::{
        SystemInformation::GetTickCount,
        Threading::{OpenProcess, QueryFullProcessImageNameW, PROCESS_QUERY_LIMITED_INFORMATION},
    },
    UI::Input::KeyboardAndMouse::{GetLastInputInfo, LASTINPUTINFO},
    UI::WindowsAndMessaging::{
        EnumWindows, GetForegroundWindow, GetSystemMetrics, GetWindowTextLengthW,
        GetWindowTextW, GetWindowThreadProcessId, IsWindowVisible, LoadImageW, SendMessageW,
        ICON_BIG, ICON_SMALL, IMAGE_ICON, LR_DEFAULTSIZE, LR_LOADFROMFILE, SM_CXICON,
        SM_CXSMICON, SM_CYICON, SM_CYSMICON, WM_SETICON,
    },
};
use wry::WebViewBuilder;

const INDEX_HTML: &[u8] = include_bytes!("../assets/static/index.html");
const STYLES_CSS: &[u8] = include_bytes!("../assets/static/styles.css");
const APP_JS: &[u8] = include_bytes!("../assets/static/app.js");
const FAVICON: &[u8] = include_bytes!("../assets/static/favicon.png");
const PORT: u16 = 43871;

#[derive(Debug, Clone)]
enum UserEvent {
    ApplyAppearance { theme: String, accent: String },
}

#[derive(Clone)]
struct AppState {
    db: Arc<Mutex<Connection>>,
    live: Arc<Mutex<LiveStatus>>,
    proxy: EventLoopProxy<UserEvent>,
}

#[derive(Clone)]
struct LiveStatus {
    paused: bool,
    status: String,
    foreground_exe: Option<String>,
    foreground_display_name: Option<String>,
    is_active: bool,
    idle_seconds: u64,
    idle_threshold_seconds: u64,
    session_active_seconds: u64,
    session_id: Option<i64>,
}

impl Default for LiveStatus {
    fn default() -> Self {
        Self {
            paused: false,
            status: "starting".to_owned(),
            foreground_exe: None,
            foreground_display_name: None,
            is_active: false,
            idle_seconds: 0,
            idle_threshold_seconds: 60,
            session_active_seconds: 0,
            session_id: None,
        }
    }
}

#[derive(Clone)]
struct TrackedApp {
    rule_key: String,
    exe_name: String,
    title_filter: String,
    display_name: String,
    color: String,
    enabled: bool,
    finished: bool,
}

#[derive(Clone)]
struct WindowInfo {
    exe_name: String,
    display_name: String,
    title: String,
}

struct CurrentSession {
    rule_key: String,
    day: String,
    window_title: String,
    session_id: i64,
    active_seconds: u64,
}

#[derive(Default)]
struct TrackerMemory {
    current: Option<CurrentSession>,
}

fn main() {
    let db = open_database().expect("HabitMap could not open its activity database");
    let initial_theme = setting_str(&db, "theme", "grove");
    let initial_accent = setting_str(&db, "accent", "#365c48");
    let event_loop = EventLoopBuilder::<UserEvent>::with_user_event().build();
    let state = AppState {
        db: Arc::new(Mutex::new(db)),
        live: Arc::new(Mutex::new(LiveStatus::default())),
        proxy: event_loop.create_proxy(),
    };
    start_server_and_tracker(state.clone());

    let window = WindowBuilder::new()
        .with_title("HabitMap")
        .with_inner_size(tao::dpi::LogicalSize::new(1146.0, 812.0))
        .with_min_inner_size(tao::dpi::LogicalSize::new(900.0, 620.0))
        .build(&event_loop)
        .expect("HabitMap could not create its window");
    set_window_icon(&window);
    apply_window_style(&window, &initial_theme, &initial_accent);
    let _webview = WebViewBuilder::new()
        .with_url(&format!("http://127.0.0.1:{PORT}/"))
        .build(&window)
        .expect("HabitMap could not create its web view");

    let _ = event_loop.run(move |event, _, control_flow| {
        *control_flow = ControlFlow::Wait;
        match event {
            Event::WindowEvent {
                event: WindowEvent::CloseRequested,
                ..
            } => {
                *control_flow = ControlFlow::Exit;
            }
            Event::UserEvent(UserEvent::ApplyAppearance { theme, accent }) => {
                apply_window_style(&window, &theme, &accent);
            }
            _ => {}
        }
    });
}

#[link(name = "kernel32")]
unsafe extern "system" {
    fn GetModuleHandleW(lpmodulename: *const u16) -> *mut std::ffi::c_void;
}

#[link(name = "dwmapi")]
unsafe extern "system" {
    fn DwmSetWindowAttribute(
        hwnd: HWND,
        dwattribute: u32,
        pvattribute: *const std::ffi::c_void,
        cbattribute: u32,
    ) -> i32;
}

fn set_window_icon(window: &tao::window::Window) {
    use std::os::windows::ffi::OsStrExt;
    unsafe {
        let hmodule = GetModuleHandleW(std::ptr::null());
        let sm_w = GetSystemMetrics(SM_CXSMICON).max(16);
        let sm_h = GetSystemMetrics(SM_CYSMICON).max(16);
        let lg_w = GetSystemMetrics(SM_CXICON).max(32);
        let lg_h = GetSystemMetrics(SM_CYICON).max(32);
        let small = LoadImageW(hmodule, 1usize as *const u16, IMAGE_ICON, sm_w, sm_h, 0);
        let big = LoadImageW(hmodule, 1usize as *const u16, IMAGE_ICON, lg_w, lg_h, 0);
        if !small.is_null() {
            SendMessageW(window.hwnd() as _, WM_SETICON, ICON_SMALL as usize, small as isize);
        }
        if !big.is_null() {
            SendMessageW(window.hwnd() as _, WM_SETICON, ICON_BIG as usize, big as isize);
        }
        if !small.is_null() || !big.is_null() {
            return;
        }
    }

    let Some(icon_path) = std::env::current_exe()
        .ok()
        .and_then(|exe| exe.parent().map(|dir| dir.join("HabitMap.ico")))
    else {
        return;
    };
    let wide: Vec<u16> = icon_path.as_os_str().encode_wide().chain(Some(0)).collect();
    unsafe {
        let icon = LoadImageW(
            std::ptr::null_mut(),
            wide.as_ptr(),
            IMAGE_ICON,
            0,
            0,
            LR_LOADFROMFILE | LR_DEFAULTSIZE,
        );
        if !icon.is_null() {
            SendMessageW(window.hwnd() as _, WM_SETICON, ICON_SMALL as usize, icon as isize);
            SendMessageW(window.hwnd() as _, WM_SETICON, ICON_BIG as usize, icon as isize);
        }
    }
}

fn parse_hex_rgb(hex: &str) -> Option<(u8, u8, u8)> {
    let raw = hex.trim().strip_prefix('#').unwrap_or(hex.trim());
    if raw.len() != 6 {
        return None;
    }
    let r = u8::from_str_radix(&raw[0..2], 16).ok()?;
    let g = u8::from_str_radix(&raw[2..4], 16).ok()?;
    let b = u8::from_str_radix(&raw[4..6], 16).ok()?;
    Some((r, g, b))
}

fn blend_rgb(base: (u8, u8, u8), tint: (u8, u8, u8), weight: f32) -> (u8, u8, u8) {
    let mix = |a: u8, b: u8| -> u8 {
        ((a as f32) * (1.0 - weight) + (b as f32) * weight)
            .round()
            .clamp(0.0, 255.0) as u8
    };
    (mix(base.0, tint.0), mix(base.1, tint.1), mix(base.2, tint.2))
}

fn rgb_to_colorref((r, g, b): (u8, u8, u8)) -> u32 {
    ((b as u32) << 16) | ((g as u32) << 8) | (r as u32)
}

fn apply_window_style(window: &tao::window::Window, theme: &str, accent: &str) {
    const DWMWA_USE_IMMERSIVE_DARK_MODE: u32 = 20;
    const DWMWA_BORDER_COLOR: u32 = 34;
    const DWMWA_CAPTION_COLOR: u32 = 35;
    const DWMWA_TEXT_COLOR: u32 = 36;

    let (canvas_rgb, ink_rgb, is_dark) = match theme.trim().to_ascii_lowercase().as_str() {
        "paper" => ((242, 235, 220), (53, 47, 38), 0i32),
        "dusk" => ((232, 229, 239), (51, 47, 64), 0i32),
        "night" => ((29, 35, 31), (237, 240, 232), 1i32),
        "matcha" => ((239, 243, 234), (31, 43, 33), 0i32),
        "terracotta" => ((245, 235, 228), (56, 38, 32), 0i32),
        "ocean" => ((227, 238, 240), (29, 46, 51), 0i32),
        "blossom" => ((246, 236, 240), (54, 36, 45), 0i32),
        "espresso" => ((31, 25, 22), (242, 233, 225), 1i32),
        "midnight" => ((23, 25, 35), (232, 234, 244), 1i32),
        _ => ((238, 232, 244), (41, 37, 54), 0i32),
    };
    let accent_rgb = parse_hex_rgb(accent).unwrap_or((54, 92, 72));
    let caption_color = rgb_to_colorref(blend_rgb(canvas_rgb, accent_rgb, 0.08));
    let text_color = rgb_to_colorref(ink_rgb);
    let border_color = rgb_to_colorref(accent_rgb);

    let hwnd = window.hwnd() as HWND;
    unsafe {
        DwmSetWindowAttribute(
            hwnd,
            DWMWA_USE_IMMERSIVE_DARK_MODE,
            (&is_dark as *const i32).cast(),
            std::mem::size_of::<i32>() as u32,
        );
        DwmSetWindowAttribute(
            hwnd,
            DWMWA_CAPTION_COLOR,
            (&caption_color as *const u32).cast(),
            std::mem::size_of::<u32>() as u32,
        );
        DwmSetWindowAttribute(
            hwnd,
            DWMWA_TEXT_COLOR,
            (&text_color as *const u32).cast(),
            std::mem::size_of::<u32>() as u32,
        );
        DwmSetWindowAttribute(
            hwnd,
            DWMWA_BORDER_COLOR,
            (&border_color as *const u32).cast(),
            std::mem::size_of::<u32>() as u32,
        );
    }
}

fn start_server_and_tracker(state: AppState) {
    let (ready_tx, ready_rx) = std::sync::mpsc::channel();
    let server_state = state.clone();
    thread::spawn(move || {
        let runtime = match tokio::runtime::Builder::new_multi_thread()
            .enable_all()
            .worker_threads(2)
            .build()
        {
            Ok(runtime) => runtime,
            Err(error) => {
                let _ = ready_tx.send(Err(error.to_string()));
                return;
            }
        };

        runtime.block_on(async move {
            let listener = match TcpListener::bind(("127.0.0.1", PORT)).await {
                Ok(listener) => listener,
                Err(error) => {
                    let _ = ready_tx.send(Err(error.to_string()));
                    return;
                }
            };
            let _ = ready_tx.send(Ok(()));
            let tracker_state = server_state.clone();
            tokio::spawn(async move {
                let mut memory = TrackerMemory::default();
                let mut tick = tokio::time::interval(Duration::from_secs(1));
                tick.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
                loop {
                    tick.tick().await;
                    tracker_tick(&tracker_state, &mut memory);
                }
            });

            let router = api_router(server_state);
            let _ = axum::serve(listener, router).await;
        });
    });

    match ready_rx.recv_timeout(Duration::from_secs(10)) {
        Ok(Ok(())) => {}
        Ok(Err(error)) => panic!("HabitMap could not start its local service: {error}"),
        Err(error) => panic!("HabitMap's local service did not start: {error}"),
    }
}

fn api_router(state: AppState) -> Router {
    Router::new()
        .route("/", get(index))
        .route("/styles.css", get(styles))
        .route("/app.js", get(script))
        .route("/favicon.png", get(favicon))
        .route("/static/styles.css", get(styles))
        .route("/static/app.js", get(script))
        .route("/static/favicon.png", get(favicon))
        .route("/api/status", get(status))
        .route("/api/manual-sessions", post(add_manual_session))
        .route("/api/manual-projects", get(manual_projects))
        .route("/api/adjust-app-time", post(adjust_app_time))
        .route(
            "/api/tracked-apps",
            get(tracked_apps)
                .post(add_tracked_app)
                .patch(patch_tracked_app)
                .delete(remove_tracked_app),
        )
        .route("/api/running-apps", get(running_apps))
        .route("/api/heatmap", get(heatmap))
        .route("/api/project-color", post(set_project_color))
        .route("/api/breakdown", get(breakdown))
        .route(
            "/api/sessions",
            get(sessions).patch(patch_session).delete(remove_session),
        )
        .route("/api/export", get(export_activity))
        .route(
            "/api/notes",
            get(get_notes)
                .post(save_note)
                .put(save_note)
                .delete(delete_note),
        )
        .route("/api/insights", get(insights))
        .route("/api/pause", post(pause))
        .route("/api/settings", post(settings))
        .route("/api/stats", axum::routing::delete(clear_stats))
        .with_state(state)
}

async fn index() -> Html<&'static str> {
    Html(std::str::from_utf8(INDEX_HTML).unwrap_or(""))
}

async fn styles() -> Response {
    static_response("text/css; charset=utf-8", STYLES_CSS)
}

async fn script() -> Response {
    static_response("text/javascript; charset=utf-8", APP_JS)
}

async fn favicon() -> Response {
    static_response("image/png", FAVICON)
}

fn static_response(content_type: &'static str, bytes: &'static [u8]) -> Response {
    Response::builder()
        .header(header::CONTENT_TYPE, HeaderValue::from_static(content_type))
        .body(Body::from(bytes))
        .unwrap_or_else(|_| Response::new(Body::empty()))
}

fn open_database() -> rusqlite::Result<Connection> {
    let local = std::env::var("LOCALAPPDATA")
        .unwrap_or_else(|_| ".".to_owned());
    let dir = Path::new(&local).join("ActiveAppTracker");
    std::fs::create_dir_all(&dir).map_err(|error| {
        rusqlite::Error::ToSqlConversionFailure(Box::new(error))
    })?;
    let path = dir.join("tracker.db");
    let db = Connection::open(path)?;
    db.pragma_update(None, "journal_mode", "WAL")?;
    db.pragma_update(None, "synchronous", "NORMAL")?;
    db.execute_batch(
        "
        CREATE TABLE IF NOT EXISTS daily_app_stats (
            day TEXT NOT NULL,
            exe_name TEXT NOT NULL,
            active_seconds INTEGER NOT NULL DEFAULT 0,
            focused_seconds INTEGER NOT NULL DEFAULT 0,
            PRIMARY KEY (day, exe_name)
        );
        CREATE TABLE IF NOT EXISTS activity_sessions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            exe_name TEXT NOT NULL,
            display_name TEXT NOT NULL,
            project_name TEXT NOT NULL DEFAULT '',
            window_title TEXT NOT NULL DEFAULT '',
            started_at TEXT NOT NULL,
            ended_at TEXT NOT NULL,
            day TEXT NOT NULL,
            active_seconds INTEGER NOT NULL DEFAULT 0,
            focused_seconds INTEGER NOT NULL DEFAULT 0
        );
        CREATE TABLE IF NOT EXISTS settings (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS tracked_apps (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            rule_key TEXT NOT NULL UNIQUE,
            exe_name TEXT NOT NULL,
            title_filter TEXT NOT NULL DEFAULT '',
            display_name TEXT NOT NULL,
            color TEXT NOT NULL DEFAULT '#3d7a52',
            enabled INTEGER NOT NULL DEFAULT 1,
            finished INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS daily_notes (
            day TEXT PRIMARY KEY,
            content TEXT NOT NULL DEFAULT '',
            updated_at TEXT NOT NULL DEFAULT ''
        );
        CREATE INDEX IF NOT EXISTS idx_sessions_day ON activity_sessions(day);
        CREATE INDEX IF NOT EXISTS idx_daily_day ON daily_app_stats(day);
        INSERT OR IGNORE INTO settings(key, value) VALUES ('idle_threshold_seconds', '60');
        INSERT OR IGNORE INTO settings(key, value) VALUES ('poll_interval_seconds', '1');
        ",
    )?;
    let has_finished: bool = db.query_row(
        "SELECT EXISTS(SELECT 1 FROM pragma_table_info('tracked_apps') WHERE name='finished')",
        [],
        |row| row.get(0),
    )?;
    if !has_finished {
        db.execute("ALTER TABLE tracked_apps ADD COLUMN finished INTEGER NOT NULL DEFAULT 0", [])?;
    }
    let has_project_name: bool = db.query_row(
        "SELECT EXISTS(SELECT 1 FROM pragma_table_info('activity_sessions') WHERE name='project_name')",
        [],
        |row| row.get(0),
    )?;
    if !has_project_name {
        db.execute("ALTER TABLE activity_sessions ADD COLUMN project_name TEXT NOT NULL DEFAULT ''", [])?;
    }
    db.execute(
        "UPDATE activity_sessions SET project_name=display_name
         WHERE project_name='' AND exe_name LIKE 'manual:%'",
        [],
    )?;
    Ok(db)
}

fn query_tracked(db: &Connection) -> rusqlite::Result<Vec<TrackedApp>> {
    let mut stmt = db.prepare(
        "SELECT rule_key, exe_name, title_filter, display_name, color, enabled, finished
         FROM tracked_apps ORDER BY display_name COLLATE NOCASE",
    )?;
    let rows = stmt.query_map([], |row| {
        Ok(TrackedApp {
            rule_key: row.get(0)?,
            exe_name: row.get(1)?,
            title_filter: row.get(2)?,
            display_name: row.get(3)?,
            color: row.get(4)?,
            enabled: row.get::<_, i64>(5)? != 0,
            finished: row.get::<_, i64>(6)? != 0,
        })
    })?;
    rows.collect()
}

fn setting_u64(db: &Connection, key: &str, fallback: u64) -> u64 {
    db.query_row("SELECT value FROM settings WHERE key=?1", [key], |r| {
        r.get::<_, String>(0)
    })
    .optional()
    .ok()
    .flatten()
    .and_then(|s| s.parse::<u64>().ok())
    .unwrap_or(fallback)
}

fn setting_str(db: &Connection, key: &str, fallback: &str) -> String {
    db.query_row("SELECT value FROM settings WHERE key=?1", [key], |r| {
        r.get::<_, String>(0)
    })
    .optional()
    .ok()
    .flatten()
    .filter(|s| !s.trim().is_empty())
    .unwrap_or_else(|| fallback.to_owned())
}

fn idle_seconds() -> u64 {
    unsafe {
        let mut info = LASTINPUTINFO {
            cbSize: std::mem::size_of::<LASTINPUTINFO>() as u32,
            dwTime: 0,
        };
        if GetLastInputInfo(&mut info) == 0 {
            return 0;
        }
        GetTickCount().wrapping_sub(info.dwTime) as u64 / 1000
    }
}

fn foreground_window() -> Option<WindowInfo> {
    unsafe {
        let hwnd = GetForegroundWindow();
        if hwnd.is_null() {
            return None;
        }
        window_info(hwnd)
    }
}

unsafe fn window_info(hwnd: HWND) -> Option<WindowInfo> {
    let length = unsafe { GetWindowTextLengthW(hwnd) };
    if length <= 0 {
        return None;
    }
    let mut title = vec![0u16; length as usize + 1];
    let copied = unsafe { GetWindowTextW(hwnd, title.as_mut_ptr(), title.len() as i32) };
    if copied <= 0 {
        return None;
    }
    title.truncate(copied as usize);
    let title = String::from_utf16_lossy(&title);

    let mut process_id = 0u32;
    unsafe { GetWindowThreadProcessId(hwnd, &mut process_id) };
    if process_id == 0 {
        return None;
    }
    let process = unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, process_id) };
    if process.is_null() {
        return None;
    }
    let mut path = vec![0u16; 32768];
    let mut size = path.len() as u32;
    let ok = unsafe { QueryFullProcessImageNameW(process, 0, path.as_mut_ptr(), &mut size) };
    unsafe { CloseHandle(process) };
    if ok == 0 || size == 0 {
        return None;
    }
    path.truncate(size as usize);
    let full_path = String::from_utf16_lossy(&path);
    let exe_name = Path::new(&full_path)
        .file_name()
        .and_then(|name| name.to_str())
        .unwrap_or_default()
        .to_owned();
    if exe_name.is_empty() {
        return None;
    }
    Some(WindowInfo {
        display_name: display_name_for_exe(&exe_name),
        exe_name,
        title,
    })
}

fn display_name_for_exe(exe: &str) -> String {
    if let Some(activity) = exe.strip_prefix("manual:") {
        return activity
            .split(|ch: char| ch.is_whitespace() || ch == '_' || ch == '-')
            .filter(|part| !part.is_empty())
            .map(|part| {
                let mut chars = part.chars();
                match chars.next() {
                    Some(first) => first.to_uppercase().chain(chars).collect(),
                    None => String::new(),
                }
            })
            .collect::<Vec<_>>()
            .join(" ");
    }
    let stem = Path::new(exe)
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or(exe);
    let mut chars = stem.chars();
    match chars.next() {
        Some(first) => first.to_uppercase().chain(chars).collect(),
        None => exe.to_owned(),
    }
}

fn match_rule<'a>(apps: &'a [TrackedApp], window: &WindowInfo) -> Option<&'a TrackedApp> {
    apps.iter().find(|app| {
        app.enabled
            && app.exe_name.eq_ignore_ascii_case(&window.exe_name)
            && (app.title_filter.is_empty()
                || window
                    .title
                    .to_lowercase()
                    .contains(&app.title_filter.to_lowercase()))
    })
}

fn tracker_tick(state: &AppState, memory: &mut TrackerMemory) {
    let idle = idle_seconds();
    let window = foreground_window();
    let mut db = match state.db.lock() {
        Ok(db) => db,
        Err(_) => return,
    };
    let threshold = setting_u64(&db, "idle_threshold_seconds", 60);
    let apps = query_tracked(&db).unwrap_or_default();
    let matched = window
        .as_ref()
        .and_then(|win| match_rule(&apps, win).cloned().map(|app| (win.clone(), app)));
    let paused = state.live.lock().map(|live| live.paused).unwrap_or(false);
    let now = Local::now();
    let timestamp = now.format("%Y-%m-%d %H:%M:%S").to_string();
    let day = now.format("%Y-%m-%d").to_string();

    let active_match = if paused || idle >= threshold {
        None
    } else {
        matched.clone()
    };

    let keep_session = match (&memory.current, &matched, paused) {
        (Some(current), Some((_, app)), false) => {
            current.rule_key == app.rule_key && current.day == day
                && db.query_row("SELECT EXISTS(SELECT 1 FROM activity_sessions WHERE id=?1)", [current.session_id], |row| row.get::<_, bool>(0)).unwrap_or(false)
        }
        _ => false,
    };
    if !keep_session {
        memory.current = None;
        if let Some((win, app)) = matched.as_ref().filter(|_| !paused) {
            if let Ok(tx) = db.transaction() {
                let inserted = tx.execute(
                    "INSERT INTO activity_sessions
                     (exe_name, display_name, window_title, started_at, ended_at, day, active_seconds, focused_seconds)
                     VALUES (?1, ?2, ?3, ?4, ?4, ?5, 0, 0)",
                    params![app.exe_name, app.display_name, win.title, timestamp, day],
                );
                if inserted.is_ok() {
                    let id = tx.last_insert_rowid();
                    let _ = tx.commit();
                    memory.current = Some(CurrentSession {
                        rule_key: app.rule_key.clone(),
                        day: day.clone(),
                        window_title: win.title.clone(),
                        session_id: id,
                        active_seconds: 0,
                    });
                }
            }
        }
    }

    if let Some((win, app)) = matched.as_ref().filter(|_| !paused) {
        if let Some(current) = memory.current.as_mut() {
            if current.rule_key == app.rule_key {
                current.window_title = win.title.clone();
                let active_delta = u64::from(active_match.is_some());
                let active_delta = active_delta as i64;
                let updated = db.query_row(
                    "UPDATE activity_sessions
                     SET ended_at=?1, window_title=?2,
                         active_seconds=active_seconds+?3,
                         focused_seconds=focused_seconds+1
                     WHERE id=?4 RETURNING active_seconds",
                    params![timestamp, win.title, active_delta, current.session_id],
                    |row| row.get::<_, i64>(0),
                );
                if let Ok(seconds) = updated { current.active_seconds = seconds.max(0) as u64; }
                let _ = db.execute(
                    "INSERT INTO daily_app_stats(day, exe_name, active_seconds, focused_seconds)
                     VALUES (?1, ?2, ?3, 1)
                     ON CONFLICT(day, exe_name) DO UPDATE SET
                       active_seconds=active_seconds+excluded.active_seconds,
                       focused_seconds=focused_seconds+excluded.focused_seconds",
                    params![day, app.exe_name, active_delta],
                );
            }
        }
    }

    let status = if paused {
        "paused"
    } else if matched.is_some() && idle >= threshold {
        "idle_focused"
    } else if active_match.is_some() {
        "active"
    } else if window.is_some() {
        "untracked_app"
    } else {
        "starting"
    };
    let display = matched
        .as_ref()
        .map(|(_, app)| app.display_name.clone())
        .or_else(|| window.as_ref().map(|win| win.display_name.clone()));
    if let Ok(mut live) = state.live.lock() {
        live.status = status.to_owned();
        live.foreground_exe = window.as_ref().map(|win| win.exe_name.clone());
        live.foreground_display_name = display;
        live.is_active = active_match.is_some();
        live.idle_seconds = idle;
        live.idle_threshold_seconds = threshold;
        live.session_active_seconds = memory
            .current
            .as_ref()
            .map(|session| session.active_seconds)
            .unwrap_or(0);
        live.session_id = memory.current.as_ref().map(|session| session.session_id);
    }
}

async fn status(State(state): State<AppState>) -> Json<Value> {
    let live = state.live.lock().map(|l| l.clone()).unwrap_or_default();
    let db = state.db.lock().unwrap();
    let threshold = setting_u64(&db, "idle_threshold_seconds", 60);
    let theme = setting_str(&db, "theme", "grove");
    let accent = setting_str(&db, "accent", "#365c48");
    Json(json!({
        "live": {
            "status": live.status,
            "paused": live.paused,
            "is_active": live.is_active,
            "foreground_exe": live.foreground_exe,
            "foreground_display_name": live.foreground_display_name,
            "session_active_seconds": live.session_active_seconds,
            "session_id": live.session_id,
            "idle_seconds": live.idle_seconds,
            "idle_threshold_seconds": threshold
        },
        "settings": {
            "idle_threshold_seconds": threshold,
            "theme": theme,
            "accent": accent
        }
    }))
}

async fn tracked_apps(State(state): State<AppState>) -> Json<Value> {
    let db = state.db.lock().unwrap();
    let apps = query_tracked(&db).unwrap_or_default();
    Json(json!({ "apps": apps.iter().map(tracked_json).collect::<Vec<_>>() }))
}

fn tracked_json(app: &TrackedApp) -> Value {
    json!({
        "rule_key": app.rule_key,
        "exe_name": app.exe_name,
        "title_filter": app.title_filter,
        "display_name": app.display_name,
        "color": app.color,
        "enabled": app.enabled,
        "finished": app.finished
    })
}

async fn manual_projects(State(state): State<AppState>) -> Json<Value> {
    let db = state.db.lock().unwrap();
    let projects = db.prepare(
        "SELECT MAX(project_name), SUM(active_seconds)
         FROM activity_sessions
         WHERE project_name != '' AND active_seconds > 0
         GROUP BY project_name COLLATE NOCASE
         ORDER BY MAX(ended_at) DESC",
    ).and_then(|mut stmt| {
        stmt.query_map([], |row| {
            Ok(json!({
                "name": row.get::<_, String>(0)?,
                "seconds": row.get::<_, i64>(1)?,
            }))
        })?.collect::<rusqlite::Result<Vec<_>>>()
    }).unwrap_or_default();
    Json(json!({ "projects": projects }))
}

async fn add_tracked_app(
    State(state): State<AppState>,
    Json(body): Json<Value>,
) -> Json<Value> {
    let exe = body["exe_name"].as_str().unwrap_or_default().trim().to_owned();
    if exe.is_empty() {
        return Json(json!({ "ok": false, "error": "Choose an application." }));
    }
    let title_filter = body["title_filter"].as_str().unwrap_or_default().trim().to_owned();
    let display = body["display_name"]
        .as_str()
        .filter(|name| !name.is_empty())
        .unwrap_or(&exe)
        .to_owned();
    let color = body["color"].as_str().unwrap_or("#3d7a52").to_owned();
    let rule_key = format!(
        "{}::{}",
        exe.to_lowercase(),
        title_filter.to_lowercase()
    );
    let db = state.db.lock().unwrap();
    let result = db.execute(
        "INSERT OR IGNORE INTO tracked_apps
         (rule_key, exe_name, title_filter, display_name, color, enabled, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, 1, ?6)",
        params![
            rule_key,
            exe,
            title_filter,
            display,
            color,
            Local::now().format("%Y-%m-%d %H:%M:%S").to_string()
        ],
    );
    Json(json!({ "ok": result.is_ok(), "rule_key": rule_key }))
}

async fn patch_tracked_app(
    State(state): State<AppState>,
    Json(body): Json<Value>,
) -> Json<Value> {
    let rule_key = body["rule_key"].as_str().unwrap_or_default();
    let db = state.db.lock().unwrap();
    let mut changed = false;
    if let Some(enabled) = body["enabled"].as_bool() {
        changed |= db.execute(
            "UPDATE tracked_apps SET enabled=?1, finished=CASE WHEN ?1=1 THEN 0 ELSE finished END WHERE rule_key=?2",
            params![i64::from(enabled), rule_key],
        ).unwrap_or(0) > 0;
    }
    if let Some(finished) = body["finished"].as_bool() {
        changed |= db.execute(
            "UPDATE tracked_apps SET finished=?1, enabled=CASE WHEN ?1=1 THEN 0 ELSE enabled END WHERE rule_key=?2",
            params![i64::from(finished), rule_key],
        ).unwrap_or(0) > 0;
    }
    if let Some(display_name) = body["display_name"].as_str() {
        let display_name = display_name.trim();
        if !display_name.is_empty() && display_name.chars().count() <= 80 {
            changed |= db.execute(
                "UPDATE tracked_apps SET display_name=?1 WHERE rule_key=?2",
                params![display_name, rule_key],
            ).unwrap_or(0) > 0;
        }
    }
    Json(json!({ "ok": changed }))
}

async fn remove_tracked_app(
    State(state): State<AppState>,
    Query(query): Query<HashMap<String, String>>,
) -> Json<Value> {
    let key = query.get("rule_key").map(String::as_str).unwrap_or_default();
    let db = state.db.lock().unwrap();
    let _ = db.execute("DELETE FROM tracked_apps WHERE rule_key=?1", [key]);
    Json(json!({ "ok": true }))
}

async fn running_apps() -> Json<Value> {
    Json(json!({ "apps": enumerate_running_apps() }))
}

fn enumerate_running_apps() -> Vec<Value> {
    let mut items = WindowCollection::default();
    unsafe {
        EnumWindows(Some(collect_window), &mut items as *mut _ as LPARAM);
    }
    let mut seen = HashSet::new();
    let mut result = items
        .0
        .into_iter()
        .filter(|window| {
            !window.exe_name.eq_ignore_ascii_case("habitmap.exe")
                && seen.insert(window.exe_name.to_lowercase())
        })
        .map(|window| {
            json!({
                "exe_name": window.exe_name,
                "display_name": window.display_name,
                "sample_title": window.title
            })
        })
        .collect::<Vec<_>>();
    result.sort_by(|a, b| {
        a["display_name"]
            .as_str()
            .unwrap_or_default()
            .cmp(b["display_name"].as_str().unwrap_or_default())
    });
    result
}

#[derive(Default)]
struct WindowCollection(Vec<WindowInfo>);

unsafe extern "system" fn collect_window(hwnd: HWND, data: LPARAM) -> i32 {
    unsafe {
        if IsWindowVisible(hwnd) == 0 {
            return 1;
        }
        if let Some(window) = window_info(hwnd) {
            (*((data as *mut WindowCollection))).0.push(window);
        }
    }
    1
}

fn available_years(db: &Connection, current_year: i32) -> Vec<i32> {
    let mut years = HashSet::new();
    years.insert(current_year);
    for sql in [
        "SELECT DISTINCT substr(day, 1, 4) FROM daily_app_stats WHERE length(day) >= 4",
        "SELECT DISTINCT substr(day, 1, 4) FROM activity_sessions WHERE length(day) >= 4",
        "SELECT DISTINCT substr(day, 1, 4) FROM daily_notes WHERE length(day) >= 4 AND TRIM(content) != ''",
    ] {
        if let Ok(mut stmt) = db.prepare(sql) {
            if let Ok(rows) = stmt.query_map([], |row| row.get::<_, String>(0)) {
                for year in rows.flatten().filter_map(|s| s.parse::<i32>().ok()) {
                    if (2000..=2100).contains(&year) {
                        years.insert(year);
                    }
                }
            }
        }
    }
    let mut list: Vec<i32> = years.into_iter().collect();
    list.sort_unstable_by(|a, b| b.cmp(a));
    list
}

fn live_streak_and_today(
    db: &Connection,
    filter_exe: Option<&str>,
    today: NaiveDate,
) -> (u64, u64, u64) {
    let today_str = today.format("%Y-%m-%d").to_string();
    let mut totals: HashMap<NaiveDate, (u64, u64)> = HashMap::new();
    fn row_day_totals(row: &rusqlite::Row<'_>) -> rusqlite::Result<(String, u64, u64)> {
        Ok((
            row.get::<_, String>(0)?,
            row.get::<_, i64>(1)? as u64,
            row.get::<_, i64>(2)? as u64,
        ))
    }
    if let Some(exe) = filter_exe {
        if let Ok(mut stmt) = db.prepare(
            "SELECT day, SUM(active_seconds), SUM(focused_seconds)
             FROM daily_app_stats WHERE day<=?1 AND exe_name=?2 GROUP BY day",
        ) {
            if let Ok(rows) = stmt.query_map(params![today_str, exe], row_day_totals) {
                for (day_str, active, focused) in rows.flatten() {
                    if let Ok(date) = NaiveDate::parse_from_str(&day_str, "%Y-%m-%d") {
                        totals.insert(date, (active, focused));
                    }
                }
            }
        }
    } else if let Ok(mut stmt) = db.prepare(
        "SELECT day, SUM(active_seconds), SUM(focused_seconds)
         FROM daily_app_stats WHERE day<=?1 GROUP BY day",
    ) {
        if let Ok(rows) = stmt.query_map(params![today_str], row_day_totals) {
            for (day_str, active, focused) in rows.flatten() {
                if let Ok(date) = NaiveDate::parse_from_str(&day_str, "%Y-%m-%d") {
                    totals.insert(date, (active, focused));
                }
            }
        }
    }

    let (today_active, today_focused) = totals.get(&today).copied().unwrap_or((0, 0));
    let mut cursor = if today_active > 0 {
        today
    } else {
        today - ChronoDuration::days(1)
    };
    let mut streak = 0u64;
    while totals.get(&cursor).is_some_and(|(active, _)| *active > 0) {
        streak += 1;
        cursor -= ChronoDuration::days(1);
    }
    (streak, today_active, today_focused)
}

struct MapProject {
    key: String,
    exe: String,
    name: String,
    color: String,
}

fn valid_project_color(color: &str) -> bool {
    color.len() == 7 && color.starts_with('#') && color[1..].bytes().all(|b| b.is_ascii_hexdigit())
}

fn logged_map_projects(db: &Connection) -> rusqlite::Result<Vec<MapProject>> {
    const COLORS: [&str; 10] = [
        "#4776af", "#926bb5", "#ba873b", "#398578", "#bc617e",
        "#6574b5", "#6a8943", "#bf704b", "#468a9b", "#986b83",
    ];
    let mut stmt = db.prepare(
        "SELECT MIN(exe_name), MIN(display_name) FROM activity_sessions
         WHERE active_seconds > 0 GROUP BY exe_name COLLATE NOCASE, display_name COLLATE NOCASE
         ORDER BY display_name COLLATE NOCASE, exe_name COLLATE NOCASE",
    )?;
    let pairs = stmt.query_map([], |row| Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?)))?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    let mut used = HashSet::new();
    let mut projects = Vec::with_capacity(pairs.len());
    for (exe, name) in pairs {
        let key = serde_json::to_string(&[exe.to_lowercase(), name.to_lowercase()]).unwrap_or_default();
        let hash = key.bytes().fold(2_166_136_261u32, |value, byte| {
            (value ^ u32::from(byte)).wrapping_mul(16_777_619)
        });
        let mut index = hash as usize % COLORS.len();
        if used.len() < COLORS.len() {
            while used.contains(&index) { index = (index + 1) % COLORS.len(); }
        }
        used.insert(index);
        let saved = db.query_row(
            "SELECT value FROM settings WHERE key=?1", [format!("project_color:{key}")],
            |row| row.get::<_, String>(0),
        ).optional()?.filter(|color| valid_project_color(color));
        projects.push(MapProject { key, exe, name, color: saved.unwrap_or_else(|| COLORS[index].to_owned()) });
    }
    Ok(projects)
}

async fn set_project_color(State(state): State<AppState>, Json(body): Json<Value>) -> Json<Value> {
    let key = body["key"].as_str().unwrap_or_default();
    let color = body["color"].as_str().unwrap_or_default();
    let db = state.db.lock().unwrap();
    if !valid_project_color(color) || !logged_map_projects(&db).unwrap_or_default().iter().any(|p| p.key == key) {
        return Json(json!({ "ok": false }));
    }
    let result = db.execute(
        "INSERT INTO settings(key, value) VALUES (?1, ?2)
         ON CONFLICT(key) DO UPDATE SET value=excluded.value",
        params![format!("project_color:{key}"), color],
    );
    Json(json!({ "ok": result.is_ok() }))
}

async fn heatmap(State(state): State<AppState>, Query(query): Query<HashMap<String, String>>) -> Json<Value> {
    let requested = query
        .get("days")
        .and_then(|s| s.parse::<i64>().ok())
        .unwrap_or(365)
        .clamp(1, 3650);
    let selected_year = query
        .get("year")
        .and_then(|s| s.parse::<i32>().ok())
        .filter(|y| (2000..=2100).contains(y));
    let app_key = query.get("app").map(String::as_str).unwrap_or("all");
    let db = state.db.lock().unwrap();
    let projects = logged_map_projects(&db).unwrap_or_default();
    let requested_project = query.get("project").map(String::as_str).unwrap_or("all");
    let selected_project = projects.iter().find(|project| project.key == requested_project);
    let filter_exe = if app_key == "all" {
        None
    } else {
        db.query_row(
            "SELECT exe_name FROM tracked_apps WHERE rule_key=?1",
            [app_key],
            |row| row.get::<_, String>(0),
        )
        .optional()
        .ok()
        .flatten()
    };
    let today = Local::now().date_naive();
    let (start, end) = if let Some(year) = selected_year {
        (
            NaiveDate::from_ymd_opt(year, 1, 1).unwrap_or(today),
            NaiveDate::from_ymd_opt(year, 12, 31).unwrap_or(today),
        )
    } else {
        (today - ChronoDuration::days(requested - 1), today)
    };
    let start_str = start.format("%Y-%m-%d").to_string();
    let end_str = end.format("%Y-%m-%d").to_string();

    let mut totals: HashMap<String, (u64, u64)> = HashMap::new();
    if let Some(project) = selected_project {
        if let Ok(mut stmt) = db.prepare(
            "SELECT day, SUM(active_seconds), SUM(focused_seconds) FROM activity_sessions
             WHERE exe_name=?1 COLLATE NOCASE AND display_name=?2 COLLATE NOCASE GROUP BY day",
        ) {
            if let Ok(rows) = stmt.query_map(params![project.exe, project.name], |row| {
                Ok((row.get::<_, String>(0)?, (row.get::<_, i64>(1)?.max(0) as u64, row.get::<_, i64>(2)?.max(0) as u64)))
            }) {
                totals.extend(rows.flatten());
            }
        }
    } else if let Some(exe) = filter_exe.as_ref() {
        let mut stmt = db.prepare(
            "SELECT day, SUM(active_seconds), SUM(focused_seconds)
             FROM daily_app_stats WHERE day>=?1 AND day<=?2 AND exe_name=?3 GROUP BY day",
        ).unwrap();
        if let Ok(rows) = stmt.query_map(params![start_str, end_str, exe], |row| {
            Ok((
                row.get::<_, String>(0)?,
                (row.get::<_, i64>(1)? as u64),
                (row.get::<_, i64>(2)? as u64),
            ))
        }) {
            for row in rows.flatten() {
                totals.insert(row.0, (row.1, row.2));
            }
        }
    } else {
        let mut stmt = db.prepare(
            "SELECT day, SUM(active_seconds), SUM(focused_seconds)
             FROM daily_app_stats WHERE day>=?1 AND day<=?2 GROUP BY day",
        ).unwrap();
        if let Ok(rows) = stmt.query_map(params![start_str, end_str], |row| {
            Ok((
                row.get::<_, String>(0)?,
                (row.get::<_, i64>(1)? as u64),
                (row.get::<_, i64>(2)? as u64),
            ))
        }) {
            for row in rows.flatten() {
                totals.insert(row.0, (row.1, row.2));
            }
        }
    }

    let mut note_days = Vec::new();
    if let Ok(mut stmt) = db.prepare(
        "SELECT day FROM daily_notes WHERE day>=?1 AND day<=?2 AND TRIM(content) != '' ORDER BY day DESC",
    ) {
        if let Ok(rows) = stmt.query_map(params![start_str, end_str], |row| row.get::<_, String>(0)) {
            note_days.extend(rows.flatten());
        }
    }

    let span = (end - start).num_days().max(0) + 1;
    let mut days = Vec::with_capacity(span as usize);
    let mut total_active = 0u64;
    let mut active_days = 0u64;
    let mut longest = 0u64;
    let mut run = 0u64;
    for index in 0..span {
        let date = start + ChronoDuration::days(index);
        let key = date.format("%Y-%m-%d").to_string();
        let (active, focused) = totals.get(&key).copied().unwrap_or((0, 0));
        total_active += active;
        if active > 0 {
            active_days += 1;
            run += 1;
            longest = longest.max(run);
        } else {
            run = 0;
        }
        days.push(json!({
            "day": key,
            "weekday": date.weekday().num_days_from_monday(),
            "active_seconds": active,
            "focused_seconds": focused
        }));
    }

    let (current_streak, today_active_seconds, today_focused_seconds) = if selected_project.is_some() {
        let (active, focused) = totals.get(&today.to_string()).copied().unwrap_or_default();
        let mut cursor = if active > 0 { today } else { today - ChronoDuration::days(1) };
        let mut streak = 0;
        while totals.get(&cursor.to_string()).is_some_and(|value| value.0 > 0) {
            streak += 1;
            cursor -= ChronoDuration::days(1);
        }
        (streak, active, focused)
    } else {
        live_streak_and_today(&db, filter_exe.as_deref(), today)
    };
    let years = available_years(&db, today.year());
    let project_list = projects.iter().map(|project| json!({
        "key": project.key, "exe_name": project.exe, "name": project.name, "color": project.color
    })).collect::<Vec<_>>();

    Json(json!({
        "days": days,
        "current_streak": current_streak,
        "longest_streak": longest,
        "active_days": active_days,
        "total_active_seconds": total_active,
        "today": today.format("%Y-%m-%d").to_string(),
        "current_year": today.year(),
        "selected_year": selected_year,
        "available_years": years,
        "today_active_seconds": today_active_seconds,
        "today_focused_seconds": today_focused_seconds,
        "note_days": note_days,
        "projects": project_list,
        "selected_project": selected_project.map(|project| project.key.as_str()).unwrap_or("all")
    }))
}

#[derive(Clone)]
struct AppSummary {
    display_name: String,
    color: String,
    rule_key: String,
}

fn app_summaries(db: &Connection) -> HashMap<String, AppSummary> {
    let mut map = HashMap::new();
    if let Ok(apps) = query_tracked(db) {
        for app in apps {
            map.entry(app.exe_name.to_lowercase()).or_insert(AppSummary {
                display_name: app.display_name,
                color: app.color,
                rule_key: app.rule_key,
            });
        }
    }
    map
}

async fn breakdown(
    State(state): State<AppState>,
    Query(query): Query<HashMap<String, String>>,
) -> Json<Value> {
    let db = state.db.lock().unwrap();
    let today = Local::now().date_naive();
    let day = query.get("day").cloned();
    let tracked_totals = if day.as_deref() == Some(today.to_string().as_str()) {
        tracked_day_totals(&db, &today.to_string())
    } else { HashMap::new() };
    let days = query
        .get("days")
        .and_then(|v| v.parse::<i64>().ok())
        .unwrap_or(1)
        .clamp(1, 3650);
    let rows = if let Some(day) = day {
        query_breakdown(&db, "day=?1", vec![day])
    } else {
        let start = (today - ChronoDuration::days(days - 1)).to_string();
        query_breakdown(&db, "day>=?1", vec![start])
    };
    let apps = app_summaries(&db);
    let items = rows
        .into_iter()
        .map(|(exe, active, focused)| {
            let app = apps.get(&exe.to_lowercase());
            let display = app
                .map(|a| a.display_name.clone())
                .unwrap_or_else(|| display_name_for_exe(&exe));
            json!({
                "exe_name": exe,
                "rule_key": app.map(|a| a.rule_key.clone()).unwrap_or_else(|| exe.clone()),
                "display_name": display,
                "color": app.map(|a| a.color.clone()).unwrap_or_else(|| "#3d7a52".to_owned()),
                "active_seconds": active,
                "focused_seconds": focused
            })
        })
        .collect::<Vec<_>>();
    Json(json!({ "items": items, "tracked_totals": tracked_totals }))
}

fn tracked_day_totals(db: &Connection, day: &str) -> HashMap<String, u64> {
    let mut totals = HashMap::new();
    for app in query_tracked(db).unwrap_or_default() {
        let seconds = db.query_row(
            "SELECT COALESCE(SUM(active_seconds),0) FROM activity_sessions
             WHERE day=?1 AND exe_name=?2 COLLATE NOCASE AND
               (display_name=?3 COLLATE NOCASE OR (SELECT COUNT(*) FROM tracked_apps WHERE exe_name=?2 COLLATE NOCASE)=1)",
            params![day, app.exe_name, app.display_name], |row| row.get::<_, i64>(0),
        ).unwrap_or(0);
        totals.insert(app.rule_key, seconds.max(0) as u64);
    }
    totals
}

fn query_breakdown(db: &Connection, clause: &str, args: Vec<String>) -> Vec<(String, u64, u64)> {
    let sql = format!(
        "SELECT exe_name, SUM(active_seconds), SUM(focused_seconds)
         FROM daily_app_stats WHERE {clause} GROUP BY exe_name ORDER BY SUM(active_seconds) DESC"
    );
    let mut result = Vec::new();
    if let Ok(mut stmt) = db.prepare(&sql) {
        let rows = if args.len() == 1 {
            stmt.query_map([args[0].as_str()], |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    (row.get::<_, i64>(1)? as u64),
                    (row.get::<_, i64>(2)? as u64),
                ))
            })
        } else {
            return result;
        };
        if let Ok(rows) = rows {
            result.extend(rows.flatten());
        }
    }
    result
}

async fn sessions(
    State(state): State<AppState>,
    Query(query): Query<HashMap<String, String>>,
) -> Json<Value> {
    use rusqlite::types::Value as SqlValue;

    let exact_day = query
        .get("day")
        .map(|s| s.trim().to_owned())
        .filter(|s| !s.is_empty());
    let year_opt = query
        .get("year")
        .and_then(|s| s.parse::<i32>().ok())
        .filter(|y| (2000..=2100).contains(y));
    let days_opt = query
        .get("days")
        .and_then(|s| s.parse::<i64>().ok())
        .map(|d| d.clamp(1, 3650));
    let q_lower = query
        .get("q")
        .map(|s| s.trim().to_lowercase())
        .filter(|s| !s.is_empty());
    let day_limit = query
        .get("day_limit")
        .and_then(|s| s.parse::<usize>().ok())
        .unwrap_or(14)
        .clamp(1, 90);
    let before_day = query
        .get("before_day")
        .map(|s| s.trim().to_owned())
        .filter(|s| !s.is_empty());

    let (start_day, end_day): (Option<String>, Option<String>) = if exact_day.is_some() {
        (None, None)
    } else if let Some(year) = year_opt {
        (
            Some(format!("{year:04}-01-01")),
            Some(format!("{year:04}-12-31")),
        )
    } else {
        let days = days_opt.unwrap_or(365);
        let today = Local::now().date_naive();
        (
            Some((today - ChronoDuration::days(days - 1)).format("%Y-%m-%d").to_string()),
            Some(today.format("%Y-%m-%d").to_string()),
        )
    };

    let db = state.db.lock().unwrap();
    let colors = app_summaries(&db);

    let mut day_clauses: Vec<&str> = Vec::new();
    let mut day_params: Vec<SqlValue> = Vec::new();
    if let Some(day) = exact_day.as_ref() {
        day_clauses.push("day = ?");
        day_params.push(SqlValue::Text(day.clone()));
    }
    if let Some(start) = start_day.as_ref() {
        day_clauses.push("day >= ?");
        day_params.push(SqlValue::Text(start.clone()));
    }
    if let Some(end) = end_day.as_ref() {
        day_clauses.push("day <= ?");
        day_params.push(SqlValue::Text(end.clone()));
    }
    if let Some(before) = before_day.as_ref() {
        day_clauses.push("day < ?");
        day_params.push(SqlValue::Text(before.clone()));
    }
    if let Some(q) = q_lower.as_ref() {
        day_clauses.push(
            "(INSTR(LOWER(display_name), ?) > 0 OR INSTR(LOWER(project_name), ?) > 0 OR INSTR(LOWER(window_title), ?) > 0 OR INSTR(LOWER(exe_name), ?) > 0)",
        );
        day_params.push(SqlValue::Text(q.clone()));
        day_params.push(SqlValue::Text(q.clone()));
        day_params.push(SqlValue::Text(q.clone()));
        day_params.push(SqlValue::Text(q.clone()));
    }
    let day_where = if day_clauses.is_empty() {
        String::new()
    } else {
        format!("WHERE {}", day_clauses.join(" AND "))
    };
    let days_sql = format!(
        "SELECT DISTINCT day FROM activity_sessions {day_where} ORDER BY day DESC LIMIT ?"
    );
    day_params.push(SqlValue::Integer((day_limit + 1) as i64));

    let mut days_found: Vec<String> = Vec::new();
    if let Ok(mut stmt) = db.prepare(&days_sql) {
        if let Ok(rows) = stmt.query_map(rusqlite::params_from_iter(day_params.iter()), |row| {
            row.get::<_, String>(0)
        }) {
            days_found.extend(rows.flatten());
        }
    }

    let has_more = days_found.len() > day_limit;
    if has_more {
        days_found.truncate(day_limit);
    }
    let next_before_day = if has_more {
        days_found.last().cloned()
    } else {
        None
    };

    if days_found.is_empty() {
        return Json(json!({
            "sessions": [],
            "day_summaries": [],
            "has_more": false,
            "next_before_day": null
        }));
    }

    let max_day = days_found.first().cloned().unwrap_or_default();
    let min_day = days_found.last().cloned().unwrap_or_default();

    let mut sess_clauses: Vec<&str> = vec!["day >= ?", "day <= ?"];
    let mut sess_params: Vec<SqlValue> = vec![SqlValue::Text(min_day), SqlValue::Text(max_day)];
    if let Some(day) = exact_day.as_ref() {
        sess_clauses.push("day = ?");
        sess_params.push(SqlValue::Text(day.clone()));
    }
    if let Some(q) = q_lower.as_ref() {
        sess_clauses.push(
            "(INSTR(LOWER(display_name), ?) > 0 OR INSTR(LOWER(project_name), ?) > 0 OR INSTR(LOWER(window_title), ?) > 0 OR INSTR(LOWER(exe_name), ?) > 0)",
        );
        sess_params.push(SqlValue::Text(q.clone()));
        sess_params.push(SqlValue::Text(q.clone()));
        sess_params.push(SqlValue::Text(q.clone()));
        sess_params.push(SqlValue::Text(q.clone()));
    }
    let sess_sql = format!(
        "SELECT id, exe_name, display_name, window_title, started_at, ended_at, day, active_seconds, focused_seconds, project_name
         FROM activity_sessions WHERE {} ORDER BY day DESC, started_at DESC",
        sess_clauses.join(" AND ")
    );

    let mut values = Vec::new();
    let mut day_totals: HashMap<String, (u64, u64, u64)> = HashMap::new();
    if let Ok(mut stmt) = db.prepare(&sess_sql) {
        if let Ok(rows) = stmt.query_map(rusqlite::params_from_iter(sess_params.iter()), |row| {
            Ok((
                row.get::<_, i64>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, String>(2)?,
                row.get::<_, String>(3)?,
                row.get::<_, String>(4)?,
                row.get::<_, String>(5)?,
                row.get::<_, String>(6)?,
                (row.get::<_, i64>(7)? as u64),
                (row.get::<_, i64>(8)? as u64),
                row.get::<_, String>(9)?,
            ))
        }) {
            for row in rows.flatten() {
                let entry = day_totals.entry(row.6.clone()).or_insert((0, 0, 0));
                entry.0 += row.7;
                entry.1 += row.8;
                entry.2 += 1;

                let summary = colors.get(&row.1.to_lowercase());
                values.push(json!({
                    "id": row.0,
                    "exe_name": row.1,
                    "display_name": row.2,
                    "window_title": row.3,
                    "started_at": row.4,
                    "ended_at": row.5,
                    "day": row.6,
                    "active_seconds": row.7,
                    "focused_seconds": row.8,
                    "project_name": row.9,
                    "color": summary.map(|app| app.color.clone()).unwrap_or_else(|| "#3d7a52".to_owned())
                }));
            }
        }
    }

    let summaries: Vec<Value> = days_found
        .iter()
        .map(|day| {
            let (active, focused, count) = day_totals.get(day).copied().unwrap_or((0, 0, 0));
            json!({
                "day": day,
                "active_seconds": active,
                "focused_seconds": focused,
                "session_count": count
            })
        })
        .collect();

    Json(json!({
        "sessions": values,
        "day_summaries": summaries,
        "has_more": has_more,
        "next_before_day": next_before_day
    }))
}

async fn export_activity(
    State(state): State<AppState>,
    Query(query): Query<HashMap<String, String>>,
) -> Json<Value> {
    let range = query.get("range").map(String::as_str).unwrap_or("all");
    let year_opt = query
        .get("year")
        .and_then(|s| s.parse::<i32>().ok())
        .filter(|y| (2000..=2100).contains(y));
    let (start_day, end_day): (Option<String>, Option<String>) = if let Some(year) = year_opt {
        (Some(format!("{year:04}-01-01")), Some(format!("{year:04}-12-31")))
    } else {
        let cutoff = match range {
            "7" | "30" | "90" => range
                .parse::<i64>()
                .ok()
                .map(|days| (Local::now().date_naive() - ChronoDuration::days(days - 1)).to_string()),
            _ => None,
        };
        (cutoff, None)
    };
    let db = state.db.lock().unwrap();
    let mut items = Vec::new();
    if let Ok(mut stmt) = db.prepare(
        "SELECT id, exe_name, display_name, window_title, started_at, ended_at, day, active_seconds, focused_seconds, project_name
         FROM activity_sessions
         WHERE (?1 IS NULL OR day >= ?1) AND (?2 IS NULL OR day <= ?2)
         ORDER BY started_at ASC",
    ) {
        if let Ok(rows) = stmt.query_map(params![start_day, end_day], |row| {
            Ok(json!({
                "id": row.get::<_, i64>(0)?,
                "exe_name": row.get::<_, String>(1)?,
                "activity": row.get::<_, String>(2)?,
                "title": row.get::<_, String>(3)?,
                "started_at": row.get::<_, String>(4)?,
                "ended_at": row.get::<_, String>(5)?,
                "day": row.get::<_, String>(6)?,
                "active_seconds": row.get::<_, i64>(7)?,
                "focused_seconds": row.get::<_, i64>(8)?,
                "project_name": row.get::<_, String>(9)?,
            }))
        }) {
            items.extend(rows.flatten());
        }
    }
    let mut notes = Vec::new();
    if let Ok(mut stmt) = db.prepare(
        "SELECT day, content, updated_at
         FROM daily_notes
         WHERE TRIM(content) != '' AND (?1 IS NULL OR day >= ?1) AND (?2 IS NULL OR day <= ?2)
         ORDER BY day DESC",
    ) {
        if let Ok(rows) = stmt.query_map(params![start_day, end_day], |row| {
            Ok(json!({
                "day": row.get::<_, String>(0)?,
                "content": row.get::<_, String>(1)?,
                "updated_at": row.get::<_, String>(2)?,
            }))
        }) {
            notes.extend(rows.flatten());
        }
    }
    Json(json!({
        "exported_at": Local::now().to_rfc3339(),
        "range": range,
        "year": year_opt,
        "sessions": items,
        "notes": notes
    }))
}

async fn get_notes(
    State(state): State<AppState>,
    Query(query): Query<HashMap<String, String>>,
) -> Json<Value> {
    let db = state.db.lock().unwrap();
    if let Some(day) = query.get("day").map(|s| s.trim()).filter(|s| !s.is_empty()) {
        let row = db
            .query_row(
                "SELECT content, updated_at FROM daily_notes WHERE day=?1",
                [day],
                |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)),
            )
            .optional()
            .ok()
            .flatten();
        let (content, updated_at) = row.unwrap_or_default();
        return Json(json!({
            "day": day,
            "content": content,
            "updated_at": updated_at
        }));
    }
    let year_opt = query
        .get("year")
        .and_then(|s| s.parse::<i32>().ok())
        .filter(|y| (2000..=2100).contains(y));
    let (start_day, end_day) = match year_opt {
        Some(y) => (Some(format!("{y:04}-01-01")), Some(format!("{y:04}-12-31"))),
        None => (None, None),
    };
    let mut notes = Vec::new();
    if let Ok(mut stmt) = db.prepare(
        "SELECT day, content, updated_at FROM daily_notes
         WHERE TRIM(content) != '' AND (?1 IS NULL OR day >= ?1) AND (?2 IS NULL OR day <= ?2)
         ORDER BY day DESC",
    ) {
        if let Ok(rows) = stmt.query_map(params![start_day, end_day], |row| {
            Ok(json!({
                "day": row.get::<_, String>(0)?,
                "content": row.get::<_, String>(1)?,
                "updated_at": row.get::<_, String>(2)?,
            }))
        }) {
            notes.extend(rows.flatten());
        }
    }
    Json(json!({ "notes": notes }))
}

async fn save_note(
    State(state): State<AppState>,
    Json(body): Json<Value>,
) -> Json<Value> {
    let day = body["day"].as_str().unwrap_or_default().trim().to_owned();
    if NaiveDate::parse_from_str(&day, "%Y-%m-%d").is_err() {
        return Json(json!({ "ok": false, "error": "Invalid date." }));
    }
    let content = body["content"].as_str().unwrap_or_default().to_owned();
    let db = state.db.lock().unwrap();
    if content.trim().is_empty() {
        let _ = db.execute("DELETE FROM daily_notes WHERE day=?1", [&day]);
        return Json(json!({ "ok": true, "day": day, "content": "", "updated_at": "" }));
    }
    let updated_at = Local::now().format("%Y-%m-%d %H:%M:%S").to_string();
    let ok = db
        .execute(
            "INSERT INTO daily_notes(day, content, updated_at) VALUES (?1, ?2, ?3)
             ON CONFLICT(day) DO UPDATE SET content=excluded.content, updated_at=excluded.updated_at",
            params![day, content, updated_at],
        )
        .is_ok();
    Json(json!({
        "ok": ok,
        "day": day,
        "content": content,
        "updated_at": updated_at
    }))
}

async fn delete_note(
    State(state): State<AppState>,
    Query(query): Query<HashMap<String, String>>,
) -> Json<Value> {
    let day = query.get("day").map(String::as_str).unwrap_or_default().trim();
    let db = state.db.lock().unwrap();
    let _ = db.execute("DELETE FROM daily_notes WHERE day=?1", [day]);
    Json(json!({ "ok": true }))
}

async fn patch_session(
    State(state): State<AppState>,
    Json(body): Json<Value>,
) -> Json<Value> {
    let Some(id) = body["id"].as_i64() else {
        return Json(json!({ "ok": false, "error": "Missing session id." }));
    };
    let display_name = body["display_name"].as_str().unwrap_or_default().trim();
    if display_name.is_empty() || display_name.chars().count() > 80 {
        return Json(json!({ "ok": false, "error": "Enter a name up to 80 characters." }));
    }
    let db = state.db.lock().unwrap();
    let existing = db
        .query_row(
            "SELECT day, exe_name, active_seconds, focused_seconds
             FROM activity_sessions WHERE id=?1",
            [id],
            |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, String>(1)?,
                    row.get::<_, i64>(2)?,
                    row.get::<_, i64>(3)?,
                ))
            },
        )
        .optional()
        .ok()
        .flatten();
    let Some((day, old_exe, active, focused)) = existing else {
        return Json(json!({ "ok": false, "error": "Session not found." }));
    };

    let new_exe = if old_exe.starts_with("manual:") {
        format!("manual:{}", display_name.to_lowercase())
    } else {
        old_exe.clone()
    };

    let ok = db
        .execute(
            "UPDATE activity_sessions SET exe_name=?1, display_name=?2 WHERE id=?3",
            params![new_exe, display_name, id],
        )
        .unwrap_or(0)
        > 0;

    if ok && new_exe != old_exe {
        let _ = db.execute(
            "UPDATE daily_app_stats SET active_seconds=MAX(0, active_seconds-?1),
                focused_seconds=MAX(0, focused_seconds-?2)
             WHERE day=?3 AND exe_name=?4",
            params![active, focused, day, old_exe],
        );
        let _ = db.execute(
            "DELETE FROM daily_app_stats WHERE day=?1 AND exe_name=?2 AND active_seconds=0 AND focused_seconds=0",
            params![day, old_exe],
        );
        let _ = db.execute(
            "INSERT INTO daily_app_stats(day, exe_name, active_seconds, focused_seconds)
             VALUES (?1, ?2, ?3, ?4)
             ON CONFLICT(day, exe_name) DO UPDATE SET
               active_seconds=active_seconds+excluded.active_seconds,
               focused_seconds=focused_seconds+excluded.focused_seconds",
            params![day, new_exe, active, focused],
        );
    }

    Json(json!({ "ok": ok, "id": id, "display_name": display_name }))
}

async fn remove_session(
    State(state): State<AppState>,
    Query(query): Query<HashMap<String, String>>,
) -> Json<Value> {
    let id = query.get("id").and_then(|v| v.parse::<i64>().ok());
    if let Some(id) = id {
        let db = state.db.lock().unwrap();
        let session = db
            .query_row(
                "SELECT day, exe_name, active_seconds, focused_seconds
                 FROM activity_sessions WHERE id=?1",
                [id],
                |row| {
                    Ok((
                        row.get::<_, String>(0)?,
                        row.get::<_, String>(1)?,
                        row.get::<_, i64>(2)?,
                        row.get::<_, i64>(3)?,
                    ))
                },
            )
            .optional()
            .ok()
            .flatten();
        if let Some((day, exe, active, focused)) = session {
            let _ = db.execute("DELETE FROM activity_sessions WHERE id=?1", [id]);
            let _ = db.execute(
                "UPDATE daily_app_stats SET active_seconds=MAX(0, active_seconds-?1),
                    focused_seconds=MAX(0, focused_seconds-?2)
                 WHERE day=?3 AND exe_name=?4",
                params![active, focused, day, exe],
            );
            let _ = db.execute(
                "DELETE FROM daily_app_stats WHERE day=?1 AND exe_name=?2 AND active_seconds=0 AND focused_seconds=0",
                params![day, exe],
            );
        }
    }
    Json(json!({ "ok": true }))
}

async fn clear_stats(
    State(state): State<AppState>,
    Query(query): Query<HashMap<String, String>>,
) -> Json<Value> {
    let day = query.get("day").map(String::as_str).unwrap_or_default();
    let db = state.db.lock().unwrap();
    let _ = db.execute("DELETE FROM daily_app_stats WHERE day=?1", [day]);
    let _ = db.execute("DELETE FROM activity_sessions WHERE day=?1", [day]);
    Json(json!({ "ok": true }))
}

fn adjust_tracked_time(
    db: &mut Connection, app: &TrackedApp, day: &str, session_id: Option<i64>, delta: i64,
) -> rusqlite::Result<(i64, Option<i64>)> {
    let tx = db.transaction()?;
    let sessions = {
        let mut stmt = tx.prepare(
            "SELECT id, active_seconds FROM activity_sessions
             WHERE day=?1 AND exe_name=?2 COLLATE NOCASE AND
               (display_name=?3 COLLATE NOCASE OR (SELECT COUNT(*) FROM tracked_apps WHERE exe_name=?2 COLLATE NOCASE)=1)
               AND (?4 IS NULL OR id=?4) ORDER BY id DESC",
        )?;
        stmt.query_map(params![day, app.exe_name, app.display_name, session_id], |row| {
            Ok((row.get::<_, i64>(0)?, row.get::<_, i64>(1)?))
        })?.collect::<rusqlite::Result<Vec<_>>>()?
    };
    if session_id.is_some() && sessions.is_empty() {
        return Err(rusqlite::Error::QueryReturnedNoRows);
    }
    let mut applied = 0i64;
    if delta > 0 {
        if let Some((id, _)) = sessions.first() {
            tx.execute("UPDATE activity_sessions SET active_seconds=active_seconds+?1, focused_seconds=focused_seconds+?1 WHERE id=?2", params![delta, id])?;
        } else {
            let now = Local::now().to_rfc3339();
            tx.execute(
                "INSERT INTO activity_sessions (exe_name, display_name, window_title, started_at, ended_at, day, active_seconds, focused_seconds)
                 VALUES (?1, ?2, 'Time adjustment', ?3, ?3, ?4, ?5, ?5)",
                params![app.exe_name, app.display_name, now, day, delta],
            )?;
        }
        applied = delta;
    } else {
        let mut remaining = -delta;
        for (id, active) in sessions {
            let amount = remaining.min(active.max(0));
            if amount > 0 {
                tx.execute("UPDATE activity_sessions SET active_seconds=active_seconds-?1, focused_seconds=MAX(0,focused_seconds-?1) WHERE id=?2", params![amount, id])?;
                applied -= amount;
                remaining -= amount;
            }
            if remaining == 0 { break; }
        }
    }
    if applied > 0 {
        tx.execute(
            "INSERT INTO daily_app_stats(day, exe_name, active_seconds, focused_seconds) VALUES (?1,?2,?3,?3)
             ON CONFLICT(day,exe_name) DO UPDATE SET active_seconds=active_seconds+excluded.active_seconds,
             focused_seconds=focused_seconds+excluded.focused_seconds", params![day, app.exe_name, applied],
        )?;
    } else if applied < 0 {
        tx.execute(
            "UPDATE daily_app_stats SET active_seconds=MAX(0,active_seconds+?1), focused_seconds=MAX(0,focused_seconds+?1)
             WHERE day=?2 AND exe_name=?3", params![applied, day, app.exe_name],
        )?;
    }
    let total = tx.query_row(
        "SELECT COALESCE(SUM(active_seconds),0) FROM activity_sessions WHERE day=?1 AND exe_name=?2 COLLATE NOCASE AND
         (display_name=?3 COLLATE NOCASE OR (SELECT COUNT(*) FROM tracked_apps WHERE exe_name=?2 COLLATE NOCASE)=1)",
        params![day, app.exe_name, app.display_name], |row| row.get::<_, i64>(0),
    )?;
    let session_seconds = if let Some(id) = session_id {
        Some(tx.query_row("SELECT active_seconds FROM activity_sessions WHERE id=?1", [id], |row| row.get::<_, i64>(0))?)
    } else { None };
    tx.commit()?;
    Ok((total.max(0), session_seconds))
}

async fn adjust_app_time(State(state): State<AppState>, Json(body): Json<Value>) -> Json<Value> {
    let key = body["rule_key"].as_str().unwrap_or_default();
    let delta = body["delta"].as_i64().unwrap_or(0);
    let session_id = body["session_id"].as_i64();
    if !matches!(delta, -10 | 10) { return Json(json!({ "ok": false })); }
    let mut db = state.db.lock().unwrap();
    let Some(app) = query_tracked(&db).unwrap_or_default().into_iter().find(|app| app.rule_key == key) else {
        return Json(json!({ "ok": false }));
    };
    let day = Local::now().date_naive().to_string();
    match adjust_tracked_time(&mut db, &app, &day, session_id, delta) {
        Ok((total, seconds)) => {
            if let (Some(id), Some(seconds)) = (session_id, seconds) {
                if let Ok(mut live) = state.live.lock() {
                    if live.session_id == Some(id) { live.session_active_seconds = seconds.max(0) as u64; }
                }
            }
            Json(json!({ "ok": true, "day_seconds": total, "session_seconds": seconds }))
        }
        Err(_) => Json(json!({ "ok": false })),
    }
}

async fn add_manual_session(State(state): State<AppState>, Json(body): Json<Value>) -> Json<Value> {
    let name = body["name"].as_str().unwrap_or("").trim();
    let project_name = body["project_name"].as_str().unwrap_or("").trim();
    let project_name = if project_name.is_empty() { name } else { project_name };
    let seconds = body["seconds"].as_i64().unwrap_or(0).clamp(1, 86_400);
    if name.is_empty() || name.chars().count() > 80 || project_name.chars().count() > 80 {
        return Json(json!({"ok": false, "error": "Enter activity and project names up to 80 characters."}));
    }
    let now = Local::now();
    let start = now - ChronoDuration::seconds(seconds);
    let key = format!("manual:{}", name.to_lowercase());
    let db = state.db.lock().unwrap();
    let _ = db.execute(
        "INSERT INTO activity_sessions (exe_name, display_name, project_name, window_title, started_at, ended_at, day, active_seconds, focused_seconds) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?8)",
        params![key, name, project_name, "Offline activity", start.to_rfc3339(), now.to_rfc3339(), now.format("%Y-%m-%d").to_string(), seconds],
    );
    let day = now.format("%Y-%m-%d").to_string();
    let _ = db.execute(
        "INSERT INTO daily_app_stats (day, exe_name, active_seconds, focused_seconds) VALUES (?1, ?2, ?3, ?3) ON CONFLICT(day, exe_name) DO UPDATE SET active_seconds=active_seconds+excluded.active_seconds, focused_seconds=focused_seconds+excluded.focused_seconds",
        params![day, key, seconds],
    );
    Json(json!({"ok": true}))
}

async fn pause(State(state): State<AppState>, Json(body): Json<Value>) -> Json<Value> {
    let paused = body["paused"].as_bool().unwrap_or(false);
    if let Ok(mut live) = state.live.lock() {
        live.paused = paused;
        if paused {
            live.status = "paused".to_owned();
            live.is_active = false;
        }
    }
    Json(json!({ "ok": true, "paused": paused }))
}

async fn settings(State(state): State<AppState>, Json(body): Json<Value>) -> Json<Value> {
    let mut appearance_changed = false;
    let (theme, accent) = {
        let db = state.db.lock().unwrap();
        if let Some(object) = body.as_object() {
            for (key, value) in object {
                if key == "theme" || key == "accent" {
                    appearance_changed = true;
                }
                let text = value
                    .as_str()
                    .map(ToOwned::to_owned)
                    .unwrap_or_else(|| value.to_string());
                let _ = db.execute(
                    "INSERT INTO settings(key, value) VALUES (?1, ?2)
                     ON CONFLICT(key) DO UPDATE SET value=excluded.value",
                    params![key, text],
                );
            }
        }
        (
            setting_str(&db, "theme", "grove"),
            setting_str(&db, "accent", "#365c48"),
        )
    };
    if appearance_changed {
        let _ = state
            .proxy
            .send_event(UserEvent::ApplyAppearance { theme, accent });
    }
    Json(json!({ "ok": true }))
}

async fn insights(
    State(state): State<AppState>,
    Query(query): Query<HashMap<String, String>>,
) -> Json<Value> {
    let year_opt = query
        .get("year")
        .and_then(|v| v.parse::<i32>().ok())
        .filter(|y| (2000..=2100).contains(y));
    let days = query
        .get("days")
        .and_then(|v| v.parse::<i64>().ok())
        .unwrap_or(7)
        .clamp(1, 3650);
    let today = Local::now().date_naive();
    let (start, end) = if let Some(year) = year_opt {
        (format!("{year:04}-01-01"), format!("{year:04}-12-31"))
    } else {
        (
            (today - ChronoDuration::days(days - 1)).to_string(),
            today.to_string(),
        )
    };
    let db = state.db.lock().unwrap();
    let mut hourly = vec![0u64; 24];
    let mut weekdays = vec![0u64; 7];
    let mut app_seconds: HashMap<String, u64> = HashMap::new();
    let mut total_active = 0u64;
    let mut total_focused = 0u64;
    if let Ok(mut stmt) = db.prepare(
        "SELECT exe_name, active_seconds, focused_seconds, started_at, day
         FROM activity_sessions WHERE day>=?1 AND day<=?2",
    ) {
        if let Ok(rows) = stmt.query_map(params![start, end], |row| {
            Ok((
                row.get::<_, String>(0)?,
                (row.get::<_, i64>(1)? as u64),
                (row.get::<_, i64>(2)? as u64),
                row.get::<_, String>(3)?,
                row.get::<_, String>(4)?,
            ))
        }) {
            for row in rows.flatten() {
                let (exe, active, focused, time, day) = row;
                total_active += active;
                total_focused += focused;
                *app_seconds.entry(exe.clone()).or_default() += active;
                if let Some(hour) = time.get(11..13).and_then(|s| s.parse::<usize>().ok()) {
                    if hour < 24 {
                        hourly[hour] += active;
                    }
                }
                if let Ok(date) = NaiveDate::parse_from_str(&day, "%Y-%m-%d") {
                    weekdays[date.weekday().num_days_from_monday() as usize] += active;
                }
            }
        }
    }
    let peak_hour = hourly
        .iter()
        .enumerate()
        .max_by_key(|(_, seconds)| *seconds)
        .filter(|(_, seconds)| **seconds > 0)
        .map(|(hour, _)| hour);
    let peak_weekday = weekdays
        .iter()
        .enumerate()
        .max_by_key(|(_, seconds)| *seconds)
        .filter(|(_, seconds)| **seconds > 0)
        .map(|(day, _)| day);
    let summaries = app_summaries(&db);
    let apps = app_seconds
        .into_iter()
        .map(|(exe, seconds)| {
            let app = summaries.get(&exe.to_lowercase());
            json!({
                "exe_name": exe,
                "display_name": app.map(|a| a.display_name.clone()).unwrap_or_else(|| display_name_for_exe(&exe)),
                "color": app.map(|a| a.color.clone()).unwrap_or_else(|| "#3d7a52".to_owned()),
                "active_seconds": seconds
            })
        })
        .collect::<Vec<_>>();
    let focus_rate = if total_focused == 0 {
        0
    } else {
        (total_active.saturating_mul(100) / total_focused) as u64
    };
    let years = available_years(&db, today.year());
    Json(json!({
        "hourly_seconds": hourly,
        "weekday_seconds": weekdays,
        "apps": apps,
        "total_active_seconds": total_active,
        "focus_rate": focus_rate,
        "peak_hour": peak_hour,
        "peak_weekday": peak_weekday,
        "available_years": years,
        "current_year": today.year()
    }))
}







