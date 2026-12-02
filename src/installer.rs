use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};

use crate::anna_cli::{find_anna_executable, install_anna as cli_install_anna};
use crate::state::{app_data_dir, default_library_dir, APP_NAME, APP_VERSION};
use crate::zlib_cli::{find_zlib_executable, install_zlib as cli_install_zlib};
#[cfg(windows)]
use crate::zlib_cli::new_hidden_command;

#[cfg(windows)]
const ICON_ICO_BYTES: &[u8] = include_bytes!("../icons/icon.ico");

#[cfg(target_os = "linux")]
const ICON_PNG_BYTES: &[u8] = include_bytes!("../icons/128x128.png");

#[derive(Debug, Serialize)]
pub struct InstallStatus {
    pub os: String,
    pub current_executable: String,
    pub install_dir: String,
    pub installed_exe_exists: bool,
    pub desktop_shortcut_exists: bool,
    pub desktop_shortcut_path: String,
    pub default_library_dir: String,
}

#[derive(Debug, Serialize)]
pub struct InstallStep {
    pub step: String,
    pub ok: bool,
    pub detail: String,
}

#[derive(Debug, Serialize)]
pub struct InstallReport {
    pub ok: bool,
    pub steps: Vec<InstallStep>,
}

#[cfg(target_os = "linux")]
fn linux_bin_dir() -> PathBuf {
    dirs::executable_dir()
        .or_else(|| dirs::home_dir().map(|h| h.join(".local/bin")))
        .unwrap_or_else(app_data_dir)
}

#[cfg(target_os = "linux")]
fn linux_applications_dir() -> PathBuf {
    dirs::data_local_dir()
        .or_else(|| dirs::home_dir().map(|h| h.join(".local/share")))
        .unwrap_or_else(app_data_dir)
        .join("applications")
}

#[cfg(target_os = "linux")]
fn linux_icon_path() -> PathBuf {
    dirs::data_local_dir()
        .or_else(|| dirs::home_dir().map(|h| h.join(".local/share")))
        .unwrap_or_else(app_data_dir)
        .join("icons/hicolor/128x128/apps/fazelib.png")
}

#[cfg(target_os = "linux")]
fn linux_desktop_entry_content(exec_path: &Path, icon_value: &str) -> String {
    let raw_exec = exec_path.to_string_lossy();
    let escaped_exec = if raw_exec.contains(char::is_whitespace) || raw_exec.contains('"') {
        format!("\"{}\"", raw_exec.replace('\\', "\\\\").replace('"', "\\\""))
    } else {
        raw_exec.to_string()
    };

    format!(
        "[Desktop Entry]\n\
         Type=Application\n\
         Version=1.0\n\
         Name={APP_NAME}\n\
         GenericName=E-Book Library & Reader\n\
         Comment={APP_NAME} v{APP_VERSION} - Cozy Z-Library, Anna's Archive & E-Book Reader\n\
         Exec={escaped_exec}\n\
         Icon={icon_value}\n\
         Terminal=false\n\
         Categories=Office;Literature;Viewer;\n\
         Keywords=ebook;epub;pdf;library;reader;zlib;annas-archive;\n\
         StartupWMClass=fazelib\n\
         StartupNotify=true\n"
    )
}

#[cfg(target_os = "linux")]
fn atomic_copy_executable(src: &Path, dst: &Path) -> Result<(), String> {
    use std::os::unix::fs::PermissionsExt;

    if let Some(parent) = dst.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let tmp = dst.with_extension("tmp-install");
    let _ = fs::remove_file(&tmp);
    fs::copy(src, &tmp).map_err(|e| e.to_string())?;
    fs::set_permissions(&tmp, fs::Permissions::from_mode(0o755)).map_err(|e| e.to_string())?;
    fs::rename(&tmp, dst).map_err(|e| {
        let _ = fs::remove_file(&tmp);
        e.to_string()
    })
}

#[cfg(target_os = "linux")]
fn write_desktop_entry(path: &Path, content: &str, executable: bool) -> Result<(), String> {
    use std::os::unix::fs::PermissionsExt;

    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    fs::write(path, content).map_err(|e| e.to_string())?;
    let mode = if executable { 0o755 } else { 0o644 };
    fs::set_permissions(path, fs::Permissions::from_mode(mode)).map_err(|e| e.to_string())?;
    Ok(())
}

pub fn desktop_shortcut_path() -> PathBuf {
    #[cfg(target_os = "linux")]
    {
        return linux_applications_dir().join("fazelib.desktop");
    }

    #[cfg(not(target_os = "linux"))]
    {
        let desktop = dirs::desktop_dir()
            .or_else(|| dirs::home_dir().map(|h| h.join("Desktop")))
            .unwrap_or_else(|| PathBuf::from("."));

        #[cfg(windows)]
        {
            desktop.join(format!("{APP_NAME}.lnk"))
        }
        #[cfg(target_os = "macos")]
        {
            desktop.join(format!("{APP_NAME}.app"))
        }
        #[cfg(all(not(windows), not(target_os = "macos")))]
        {
            desktop.join(APP_NAME)
        }
    }
}

pub fn get_install_status() -> InstallStatus {
    #[cfg(target_os = "linux")]
    let (install_dir, installed_exe_exists) = {
        let bin_dir = linux_bin_dir();
        let user_bin = bin_dir.join("fazelib");
        let sys_installed = Path::new("/usr/bin/fazelib").is_file()
            || Path::new("/usr/local/bin/fazelib").is_file();
        (bin_dir, user_bin.is_file() || sys_installed)
    };

    #[cfg(not(target_os = "linux"))]
    let (install_dir, installed_exe_exists) = {
        let dir = app_data_dir();
        #[cfg(windows)]
        let installed_bin = dir.join(format!("{APP_NAME}.exe"));
        #[cfg(not(windows))]
        let installed_bin = dir.join(APP_NAME);
        (dir, installed_bin.is_file())
    };

    let desk = desktop_shortcut_path();
    #[cfg(target_os = "linux")]
    let shortcut_exists = desk.exists()
        || Path::new("/usr/share/applications/fazelib.desktop").exists()
        || Path::new("/usr/share/applications/Fazelib.desktop").exists();
    #[cfg(not(target_os = "linux"))]
    let shortcut_exists = desk.exists();

    let current_exe = std::env::var_os("APPIMAGE")
        .map(PathBuf::from)
        .or_else(|| std::env::current_exe().ok())
        .map(|p| p.to_string_lossy().to_string())
        .unwrap_or_default();

    InstallStatus {
        os: std::env::consts::OS.to_string(),
        current_executable: current_exe,
        install_dir: install_dir.to_string_lossy().to_string(),
        installed_exe_exists,
        desktop_shortcut_exists: shortcut_exists,
        desktop_shortcut_path: desk.to_string_lossy().to_string(),
        default_library_dir: default_library_dir().to_string_lossy().to_string(),
    }
}

#[cfg(windows)]
fn create_windows_shortcut(
    shortcut_path: &Path,
    target_path: &Path,
    icon_path: &Path,
    working_dir: &Path,
) -> Result<(), String> {
    if let Some(parent) = shortcut_path.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let esc = |p: &Path| p.to_string_lossy().replace('\'', "''");
    let ps_script = format!(
        "$WshShell = New-Object -ComObject WScript.Shell; \
         $Shortcut = $WshShell.CreateShortcut('{}'); \
         $Shortcut.TargetPath = '{}'; \
         $Shortcut.WorkingDirectory = '{}'; \
         $Shortcut.Description = '{} v{} - Cozy Z-Library & E-Book Reader'; \
         if (Test-Path '{}') {{ $Shortcut.IconLocation = '{},0' }}; \
         $Shortcut.Save()",
        esc(shortcut_path),
        esc(target_path),
        esc(working_dir),
        APP_NAME,
        APP_VERSION,
        esc(icon_path),
        esc(icon_path)
    );
    let out = new_hidden_command("powershell")
        .args(["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", &ps_script])
        .output()
        .map_err(|e| e.to_string())?;
    if out.status.success() {
        Ok(())
    } else {
        Err(String::from_utf8_lossy(&out.stderr).trim().to_string())
    }
}

pub fn install_all(install_zlib: bool, create_shortcut: bool) -> InstallReport {
    let mut steps = Vec::new();
    let install_dir = app_data_dir();
    let _ = fs::create_dir_all(&install_dir);

    let lib_dir = default_library_dir();
    match fs::create_dir_all(&lib_dir) {
        Ok(_) => steps.push(InstallStep {
            step: "library_folder".to_string(),
            ok: true,
            detail: lib_dir.to_string_lossy().to_string(),
        }),
        Err(e) => steps.push(InstallStep {
            step: "library_folder".to_string(),
            ok: false,
            detail: e.to_string(),
        }),
    }

    #[cfg(windows)]
    {
        let icon_path = install_dir.join("fazelib.ico");
        let _ = fs::write(&icon_path, ICON_ICO_BYTES);

        let target_exe = install_dir.join(format!("{APP_NAME}.exe"));
        match std::env::current_exe() {
            Ok(cur) => {
                if cur != target_exe {
                    match fs::copy(&cur, &target_exe) {
                        Ok(_) => steps.push(InstallStep {
                            step: "copy_exe".to_string(),
                            ok: true,
                            detail: target_exe.to_string_lossy().to_string(),
                        }),
                        Err(e) => steps.push(InstallStep {
                            step: "copy_exe".to_string(),
                            ok: false,
                            detail: e.to_string(),
                        }),
                    }
                } else {
                    steps.push(InstallStep {
                        step: "copy_exe".to_string(),
                        ok: true,
                        detail: format!("Already running from {}", target_exe.display()),
                    });
                }
            }
            Err(e) => steps.push(InstallStep {
                step: "copy_exe".to_string(),
                ok: false,
                detail: e.to_string(),
            }),
        }

        if create_shortcut {
            let shortcut_target = if target_exe.is_file() {
                target_exe.clone()
            } else {
                std::env::current_exe().unwrap_or(target_exe.clone())
            };
            let desk = desktop_shortcut_path();
            match create_windows_shortcut(&desk, &shortcut_target, &icon_path, &install_dir) {
                Ok(_) => steps.push(InstallStep {
                    step: "desktop_shortcut".to_string(),
                    ok: true,
                    detail: desk.to_string_lossy().to_string(),
                }),
                Err(e) => steps.push(InstallStep {
                    step: "desktop_shortcut".to_string(),
                    ok: false,
                    detail: e,
                }),
            }

            if let Some(roaming) = dirs::config_dir() {
                let start_lnk = roaming
                    .join("Microsoft\\Windows\\Start Menu\\Programs")
                    .join(format!("{APP_NAME}.lnk"));
                match create_windows_shortcut(&start_lnk, &shortcut_target, &icon_path, &install_dir) {
                    Ok(_) => steps.push(InstallStep {
                        step: "start_menu_shortcut".to_string(),
                        ok: true,
                        detail: start_lnk.to_string_lossy().to_string(),
                    }),
                    Err(e) => steps.push(InstallStep {
                        step: "start_menu_shortcut".to_string(),
                        ok: false,
                        detail: e,
                    }),
                }
            }
        }
    }

    #[cfg(target_os = "macos")]
    {
        if create_shortcut {
            if let Ok(cur) = std::env::current_exe() {
                // If running inside Fazelib.app/Contents/MacOS/fazelib, link the .app bundle
                let source = cur
                    .ancestors()
                    .find(|p| p.extension().and_then(|e| e.to_str()) == Some("app"))
                    .map(|p| p.to_path_buf())
                    .unwrap_or(cur);
                let desk = desktop_shortcut_path();
                let _ = fs::remove_file(&desk);
                match std::os::unix::fs::symlink(&source, &desk) {
                    Ok(_) => steps.push(InstallStep {
                        step: "desktop_shortcut".to_string(),
                        ok: true,
                        detail: desk.to_string_lossy().to_string(),
                    }),
                    Err(e) => steps.push(InstallStep {
                        step: "desktop_shortcut".to_string(),
                        ok: false,
                        detail: e.to_string(),
                    }),
                }
            }
        }
    }

    #[cfg(target_os = "linux")]
    {
        let bin_dir = linux_bin_dir();
        let target_bin = bin_dir.join("fazelib");
        let appimage_path = std::env::var_os("APPIMAGE").map(PathBuf::from);
        let current_src = appimage_path.clone().or_else(|| std::env::current_exe().ok());

        let launch_target = match current_src {
            Some(ref cur) => {
                let is_system_install = cur.starts_with("/usr/bin")
                    || cur.starts_with("/usr/local/bin")
                    || cur.starts_with("/opt/");
                if appimage_path.is_some() {
                    steps.push(InstallStep {
                        step: "copy_exe".to_string(),
                        ok: true,
                        detail: format!("Using AppImage at {}", cur.display()),
                    });
                    cur.clone()
                } else if is_system_install {
                    steps.push(InstallStep {
                        step: "copy_exe".to_string(),
                        ok: true,
                        detail: format!("Installed system-wide at {}", cur.display()),
                    });
                    cur.clone()
                } else if cur == &target_bin {
                    steps.push(InstallStep {
                        step: "copy_exe".to_string(),
                        ok: true,
                        detail: format!("Already running from {}", target_bin.display()),
                    });
                    target_bin.clone()
                } else {
                    match atomic_copy_executable(cur, &target_bin) {
                        Ok(_) => {
                            steps.push(InstallStep {
                                step: "copy_exe".to_string(),
                                ok: true,
                                detail: target_bin.to_string_lossy().to_string(),
                            });
                            target_bin.clone()
                        }
                        Err(e) => {
                            steps.push(InstallStep {
                                step: "copy_exe".to_string(),
                                ok: false,
                                detail: e,
                            });
                            cur.clone()
                        }
                    }
                }
            }
            None => {
                steps.push(InstallStep {
                    step: "copy_exe".to_string(),
                    ok: false,
                    detail: "Unable to determine current executable path".to_string(),
                });
                target_bin.clone()
            }
        };

        let icon_path = linux_icon_path();
        let icon_value = if let Some(parent) = icon_path.parent() {
            if fs::create_dir_all(parent).is_ok() && fs::write(&icon_path, ICON_PNG_BYTES).is_ok() {
                "fazelib".to_string()
            } else {
                "accessories-dictionary".to_string()
            }
        } else {
            "accessories-dictionary".to_string()
        };

        if create_shortcut {
            let entry_content = linux_desktop_entry_content(&launch_target, &icon_value);
            let app_entry = desktop_shortcut_path();
            match write_desktop_entry(&app_entry, &entry_content, false) {
                Ok(_) => steps.push(InstallStep {
                    step: "desktop_entry".to_string(),
                    ok: true,
                    detail: app_entry.to_string_lossy().to_string(),
                }),
                Err(e) => steps.push(InstallStep {
                    step: "desktop_entry".to_string(),
                    ok: false,
                    detail: e,
                }),
            }

            if let Some(desktop_dir) = dirs::desktop_dir().filter(|d| d.is_dir()) {
                let desk_entry = desktop_dir.join("fazelib.desktop");
                match write_desktop_entry(&desk_entry, &entry_content, true) {
                    Ok(_) => steps.push(InstallStep {
                        step: "desktop_shortcut".to_string(),
                        ok: true,
                        detail: desk_entry.to_string_lossy().to_string(),
                    }),
                    Err(e) => steps.push(InstallStep {
                        step: "desktop_shortcut".to_string(),
                        ok: false,
                        detail: e,
                    }),
                }
            }

            if let Ok(update_db) = which::which("update-desktop-database") {
                if let Some(apps_dir) = app_entry.parent() {
                    let _ = std::process::Command::new(update_db).arg(apps_dir).output();
                }
            }
        }
    }

    if install_zlib {
        if let Some(exe) = find_zlib_executable() {
            steps.push(InstallStep {
                step: "zlib_cli".to_string(),
                ok: true,
                detail: format!("Already installed at {}", exe.display()),
            });
        } else {
            let res = cli_install_zlib();
            steps.push(InstallStep {
                step: "zlib_cli".to_string(),
                ok: res.ok,
                detail: if !res.stdout.is_empty() {
                    res.stdout
                } else {
                    res.stderr
                },
            });
        }

        if let Some(exe) = find_anna_executable() {
            steps.push(InstallStep {
                step: "anna_cli".to_string(),
                ok: true,
                detail: format!("Already installed at {}", exe.display()),
            });
        } else {
            let res = cli_install_anna();
            steps.push(InstallStep {
                step: "anna_cli".to_string(),
                ok: res.ok,
                detail: if !res.stdout.is_empty() {
                    res.stdout
                } else {
                    res.stderr
                },
            });
        }
    }

    let ok = steps.iter().all(|s| s.ok);
    InstallReport { ok, steps }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_install_status_reports_os() {
        let status = get_install_status();
        assert_eq!(status.os, std::env::consts::OS);
        assert!(!status.install_dir.is_empty());
        assert!(!status.desktop_shortcut_path.is_empty());
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn test_linux_desktop_entry_formatting() {
        let content = linux_desktop_entry_content(Path::new("/home/user/.local/bin/fazelib"), "fazelib");
        assert!(content.contains("[Desktop Entry]"));
        assert!(content.contains("Exec=/home/user/.local/bin/fazelib"));
        assert!(content.contains("Icon=fazelib"));
        assert!(content.contains("StartupWMClass=fazelib"));

        let spaced = linux_desktop_entry_content(Path::new("/home/my user/Fazelib.AppImage"), "fazelib");
        assert!(spaced.contains("Exec=\"/home/my user/Fazelib.AppImage\""));
    }

    #[test]
    #[ignore = "mutates host desktop shortcuts and installs external CLIs"]
    fn test_install_status_and_shortcut() {
        let report = install_all(true, true);
        println!("{}", serde_json::to_string_pretty(&report).unwrap());
        assert!(report.ok, "install_all failed: {:?}", report.steps);
    }
}
