use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{
    fs,
    io::Read,
    path::{Path, PathBuf},
    time::Duration,
};
use tauri::{AppHandle, Manager, State};
use tokio::{process::Command, sync::Mutex};

const RUNTIME: &str = "bin/mac/llama-server";
const MODEL: &str = "models/bonsai2-gguf/4B/Ternary-Bonsai-2-4B-PQ2_0.gguf";
const PROJECTOR: &str = "models/bonsai2-gguf/4B/Ternary-Bonsai-2-4B-mmproj-Q8_0.gguf";

#[derive(Default)]
pub struct ExternalState(Mutex<()>);

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ExternalProfile {
    pub id: String,
    pub root: String,
    pub runtime_path: String,
    pub model_path: String,
    pub projector_path: Option<String>,
    pub size_bytes: u64,
}

fn checked_file(root: &Path, relative: &str, executable: bool) -> Result<PathBuf, String> {
    let path = root
        .join(relative)
        .canonicalize()
        .map_err(|error| format!("{relative}: {error}"))?;
    if !path.starts_with(root) || !path.is_file() {
        return Err(format!(
            "{relative}: file must be inside the selected folder"
        ));
    }
    if executable {
        check_executable(&path)?;
    }
    if !executable {
        let mut magic = [0; 4];
        fs::File::open(&path)
            .and_then(|mut file| file.read_exact(&mut magic))
            .map_err(|error| format!("{relative}: {error}"))?;
        if &magic != b"GGUF" {
            return Err(format!("{relative}: expected a GGUF file"));
        }
    }
    Ok(path)
}

fn check_executable(path: &Path) -> Result<(), String> {
    if !path.is_file() {
        return Err("Runtime is not a file".into());
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        if fs::metadata(path)
            .map_err(|error| error.to_string())?
            .permissions()
            .mode()
            & 0o111
            == 0
        {
            return Err("Runtime is not executable".into());
        }
    }
    Ok(())
}

fn inspect(root: &Path, runtime_override: Option<&Path>) -> Result<ExternalProfile, String> {
    let root = root
        .canonicalize()
        .map_err(|error| format!("Selected folder: {error}"))?;
    if !root.is_dir() {
        return Err("Selected path is not a folder".into());
    }
    let runtime = match runtime_override {
        Some(path) => {
            let path = path
                .canonicalize()
                .map_err(|error| format!("Runtime: {error}"))?;
            check_executable(&path)?;
            path
        }
        None => checked_file(&root, RUNTIME, true)?,
    };
    let model = checked_file(&root, MODEL, false)?;
    let projector = match fs::symlink_metadata(root.join(PROJECTOR)) {
        Ok(_) => Some(checked_file(&root, PROJECTOR, false)?),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => None,
        Err(error) => return Err(error.to_string()),
    };
    let root_string = root
        .to_str()
        .ok_or("Folder path is not valid UTF-8")?
        .to_owned();
    let as_string = |path: PathBuf| {
        path.to_str()
            .map(str::to_owned)
            .ok_or("File path is not valid UTF-8".to_string())
    };
    let size_bytes = fs::metadata(&model)
        .map_err(|error| error.to_string())?
        .len();
    Ok(ExternalProfile {
        id: format!("external-{:x}", Sha256::digest(root_string.as_bytes())),
        root: root_string,
        runtime_path: as_string(runtime)?,
        model_path: as_string(model)?,
        projector_path: projector.map(as_string).transpose()?,
        size_bytes,
    })
}

fn store_path(app: &AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_data_dir()
        .map(|path| path.join("external-profiles.json"))
        .map_err(|error| error.to_string())
}

fn read_profiles(path: &Path) -> Result<Vec<ExternalProfile>, String> {
    match fs::read(path) {
        Ok(bytes) => serde_json::from_slice(&bytes)
            .map_err(|error| format!("Could not read profiles: {error}")),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(Vec::new()),
        Err(error) => Err(error.to_string()),
    }
}

fn write_profiles(path: &Path, profiles: &[ExternalProfile]) -> Result<(), String> {
    let parent = path.parent().ok_or("Missing profile directory")?;
    fs::create_dir_all(parent).map_err(|error| error.to_string())?;
    let temporary = path.with_extension("json.tmp");
    let bytes = serde_json::to_vec(profiles).map_err(|error| error.to_string())?;
    fs::write(&temporary, bytes).map_err(|error| error.to_string())?;
    fs::rename(&temporary, path).map_err(|error| error.to_string())
}

#[tauri::command]
pub fn inspect_external_folder(
    app: AppHandle,
    folder: Option<String>,
    runtime_path: Option<String>,
) -> Result<ExternalProfile, String> {
    let root = match folder {
        Some(folder) => PathBuf::from(folder),
        None => app
            .path()
            .home_dir()
            .map_err(|error| error.to_string())?
            .join("Bonsai-demo"),
    };
    inspect(&root, runtime_path.as_deref().map(Path::new))
}

#[tauri::command]
pub async fn list_external_profiles(
    app: AppHandle,
    state: State<'_, ExternalState>,
) -> Result<Vec<ExternalProfile>, String> {
    let _lock = state.0.lock().await;
    read_profiles(&store_path(&app)?)
}

#[tauri::command]
pub async fn save_external_profile(
    app: AppHandle,
    state: State<'_, ExternalState>,
    profile: ExternalProfile,
) -> Result<ExternalProfile, String> {
    let _lock = state.0.lock().await;
    let checked = inspect(
        Path::new(&profile.root),
        Some(Path::new(&profile.runtime_path)),
    )?;
    if checked != profile {
        return Err("Files changed since inspection. Inspect the folder again".into());
    }
    let path = store_path(&app)?;
    let mut profiles = read_profiles(&path)?;
    profiles.retain(|entry| entry.id != checked.id);
    profiles.push(checked.clone());
    write_profiles(&path, &profiles)?;
    Ok(checked)
}

#[tauri::command]
pub async fn remove_external_profile(
    app: AppHandle,
    state: State<'_, ExternalState>,
    id: String,
) -> Result<(), String> {
    let _lock = state.0.lock().await;
    let path = store_path(&app)?;
    let mut profiles = read_profiles(&path)?;
    profiles.retain(|entry| entry.id != id);
    write_profiles(&path, &profiles)
}

pub fn validate_start(
    app: &AppHandle,
    id: &str,
    runtime: &str,
    model: &str,
    projector: Option<&str>,
) -> Result<(), String> {
    let profiles = read_profiles(&store_path(app)?)?;
    let saved = profiles
        .iter()
        .find(|entry| entry.id == id)
        .ok_or("External profile not found")?;
    let checked = inspect(Path::new(&saved.root), Some(Path::new(&saved.runtime_path)))?;
    if &checked != saved
        || checked.runtime_path != runtime
        || checked.model_path != model
        || checked.projector_path.as_deref() != projector
    {
        return Err("External profile files changed. Select the folder again".into());
    }
    Ok(())
}

#[tauri::command]
pub async fn external_engine_version(app: AppHandle, id: String) -> Result<String, String> {
    let profiles = read_profiles(&store_path(&app)?)?;
    let saved = profiles
        .iter()
        .find(|entry| entry.id == id)
        .ok_or("External profile not found")?;
    let checked = inspect(Path::new(&saved.root), Some(Path::new(&saved.runtime_path)))?;
    if &checked != saved {
        return Err("External profile files changed. Select the folder again".into());
    }
    let mut command = Command::new(&checked.runtime_path);
    command
        .arg("--version")
        .current_dir(
            Path::new(&checked.runtime_path)
                .parent()
                .ok_or("Invalid runtime path")?,
        )
        .kill_on_drop(true);
    let output = tokio::time::timeout(Duration::from_secs(8), command.output())
        .await
        .map_err(|_| "Runtime version check timed out")?
        .map_err(|error| error.to_string())?;
    if !output.status.success() {
        return Err("Runtime version check failed".into());
    }
    let text = format!(
        "{} {}",
        String::from_utf8_lossy(&output.stdout),
        String::from_utf8_lossy(&output.stderr)
    );
    Ok(crate::diagnostics::redact(&text)
        .trim()
        .chars()
        .take(240)
        .collect())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn inspect_checks_files_and_keeps_external_files_on_removal() {
        let root = std::env::temp_dir().join(format!(
            "bonsai-external-test-{}",
            crate::new_instance_id().unwrap()
        ));
        fs::create_dir_all(root.join("bin/mac")).unwrap();
        fs::create_dir_all(root.join("models/bonsai2-gguf/4B")).unwrap();
        fs::write(root.join(RUNTIME), b"runtime").unwrap();
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            fs::set_permissions(root.join(RUNTIME), fs::Permissions::from_mode(0o700)).unwrap();
        }
        fs::write(root.join(MODEL), b"GGUFtest").unwrap();
        let profile = inspect(&root, None).unwrap();
        assert!(profile.projector_path.is_none());
        assert_eq!(profile.id, inspect(&root, None).unwrap().id);
        assert_eq!(
            profile,
            inspect(&root, Some(Path::new(&profile.runtime_path))).unwrap()
        );
        assert!(inspect(&root, Some(&root.join("missing-runtime"))).is_err());
        let store = root.join("profiles.json");
        write_profiles(&store, &[profile]).unwrap();
        write_profiles(&store, &[]).unwrap();
        assert!(root.join(MODEL).exists());
        fs::write(root.join(MODEL), b"bad").unwrap();
        assert!(inspect(&root, None).is_err());
        fs::remove_dir_all(root).unwrap();
    }
}
