use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

pub const APP_NAME: &str = "Fazelib";
pub const APP_VERSION: &str = "1.0";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReaderPrefs {
    pub theme: String,
    pub font_size: u32,
    pub flow: String,
}

impl Default for ReaderPrefs {
    fn default() -> Self {
        Self {
            theme: "cozy-dark".to_string(),
            font_size: 18,
            flow: "paginated".to_string(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct BookProgress {
    pub cfi: String,
    pub fraction: f64,
    pub title: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AppStateData {
    pub library_dir: String,
    pub reader: ReaderPrefs,
    #[serde(default)]
    pub preferred_languages: Vec<String>,
    pub progress: HashMap<String, BookProgress>,
}

impl Default for AppStateData {
    fn default() -> Self {
        let lib_dir = default_library_dir();
        let _ = fs::create_dir_all(&lib_dir);
        Self {
            library_dir: lib_dir.to_string_lossy().to_string(),
            reader: ReaderPrefs::default(),
            preferred_languages: Vec::new(),
            progress: HashMap::new(),
        }
    }
}

pub fn app_data_dir() -> PathBuf {
    dirs::data_local_dir()
        .unwrap_or_else(|| PathBuf::from("."))
        .join(APP_NAME)
}

pub fn default_library_dir() -> PathBuf {
    dirs::document_dir()
        .or_else(dirs::home_dir)
        .unwrap_or_else(|| PathBuf::from("."))
        .join("Fazelib Library")
}

pub struct StateManager {
    state_file: PathBuf,
    data: Mutex<AppStateData>,
}

impl StateManager {
    pub fn new() -> Self {
        let dir = app_data_dir();
        let _ = fs::create_dir_all(&dir);
        let state_file = dir.join("state.json");
        let data = Self::load(&state_file);
        Self {
            state_file,
            data: Mutex::new(data),
        }
    }

    fn load(path: &Path) -> AppStateData {
        if let Ok(raw) = fs::read_to_string(path) {
            if let Ok(parsed) = serde_json::from_str::<AppStateData>(&raw) {
                let _ = fs::create_dir_all(&parsed.library_dir);
                return parsed;
            }
        }
        AppStateData::default()
    }

    fn save_locked(path: &Path, data: &AppStateData) {
        if let Ok(json) = serde_json::to_string_pretty(data) {
            let _ = fs::write(path, json);
        }
    }

    pub fn get(&self) -> AppStateData {
        self.data.lock().unwrap().clone()
    }

    pub fn get_library_dir(&self) -> PathBuf {
        let guard = self.data.lock().unwrap();
        let p = PathBuf::from(&guard.library_dir);
        let _ = fs::create_dir_all(&p);
        p
    }

    pub fn set_library_dir(&self, new_dir: &str) -> PathBuf {
        let p = PathBuf::from(new_dir);
        let _ = fs::create_dir_all(&p);
        let mut guard = self.data.lock().unwrap();
        guard.library_dir = p.to_string_lossy().to_string();
        Self::save_locked(&self.state_file, &guard);
        p
    }

    pub fn update_reader(&self, patch: serde_json::Value) -> ReaderPrefs {
        let mut guard = self.data.lock().unwrap();
        if let Some(theme) = patch.get("theme").and_then(|v| v.as_str()) {
            guard.reader.theme = theme.to_string();
        }
        if let Some(fs) = patch.get("fontSize").and_then(|v| v.as_u64()) {
            guard.reader.font_size = fs as u32;
        }
        if let Some(flow) = patch.get("flow").and_then(|v| v.as_str()) {
            guard.reader.flow = flow.to_string();
        }
        Self::save_locked(&self.state_file, &guard);
        guard.reader.clone()
    }

    pub fn update_progress(&self, id: String, cfi: String, fraction: f64, title: String) {
        let mut guard = self.data.lock().unwrap();
        guard.progress.insert(
            id,
            BookProgress {
                cfi,
                fraction: (fraction * 10000.0).round() / 10000.0,
                title,
            },
        );
        Self::save_locked(&self.state_file, &guard);
    }

    pub fn update_preferred_languages(&self, langs: Vec<String>) -> Vec<String> {
        let mut guard = self.data.lock().unwrap();
        guard.preferred_languages = langs;
        Self::save_locked(&self.state_file, &guard);
        guard.preferred_languages.clone()
    }
}
