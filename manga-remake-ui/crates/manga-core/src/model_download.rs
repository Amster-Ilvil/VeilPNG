use crate::adapters::onnx::{
    expected_model_sha256, resolve_model_path, sha256_file, user_config_models_dir,
};
use std::path::{Path, PathBuf};
use std::process::Command;

pub const DEFAULT_REQUIRED_MODELS: &[&str] = &[
    "bubble_unet.onnx",
    "ctd.onnx",
    "xfeat_backbone.onnx",
    "xfeat_backbone.onnx.data",
    "koharu.safetensors",
    "roma.pt",
];

const GH_MIRRORS: &[&str] = &[
    "https://gh-proxy.com/",
    "https://ghproxy.net/",
    "https://mirror.ghproxy.com/",
];

const MODELS_RELEASE_BASE: &str =
    "https://github.com/KeeE-dor/manga-remake-ui/releases/download/models-v1";
const ROMA_RELEASE_URL: &str =
    "https://github.com/Parskatt/RoMaV2/releases/download/v2.0.1/romav2.0.1.pt";

pub fn candidate_urls_for_model(filename: &str) -> Vec<String> {
    let mut urls = Vec::new();
    if let Ok(base) = std::env::var("MANGA_MODEL_BASE_URL") {
        let trimmed = base.trim().trim_end_matches('/');
        if !trimmed.is_empty() {
            urls.push(format!("{trimmed}/{filename}"));
        }
    }
    match filename {
        "koharu.safetensors" => {
            // Pin the same Hugging Face commit Koharu uses for Layout HighRes.
            const COMMIT: &str = "68077eb09401a46e548190ff2786bd405113ea8b";
            urls.push(format!(
                "https://hf-mirror.com/mayocream/koharu-layout-highres/resolve/{COMMIT}/model.safetensors"
            ));
            urls.push(format!(
                "https://huggingface.co/mayocream/koharu-layout-highres/resolve/{COMMIT}/model.safetensors"
            ));
            urls.push(
                "https://hf-mirror.com/mayocream/koharu-layout-highres/resolve/main/model.safetensors"
                    .to_string(),
            );
            urls.push(
                "https://huggingface.co/mayocream/koharu-layout-highres/resolve/main/model.safetensors"
                    .to_string(),
            );
        }
        "roma.pt" => {
            for mirror in GH_MIRRORS {
                urls.push(format!("{mirror}{ROMA_RELEASE_URL}"));
            }
            urls.push(ROMA_RELEASE_URL.to_string());
        }
        "matcher_resnet50.onnx"
        | "bubble_unet.onnx"
        | "ctd.onnx"
        | "xfeat_backbone.onnx"
        | "xfeat_backbone.onnx.data"
        | "dinov2_vits14.onnx"
        | "mangajanai_x2.onnx" => {
            let direct = format!("{MODELS_RELEASE_BASE}/{filename}");
            for mirror in GH_MIRRORS {
                urls.push(format!("{mirror}{direct}"));
            }
            urls.push(direct);
        }
        _ => {}
    }
    urls
}

pub fn default_models_dir() -> PathBuf {
    user_config_models_dir().unwrap_or_else(|| PathBuf::from("models"))
}

#[cfg_attr(target_os = "macos", allow(dead_code))]
fn is_inside_macos_app_bundle(exe_dir: &Path) -> bool {
    exe_dir.file_name().is_some_and(|n| n == "MacOS")
        && exe_dir
            .parent()
            .and_then(|p| p.file_name())
            .is_some_and(|n| n == "Contents")
        && exe_dir
            .parent()
            .and_then(|p| p.parent())
            .and_then(|p| p.extension())
            .is_some_and(|ext| ext == "app")
}

pub fn writable_models_dir() -> PathBuf {
    #[cfg(target_os = "macos")]
    {
        let store = crate::runtime::models_store_dir();
        let _ = std::fs::create_dir_all(&store);
        store
    }
    #[cfg(not(target_os = "macos"))]
    {
        if let Ok(exe_path) = std::env::current_exe() {
            if let Some(exe_dir) = exe_path.parent() {
                // Never write 1.6 GB of models inside a signed macOS `.app` bundle
                // (breaks codesign and gets wiped on app upgrade).
                if !is_inside_macos_app_bundle(exe_dir) {
                    let candidate = exe_dir.join("models");
                    if std::fs::create_dir_all(&candidate).is_ok() {
                        let probe = candidate.join(format!(".write_probe_{}", std::process::id()));
                        if std::fs::write(&probe, b"").is_ok() {
                            let _ = std::fs::remove_file(&probe);
                            return candidate;
                        }
                    }
                }
            }
        }
        default_models_dir()
    }
}

pub fn missing_models(filenames: &[&str], user_dir: Option<&Path>) -> Vec<String> {
    filenames
        .iter()
        .filter(|name| resolve_model_path(name, user_dir).is_none())
        .map(|name| (*name).to_string())
        .collect()
}

fn acquire_model_lock(dest_dir: &Path, filename: &str) -> Result<PathBuf, String> {
    let lock_path = dest_dir.join(format!(".{filename}.lock"));
    let start = std::time::Instant::now();
    loop {
        match std::fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&lock_path)
        {
            Ok(_) => return Ok(lock_path),
            Err(err) if err.kind() == std::io::ErrorKind::AlreadyExists => {
                if start.elapsed() > std::time::Duration::from_secs(1800) {
                    return Err(format!("等待模型下载锁超时：{filename}"));
                }
                std::thread::sleep(std::time::Duration::from_millis(250));
            }
            Err(err) => return Err(format!("无法创建模型锁 {}: {err}", lock_path.display())),
        }
    }
}

pub fn download_model_verified(filename: &str, dest_dir: &Path) -> Result<PathBuf, String> {
    let expected_sha = expected_model_sha256(filename)
        .ok_or_else(|| format!("未登记的模型 {filename}，无法校验 SHA-256"))?;
    let urls = candidate_urls_for_model(filename);
    if urls.is_empty() {
        return Err(format!("模型 {filename} 没有可用的下载地址"));
    }
    std::fs::create_dir_all(dest_dir)
        .map_err(|e| format!("无法创建模型目录 {}: {e}", dest_dir.display()))?;

    let dest = dest_dir.join(filename);
    if dest.is_file() {
        if let Ok(actual) = crate::adapters::onnx::sha256_file(&dest) {
            if actual.eq_ignore_ascii_case(&expected_sha) {
                return Ok(dest);
            }
        }
    }

    let lock_path = acquire_model_lock(dest_dir, filename)?;
    let _lock_guard = scopeguard_remove(lock_path);
    if dest.is_file() {
        if let Ok(actual) = crate::adapters::onnx::sha256_file(&dest) {
            if actual.eq_ignore_ascii_case(&expected_sha) {
                return Ok(dest);
            }
        }
    }

    let part_path = dest_dir.join(format!("{filename}.part"));
    let mut last_err = String::new();

    for url in &urls {
        #[cfg(windows)]
        let mut cmd = {
            use std::os::windows::process::CommandExt;
            let mut c = Command::new("curl.exe");
            c.creation_flags(0x08000000); // CREATE_NO_WINDOW
            c
        };
        #[cfg(not(windows))]
        let mut cmd = Command::new("curl");

        let status = cmd
            .args([
                "-fL",
                "--retry",
                "2",
                "--connect-timeout",
                "20",
                "--continue-at",
                "-",
                "-o",
            ])
            .arg(&part_path)
            .arg(url)
            .status();

        match status {
            Ok(s) if s.success() => match sha256_file(&part_path) {
                Ok(actual_sha) if actual_sha.eq_ignore_ascii_case(&expected_sha) => {
                    if dest.exists() {
                        let _ = std::fs::remove_file(&dest);
                    }
                    std::fs::rename(&part_path, &dest).map_err(|e| {
                        let _ = std::fs::remove_file(&part_path);
                        format!("移动模型文件到 {} 失败: {e}", dest.display())
                    })?;
                    return Ok(dest);
                }
                Ok(actual_sha) => {
                    last_err = format!(
                        "{filename} SHA-256 校验不通过（实际 {actual_sha}，预期 {expected_sha}）"
                    );
                    let _ = std::fs::remove_file(&part_path);
                }
                Err(e) => {
                    last_err = format!("{filename} 读取哈希失败: {e}");
                    let _ = std::fs::remove_file(&part_path);
                }
            },
            Ok(s) => {
                last_err = format!("{filename} 下载失败（curl 退出码: {s}，地址: {url}）");
                let _ = std::fs::remove_file(&part_path);
            }
            Err(e) => {
                last_err = format!("启动 curl 失败: {e}");
                let _ = std::fs::remove_file(&part_path);
            }
        }
    }

    Err(if last_err.is_empty() {
        format!("{filename} 所有镜像下载失败")
    } else {
        last_err
    })
}

struct LockGuard(PathBuf);
impl Drop for LockGuard {
    fn drop(&mut self) {
        let _ = std::fs::remove_file(&self.0);
    }
}
fn scopeguard_remove(path: PathBuf) -> LockGuard {
    LockGuard(path)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_candidate_urls_order_and_mirrors() {
        let koharu = candidate_urls_for_model("koharu.safetensors");
        assert!(koharu.iter().any(|u| u.contains(
            "resolve/68077eb09401a46e548190ff2786bd405113ea8b/model.safetensors"
        )));
        let koharu_tail = &koharu[koharu.len() - 2..];
        assert_eq!(
            koharu_tail[0],
            "https://hf-mirror.com/mayocream/koharu-layout-highres/resolve/main/model.safetensors"
        );
        assert_eq!(
            koharu_tail[1],
            "https://huggingface.co/mayocream/koharu-layout-highres/resolve/main/model.safetensors"
        );

        let roma = candidate_urls_for_model("roma.pt");
        let roma_tail = &roma[roma.len() - 4..];
        assert!(roma_tail[0].starts_with("https://gh-proxy.com/"));
        assert!(roma_tail[1].starts_with("https://ghproxy.net/"));
        assert!(roma_tail[2].starts_with("https://mirror.ghproxy.com/"));
        assert_eq!(
            roma_tail[3],
            "https://github.com/Parskatt/RoMaV2/releases/download/v2.0.1/romav2.0.1.pt"
        );

        let resnet = candidate_urls_for_model("matcher_resnet50.onnx");
        let resnet_tail = &resnet[resnet.len() - 4..];
        assert!(resnet_tail[0].starts_with("https://gh-proxy.com/"));
        assert!(resnet_tail[1].starts_with("https://ghproxy.net/"));
        assert!(resnet_tail[2].starts_with("https://mirror.ghproxy.com/"));
        assert_eq!(
            resnet_tail[3],
            "https://github.com/KeeE-dor/manga-remake-ui/releases/download/models-v1/matcher_resnet50.onnx"
        );
    }

    #[test]
    fn test_missing_models_empty_dir() {
        let tmp = std::env::temp_dir().join(format!(
            "manga_missing_models_test_{}",
            std::process::id()
        ));
        let _ = std::fs::remove_dir_all(&tmp);
        std::fs::create_dir_all(&tmp).unwrap();
        let nonexistent = "__definitely_missing_model_for_test__.onnx";
        let missing = missing_models(&[nonexistent], Some(&tmp));
        let _ = std::fs::remove_dir_all(&tmp);
        assert_eq!(missing, vec![nonexistent.to_string()]);
    }

    #[test]
    fn test_macos_app_bundle_detection() {
        assert!(is_inside_macos_app_bundle(Path::new(
            "/Applications/manga-remake-ui.app/Contents/MacOS"
        )));
        assert!(!is_inside_macos_app_bundle(Path::new(
            "/usr/local/bin"
        )));
        assert!(!is_inside_macos_app_bundle(Path::new(
            r"D:\manga-remake\dist\manga-remake-ui"
        )));
    }
}
