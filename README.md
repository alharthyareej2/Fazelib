# Fazelib v1.0

A cozy, editorial desktop library, Z-Library CLI companion, and streamlined e-book reader built in **Rust (Tauri v2)** for **Windows** and **macOS**.

## Features

- **Library & Built-in E-Book Reader**: Read **EPUB, PDF, MOBI, AZW3, FB2, and CBZ** books straight inside the app via `foliate-js` with Table of Contents, Cozy Dark / Warm Paper / Crisp Light themes, adjustable font size, paginated/scrolled modes, and saved reading progress.
- **Dual-Library Catalog**: Search **Z-Library** (`heartleo/zlib`) and **Anna's Archive** (`meurz/annas-archive-cli`) simultaneously with format, language, year, and sort filters; clearly labeled source badges; and background Anna's Archive downloads with in-app notifications when ready.
- **Drag-and-Drop Library**: Drop `.epub`, `.pdf`, `.mobi`, `.azw3`, `.fb2`, or `.cbz` files straight onto the Library view to add them, and click anywhere on a book card to read.
- **Built-in `heartleo/zlib` Terminal**: Run `zlib doctor`, `zlib login`, `zlib profile`, `zlib config`, `zlib meta`, or install `zlib` directly from the UI.
- **Portable + One-Click Installer**: Run `Fazelib.exe` portably from anywhere, or click **Install & Create Desktop Shortcut** in Setup (or run `Fazelib.exe --install`) to install locally, ensure `heartleo.zlib` is installed, and create Desktop & Start Menu shortcuts.

## Installing `zlib` CLI

- **Windows**: `winget install --id heartleo.zlib --exact`
- **macOS**: `brew install heartleo/tap/zlib-cli`

## Building from Source

```sh
cargo build --release
```

On Windows, the single portable binary is output to `target/release/fazelib.exe`.
For full platform bundles (`.exe` / `.dmg` / `.app`), use `cargo tauri build` or the included GitHub Actions workflow in `.github/workflows/release.yml`.

## Credits

See [CREDITS.md](CREDITS.md) for full open-source attributions and licenses.
