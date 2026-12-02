<div align="center">

# FAZELIB `v1.0`

**Your cozy, editorial e-book sanctuary — search, grab, organize, and read without ever touching a terminal.**

Built in **Rust + Tauri v2** for **Windows**, **macOS**, and **Linux**, Fazelib brings together dual-library search (**Z-Library** + **Anna's Archive**), a built-in CLI companion, drag-and-drop shelf management, and a distraction-free e-book reader in one lightweight portable app.

![Rust](https://img.shields.io/badge/Rust-Tauri%20v2-orange?logo=rust)
![Platforms](https://img.shields.io/badge/Platforms-Windows%20%7C%20macOS%20%7C%20Linux-blue)
![License](https://img.shields.io/badge/License-MIT-green)

</div>

---

## Screenshots

### Dual-Library Catalog (`Z-Library` + `Anna's Archive`)
Search both libraries at once with book covers, clear source badges, persistent **Preferred Languages**, and live filters.

![Fazelib Catalog](docs/screenshots/catalog.png)

### Streamlined Built-in Reader
Read **EPUB, PDF, MOBI, AZW3, FB2, and CBZ** books straight inside Fazelib—with Warm Paper, Cozy Dark, and Crisp Light themes, adjustable font sizes, Table of Contents, and responsive resizing.

![Fazelib Reader](docs/screenshots/reader.png)

### Cozy Personal Library & One-Click Setup
Automatic cover extraction for local & downloaded books, drag-and-drop import, clickable book cards, and one-click installer + Desktop shortcut creation.

| Library Shelf | Setup & Attributions |
| :---: | :---: |
| ![Fazelib Library](docs/screenshots/library.png) | ![Fazelib Setup](docs/screenshots/setup.png) |

---

## What Makes Fazelib Fun & Cozy

- **Dual-Source Catalog Search:** Every search queries **[heartleo/zlib](https://github.com/heartleo/zlib)** and **[meurz/annas-archive-cli](https://github.com/meurz/annas-archive-cli)** in parallel. Results appear together with crisp book covers and clear **`Z-LIBRARY`** / **`ANNA'S ARCHIVE`** badges—or filter to a single source anytime.
- **Persistent Preferred Languages & Live Filters:** Pin your favorite reading languages (`English`, `Greek`, `Spanish`, `French`, `German`, `Italian`, `Russian`, `Chinese`, `Japanese`, `Portuguese`, `Arabic`, or custom) and filter by format, year, or sort order—changing any filter automatically refreshes your active search.
- **Smart Anna's Archive Downloads:** Anna's Archive can take a moment, so Fazelib downloads in the background with a live spinner, automatically falls back across free mirrors (`anna links` + `--source`), notifies you inside the app when your book lands, and repairs missing/truncated file extensions using magic-byte detection (`%PDF-`, EPUB/ZIP, `BOOKMOBI`).
- **Cozy Library Shelf:**
  - Automatically extracts and caches cover art from your local EPUBs and downloaded books.
  - **Drag & drop** `.epub`, `.pdf`, `.mobi`, `.azw3`, `.fb2`, or `.cbz` files straight onto the Library to add them.
  - Click anywhere on a book card to jump right back into your last reading position.
- **Streamlined Reader (powered by `foliate-js`):**
  - Supports **EPUB, PDF, MOBI, AZW3, FB2, and CBZ**.
  - **Cozy Dark**, **Warm Paper**, and **Crisp Light** themes, `A-` / `A+` font sizing, **Paginated** or **Scrolled** flow, Table of Contents drawer, keyboard `←` / `→` navigation, and proportional window resizing.
- **Built-in `zlib` & `anna` Terminal:** Prefer running a quick command (`zlib doctor`, `zlib profile`, `zlib config`, `anna doctor`)? Run it right inside Fazelib's **Terminal** tab with one-click presets.
- **Portable + One-Click Desktop Installer:** Run `Fazelib-v1.0-windows-portable.exe` portably from anywhere, or click **Install & Create Desktop Shortcut** in **Setup** (or run `--install`) to install locally, install `zlib` & `anna` CLIs, and create Desktop & Start Menu shortcuts.

---

## Quick Start

### 1. Download Fazelib
Grab the latest **`v1.0`** build from [Releases](https://github.com/kopykatA/Fazelib/releases/tag/v1.0):
- **Windows:** `Fazelib-v1.0-windows-portable.exe` (or `Fazelib-v1.0-windows-setup.exe`)
- **macOS:** `Fazelib-v1.0-aarch64-apple-darwin.dmg` (Apple Silicon) or `Fazelib-v1.0-x86_64-apple-darwin.dmg` (Intel)
- **Linux:** `Fazelib-v1.0-linux-x86_64` (portable binary), `.AppImage`, `.deb`, `.rpm`, or build locally via `packaging/arch/PKGBUILD` on Arch/CachyOS

### 2. Install the CLI Engines (or click **Install** inside Fazelib's Setup tab)

**Windows (PowerShell):**
```powershell
# Z-Library CLI
winget install --id heartleo.zlib --exact

# Anna's Archive CLI
$env:ANNA_VERSION='v0.2.0rc5'; $raw=(Invoke-WebRequest -UseBasicParsing https://github.com/meurz/annas-archive-cli/releases/download/v0.2.0rc5/install.ps1).Content; & ([scriptblock]::Create([System.Text.Encoding]::UTF8.GetString($raw)))
```

**macOS (Terminal):**
```sh
# Z-Library CLI
brew install heartleo/tap/zlib-cli

# Anna's Archive CLI
curl -fsSL https://github.com/meurz/annas-archive-cli/releases/download/v0.2.0rc5/install.sh | ANNA_VERSION=v0.2.0rc5 sh
```

**Linux (Shell):**
```sh
# Z-Library CLI (installs into ~/.local/bin without sudo)
mkdir -p "$HOME/.local/bin"
curl -fsSL https://raw.githubusercontent.com/heartleo/zlib/main/install.sh | ZLIB_INSTALL_DIR="$HOME/.local/bin" sh

# Anna's Archive CLI (installs into ~/.local/bin; on glibc >= 2.41 distros like Arch/CachyOS, Fazelib falls back to the pure-Python wheel automatically)
curl -fsSL https://github.com/meurz/annas-archive-cli/releases/download/v0.2.0rc5/install.sh | ANNA_VERSION=v0.2.0rc5 sh
# Or install the wheel directly:
pipx install https://github.com/meurz/annas-archive-cli/releases/download/v0.2.0rc5/annas_archive_cli-0.2.0rc5-py3-none-any.whl
```

### 3. Sign in to Z-Library (Optional—Anna's Archive works with no account!)
Click the status pill in the top-right corner → **Run `zlib doctor`** → pick a working mirror → sign in with your Z-Library account.

---

## Building from Source

Requires [Rust](https://rustup.rs/) (and platform WebView deps for Tauri v2):

- **Arch / CachyOS:** `sudo pacman -S webkit2gtk-4.1 gtk3 libsoup3 pkgconf xdg-utils`
- **Debian / Ubuntu:** `sudo apt install libwebkit2gtk-4.1-dev libgtk-3-dev libsoup-3.0-dev librsvg2-dev patchelf libssl-dev xdg-utils`
- **Fedora:** `sudo dnf install webkit2gtk4.1-devel gtk3-devel libsoup3-devel librsvg2-devel openssl-devel xdg-utils`

```sh
git clone https://github.com/kopykatA/Fazelib.git
cd Fazelib
cargo build --release
```

- Portable binary output: `target/release/fazelib.exe` (Windows) / `target/release/fazelib` (macOS & Linux)
- One-click user install on Linux (binary + XDG `.desktop` launcher + icon + `zlib`/`anna` CLIs):
  ```sh
  ./target/release/fazelib --install --no-ui
  ```
- Arch / CachyOS package: `cd packaging/arch && makepkg -si`
- Full installers / `.dmg` / `.app` / `.AppImage` / `.deb` / `.rpm`: `cargo tauri build` (automated for Windows, macOS & Linux in [`.github/workflows/release.yml`](.github/workflows/release.yml))

---

## Open-Source Credits & Licenses

Fazelib `v1.0` is MIT-licensed and stands on the shoulders of these fantastic open-source projects:

| Project | License | Role in Fazelib |
| --- | --- | --- |
| **[heartleo/zlib](https://github.com/heartleo/zlib)** | MIT | Z-Library search, download, `doctor`, profile/quota, and Kindle delivery |
| **[meurz/annas-archive-cli](https://github.com/meurz/annas-archive-cli)** | MIT | Anna's Archive search, mirror link inspection (`anna links`), and downloads |
| **[johnfactotum/foliate-js](https://github.com/johnfactotum/foliate-js)** | MIT | Lightweight e-book rendering engine (EPUB, MOBI, AZW3, FB2, CBZ, PDF) |
| **[readest/readest](https://github.com/readest/readest)** | AGPL-3.0 | Inspiration for the streamlined reader UX & `foliate-js` integration |
| **[mozilla/pdf.js](https://github.com/mozilla/pdf.js)** | Apache-2.0 | PDF rendering bundled inside `foliate-js` |
| **[Tauri](https://github.com/tauri-apps/tauri)** | MIT / Apache-2.0 | Cross-platform Rust desktop shell (WebView2 / WKWebView) |
| **`tiny_http`**, **`rfd`**, **`serde`**, **`include_dir`**, **`dirs`**, **`which`** | MIT / Apache-2.0 | Embedded HTTP server, native file dialogs, JSON, and OS helpers |

See [CREDITS.md](CREDITS.md) and [LICENSE](LICENSE) for full details.
