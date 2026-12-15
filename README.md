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
- Lets you pause app tracking or pause and resume an offline activity such as reading, walking, or sports.
- Shows your time on a yearly map (sortable by calendar year) and in Insights.
- Includes a daily ruled notebook for any day on the map, with one-click Markdown export.
- Exports sessions and notebook notes as CSV, JSON, or Markdown to a location you choose.
- Includes themes, accent colors (including the window title bar, logo frame, and scrollbars), and app renaming.

### More views

| Trackers & Activity Timer (Paper theme) | Insights & Patterns (Night theme) |
| --- | --- |
| ![Trackers and Activity Timer in Paper theme](assets/screenshots/trackers-paper.png) | ![Insights view in Night theme](assets/screenshots/insights-night.png) |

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
