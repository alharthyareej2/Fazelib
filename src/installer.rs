use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};

use crate::anna_cli::{find_anna_executable, install_anna as cli_install_anna};
use crate::state::{app_data_dir, default_library_dir, APP_NAME, APP_VERSION};
use crate::zlib_cli::{find_zlib_executable, install_zlib as cli_install_zlib, new_hidden_command};

#[cfg(windows)]
const ICON_ICO_BYTES: &[u8] = include_bytes!("../icons/icon.ico");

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

pub fn desktop_shortcut_path() -> PathBuf {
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

pub fn get_install_status() -> InstallStatus {
    let install_dir = app_data_dir();
    #[cfg(windows)]
    let installed_bin = install_dir.join(format!("{APP_NAME}.exe"));
    #[cfg(not(windows))]
    let installed_bin = install_dir.join(APP_NAME);

    let desk = desktop_shortcut_path();
    let current_exe = std::env::current_exe()
        .map(|p| p.to_string_lossy().to_string())
        .unwrap_or_default();

    InstallStatus {
        os: std::env::consts::OS.to_string(),
        current_executable: current_exe,
        install_dir: install_dir.to_string_lossy().to_string(),
        installed_exe_exists: installed_bin.is_file(),
        desktop_shortcut_exists: desk.exists(),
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
    fn test_install_status_and_shortcut() {
        let report = install_all(true, true);
        println!("{}", serde_json::to_string_pretty(&report).unwrap());
        assert!(report.ok, "install_all failed: {:?}", report.steps);
    }
}
