# HabitMap

HabitMap is a small Windows desktop app for seeing where your time goes. It tracks the apps you choose, lets you time offline activities, and turns your activity into a day-by-day map.

## Download and run

You do **not** need Rust or developer tools to use HabitMap.

1. Open [the latest release](https://github.com/nicolas-fiore/HabitMap/releases/latest).
2. Download **HabitMap-windows-x64.zip**.
3. In File Explorer, right-click the ZIP and choose **Extract All**.
4. Open the extracted folder and double-click **HabitMap.exe**.

Keep `HabitMap.exe` and `HabitMap.ico` together in the extracted folder so the app window displays its icon. HabitMap does not need an installer; to remove the app, delete that folder.

### Windows requirements

- Windows 10 or 11, 64-bit.
- The Microsoft Edge WebView2 Runtime. It is already installed on most Windows PCs. If HabitMap says it is missing, install the [WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/).

The release is not code-signed, so Windows may show a SmartScreen warning. Download the package only from this repository’s Releases page. Release files are built from the tagged source by GitHub Actions; SHA-256 checksums are attached to each release.

## What it does

- Tracks time in the apps you add while they are in focus.
- Shows a live app timer, dims it when that app is not in focus, and switches to the app currently in focus.
- Lets you pause app tracking or pause and resume an offline activity such as reading, walking, or sports.
- Shows your time on a yearly map and in Insights.
- Exports sessions as CSV or JSON to a location you choose.
- Includes themes, accent colors, and app renaming.

HabitMap only tracks the apps you add. Tracking and activity history stay on your PC; there is no account or cloud sync. App data is stored at `%LOCALAPPDATA%\ActiveAppTracker\tracker.db`. The desktop window talks to a local service on your own PC (`127.0.0.1`); it is not a hosted service.

## Your data and uninstalling

Deleting the extracted app folder does not delete your history. Export your sessions from **Settings → Export activity** before removing the database. To erase local history, close HabitMap and delete `%LOCALAPPDATA%\ActiveAppTracker\tracker.db` (and any `tracker.db-shm` or `tracker.db-wal` files in that folder).

## Build from source

Building is only needed if you want to change HabitMap; the release ZIP is ready to run.

You need Rust, the Visual Studio C++ build tools, and the Windows SDK. Then, from the repository folder, run:

```powershell
cargo build --locked --release
```

The executable will be at `target\release\habitmap.exe`. Copy it to a folder beside `assets\static\HabitMap.ico` and name it `HabitMap.exe` to use the app icon.

## Releases

Pushing a version tag such as `v1.0.0` starts the Windows build and publishes an attached ZIP, executable, icon, and checksum file on GitHub Releases.
