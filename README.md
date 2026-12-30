# HabitMap

HabitMap is a small Windows desktop app for seeing where your time goes. It tracks the apps you choose, lets you time offline activities, and turns your activity into a day-by-day map.

![HabitMap Today view in Grove theme](assets/screenshots/today-grove.png)

## Download and run

You do **not** need Rust, an installer, or any extra files to use HabitMap.

1. Download **[HabitMap.exe](https://github.com/nicolas-fiore/HabitMap/releases/latest/download/HabitMap.exe)** (or open [the latest release](https://github.com/nicolas-fiore/HabitMap/releases/latest) and click **HabitMap.exe**).
2. Double-click **HabitMap.exe** to open it.

To remove the app, simply delete `HabitMap.exe`.

### Windows requirements

- Windows 10 or 11, 64-bit.
- The Microsoft Edge WebView2 Runtime. It is already installed on most Windows PCs. If HabitMap says it is missing, install the [WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/).

The release is not code-signed, so Windows may show a SmartScreen warning (`More info → Run anyway`). Download `HabitMap.exe` only from this repository’s Releases page; each release is built from tagged source by GitHub Actions and includes its SHA-256 checksum in the release notes.

## What it does

- Tracks time in the apps you add while they are in focus.
- Shows a live app timer, dims it when that app is not in focus, and switches to the app currently in focus.
- Gives app and offline activity timers matching **Pause**, **Resume**, and **Finish activity** controls. A finished app stays in your tracker list and can be started again.
- Lets you log time you already spent by entering an activity, a project, and hours or minutes. You can group several activities under one project. Logged time appears in activity history, Insights, and exports.
- Shows each project in the sidebar with its total logged time. Removing a project’s final session clears it from the list.
- Adds boxed **−10** and **+10** second controls to both app and activity timers. App adjustments are saved to the log immediately, and activity adjustments are saved when you finish.
- Shows your time on a yearly map (sortable by calendar year, dynamically scaled to your totals) and in Insights.
- Filters the map by logged project using the dropdown beside the year. **All activity** is last, and deleting a project’s final session removes it from the list.
- Lets you set each project’s map color in **Settings → Project colors**. The all-activity map keeps your usual heatmap palette.
- Shows every recorded day in **Insights → Session log**, grouped by day dividers with search, inline rename, and per-day cleanup.
- Includes a minimalist quarterly notebook (`Q1`–`Q4` split into week date ranges) for any day on the map, with one-click Markdown export per note or week.
- Exports sessions and notebook notes as CSV, JSON, or Markdown to a location you choose.
- Includes 10 light & dark themes (**Grove**, **Paper**, **Dusk**, **Night garden**, **Matcha**, **Terracotta**, **Ocean mist**, **Rose parchment**, **Espresso**, **Midnight slate**), custom accent colors (synced to the Windows title bar, logo frame, and scrollbars), and 12 heatmap color schemes plus a custom 4-stop palette builder.

### More views

| Trackers & Activity Timer (Paper) | Insights & Multi-Day Log (Midnight slate) |
| --- | --- |
| ![Trackers and Activity Timer in Paper theme](assets/screenshots/trackers-paper.png) | ![Insights and Session Log in Midnight slate theme](assets/screenshots/insights-night.png) |

| Quarterly Notebook (Espresso) | |
| --- | --- |
| ![Quarterly Notebook in Espresso theme](assets/screenshots/notebook-espresso.png) | |

HabitMap only tracks the apps you add. Tracking and activity history stay on your PC; there is no account or cloud sync. App data is stored at `%LOCALAPPDATA%\ActiveAppTracker\tracker.db`. The desktop window talks to a local service on your own PC (`127.0.0.1`); it is not a hosted service.

## Your data and uninstalling

Deleting `HabitMap.exe` does not delete your history. Export your sessions from **Settings → Export activity** before removing the database. To erase local history, close HabitMap and delete `%LOCALAPPDATA%\ActiveAppTracker\tracker.db` (and any `tracker.db-shm` or `tracker.db-wal` files in that folder).

## Build from source

Building is only needed if you want to change HabitMap; the release executable is ready to run.

You need Rust, the Visual Studio C++ build tools, and the Windows SDK. Then, from the repository folder, run:

```powershell
cargo build --locked --release
```

The standalone executable (with the app icon embedded) will be at `target\release\habitmap.exe`.

## Releases

Pushing a version tag such as `v1.0.1` builds the standalone Windows executable and publishes `HabitMap.exe` on GitHub Releases.
