//! First-run runtime and model store, modeled on Koharu's pinned, all-or-nothing
//! download: the app owns a managed Python environment, probes the GPU this
//! machine actually has, and keeps models in an OS-native user data folder.

use std::fs::{self, File, OpenOptions};
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

pub const APP_DIR_NAME: &str = "manga-remake-ui";
pub const PYTHON_MIN: (u32, u32) = (3, 10);
pub const PYTHON_MAX: (u32, u32) = (3, 13);

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AccelBackend {
    Cuda,
    DirectMl,
    Metal,
    Cpu,
}

impl AccelBackend {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Cuda => "CUDA",
            Self::DirectMl => "DirectML",
            Self::Metal => "Metal",
            Self::Cpu => "CPU",
        }
    }

    pub fn python_device(self) -> &'static str {
        match self {
            Self::Cuda => "cuda",
            Self::Metal => "mps",
            Self::DirectMl | Self::Cpu => "cpu",
        }
    }
}

#[derive(Debug, Clone)]
pub struct RuntimeProgress {
    pub stage: String,
    pub detail: String,
}

fn home_dir() -> Option<PathBuf> {
    std::env::var_os("HOME")
        .or_else(|| std::env::var_os("USERPROFILE"))
        .filter(|v| !v.is_empty())
        .map(PathBuf::from)
}

/// User data root. macOS uses Application Support so models survive cache purges
/// and stay out of the signed `.app` bundle.
pub fn app_data_dir() -> PathBuf {
    #[cfg(target_os = "macos")]
    {
        if let Some(home) = home_dir() {
            return home
                .join("Library")
                .join("Application Support")
                .join(APP_DIR_NAME);
        }
    }
    #[cfg(windows)]
    {
        if let Some(appdata) = std::env::var_os("APPDATA").filter(|v| !v.is_empty()) {
            return PathBuf::from(appdata).join(APP_DIR_NAME);
        }
    }
    if let Some(xdg) = std::env::var_os("XDG_DATA_HOME").filter(|v| !v.is_empty()) {
        return PathBuf::from(xdg).join(APP_DIR_NAME);
    }
    if let Some(home) = home_dir() {
        #[cfg(not(any(target_os = "macos", windows)))]
        {
            return home.join(".local").join("share").join(APP_DIR_NAME);
        }
        #[cfg(any(target_os = "macos", windows))]
        {
            return home.join(".config").join(APP_DIR_NAME);
        }
    }
    PathBuf::from(APP_DIR_NAME)
}

pub fn models_store_dir() -> PathBuf {
    app_data_dir().join("store").join("models")
}

pub fn runtime_dir() -> PathBuf {
    app_data_dir().join("runtime")
}

pub fn managed_venv_dir() -> PathBuf {
    runtime_dir().join("venv")
}

pub fn managed_python_path() -> PathBuf {
    let venv = managed_venv_dir();
    if cfg!(windows) {
        venv.join("Scripts").join("python.exe")
    } else {
        venv.join("bin").join("python")
    }
}

pub fn logs_dir() -> PathBuf {
    #[cfg(target_os = "macos")]
    {
        if let Some(home) = home_dir() {
            return home.join("Library").join("Logs").join(APP_DIR_NAME);
        }
    }
    app_data_dir().join("logs")
}

pub fn probe_accel() -> AccelBackend {
    #[cfg(all(target_os = "macos", target_arch = "aarch64"))]
    {
        return AccelBackend::Metal;
    }
    #[cfg(windows)]
    {
        return AccelBackend::DirectMl;
    }
    #[cfg(not(any(all(target_os = "macos", target_arch = "aarch64"), windows)))]
    {
        if Command::new("nvidia-smi")
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status()
            .map(|s| s.success())
            .unwrap_or(false)
        {
            AccelBackend::Cuda
        } else {
            AccelBackend::Cpu
        }
    }
}

pub fn python_version_supported(major: u32, minor: u32) -> bool {
    (major, minor) >= PYTHON_MIN && (major, minor) <= PYTHON_MAX
}

pub fn parse_python_version(text: &str) -> Option<(u32, u32)> {
    let mut parts = text.trim().split('.');
    let major = parts.next()?.parse().ok()?;
    let minor = parts.next()?.parse().ok()?;
    Some((major, minor))
}

fn python_version_of(python: &Path) -> Option<(u32, u32)> {
    let output = Command::new(python)
        .args(["-c", "import sys; print(f'{sys.version_info[0]}.{sys.version_info[1]}')"])
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .output()
        .ok()?;
    if !output.status.success() {
        return None;
    }
    parse_python_version(&String::from_utf8_lossy(&output.stdout))
}

fn push_unique(out: &mut Vec<PathBuf>, path: PathBuf) {
    if path.is_file() && !out.iter().any(|p| p == &path) {
        out.push(path);
    }
}

/// Host interpreters that can create the managed venv. Prefer 3.12, then
/// nearby supported versions. Skip 3.14+ where torch/rfdetr wheels are missing.
pub fn host_python_candidates() -> Vec<PathBuf> {
    let mut out = Vec::new();
    let names = [
        "python3.12",
        "python3.13",
        "python3.11",
        "python3.10",
        "python3",
        "python",
    ];
    #[cfg(not(windows))]
    {
        for prefix in ["/opt/homebrew/bin", "/usr/local/bin", "/usr/bin"] {
            for name in names {
                push_unique(&mut out, PathBuf::from(prefix).join(name));
            }
        }
    }
    if let Some(paths) = std::env::var_os("PATH") {
        for dir in std::env::split_paths(&paths) {
            for name in names {
                let file = if cfg!(windows) && !name.ends_with(".exe") {
                    format!("{name}.exe")
                } else {
                    name.to_string()
                };
                push_unique(&mut out, dir.join(file));
            }
        }
    }
    out.into_iter()
        .filter(|path| {
            python_version_of(path)
                .map(|(maj, min)| python_version_supported(maj, min))
                .unwrap_or(false)
        })
        .collect()
}

fn requirements_path() -> Result<PathBuf, String> {
    let mut roots = Vec::new();
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            roots.push(dir.to_path_buf());
            for ancestor in dir.ancestors().skip(1).take(4) {
                roots.push(ancestor.to_path_buf());
            }
        }
    }
    if let Ok(cwd) = std::env::current_dir() {
        roots.push(cwd);
    }
    for root in roots {
        let candidate = root.join("scripts").join("runtime-requirements.txt");
        if candidate.is_file() {
            return Ok(candidate);
        }
    }
    let manifest = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../..")
        .join("scripts")
        .join("runtime-requirements.txt");
    if manifest.is_file() {
        return Ok(manifest);
    }
    Err("缺少 scripts/runtime-requirements.txt".to_string())
}

fn run_logged(cmd: &mut Command, log: &mut File, label: &str) -> Result<(), String> {
    let output = cmd
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .output()
        .map_err(|e| format!("{label} 启动失败: {e}"))?;
    let _ = writeln!(log, "=== {label} ===");
    let _ = log.write_all(&output.stdout);
    let _ = log.write_all(&output.stderr);
    if output.status.success() {
        Ok(())
    } else {
        let stderr = String::from_utf8_lossy(&output.stderr);
        let summary: Vec<&str> = stderr.lines().rev().take(6).collect();
        Err(format!(
            "{label} 失败（退出码 {:?}）：{}",
            output.status.code(),
            summary.into_iter().rev().collect::<Vec<_>>().join(" | ")
        ))
    }
}

pub fn python_imports_ready(python: &Path) -> bool {
    Command::new(python)
        .args([
            "-c",
            "import torch, rfdetr, safetensors, cv2, numpy, einops, rich",
        ])
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status()
        .map(|s| s.success())
        .unwrap_or(false)
}

struct StoreLock {
    path: PathBuf,
}

impl StoreLock {
    fn acquire(scope: &Path, timeout: Duration) -> Result<Self, String> {
        fs::create_dir_all(scope).map_err(|e| format!("无法创建锁目录 {}: {e}", scope.display()))?;
        let path = scope.join(".download.lock");
        let start = Instant::now();
        loop {
            match OpenOptions::new().write(true).create_new(true).open(&path) {
                Ok(mut file) => {
                    let _ = writeln!(file, "{}", std::process::id());
                    return Ok(Self { path });
                }
                Err(err) if err.kind() == io::ErrorKind::AlreadyExists => {
                    if start.elapsed() > timeout {
                        return Err(format!(
                            "等待运行环境锁超时：{}",
                            path.display()
                        ));
                    }
                    std::thread::sleep(Duration::from_millis(200));
                }
                Err(err) => {
                    return Err(format!("无法创建锁 {}: {err}", path.display()));
                }
            }
        }
    }
}

impl Drop for StoreLock {
    fn drop(&mut self) {
        let _ = fs::remove_file(&self.path);
    }
}

struct KeepAwake {
    child: Option<std::process::Child>,
}

impl KeepAwake {
    fn start() -> Self {
        #[cfg(target_os = "macos")]
        {
            let child = Command::new("caffeinate")
                .args(["-dims"])
                .stdin(Stdio::null())
                .stdout(Stdio::null())
                .stderr(Stdio::null())
                .spawn()
                .ok();
            return Self { child };
        }
        #[cfg(not(target_os = "macos"))]
        {
            Self { child: None }
        }
    }
}

impl Drop for KeepAwake {
    fn drop(&mut self) {
        if let Some(child) = self.child.as_mut() {
            let _ = child.kill();
            let _ = child.wait();
        }
    }
}

fn create_venv(host_python: &Path, log: &mut File) -> Result<PathBuf, String> {
    let venv = managed_venv_dir();
    if managed_python_path().is_file() {
        return Ok(managed_python_path());
    }
    fs::create_dir_all(runtime_dir()).map_err(|e| format!("无法创建运行时目录: {e}"))?;
    let stage = runtime_dir().join(format!(".venv-stage-{}", std::process::id()));
    let _ = fs::remove_dir_all(&stage);
    let mut cmd = Command::new(host_python);
    cmd.args(["-m", "venv"]).arg(&stage);
    run_logged(&mut cmd, log, "创建 Python 虚拟环境")?;
    if venv.exists() {
        let _ = fs::remove_dir_all(&venv);
    }
    fs::rename(&stage, &venv).map_err(|e| {
        let _ = fs::remove_dir_all(&stage);
        format!("提交虚拟环境失败: {e}")
    })?;
    let python = managed_python_path();
    if python.is_file() {
        Ok(python)
    } else {
        Err(format!("虚拟环境缺少解释器 {}", python.display()))
    }
}

fn pip_install(python: &Path, log: &mut File) -> Result<(), String> {
    let requirements = requirements_path()?;
    let mut upgrade = Command::new(python);
    upgrade.args(["-m", "pip", "install", "--upgrade", "pip"]);
    run_logged(&mut upgrade, log, "升级 pip")?;

    let mut install = Command::new(python);
    install.args(["-m", "pip", "install", "-r"]).arg(&requirements);
    if probe_accel() == AccelBackend::Cuda {
        // Default PyPI wheels already include CUDA on Linux/Windows when available.
    }
    run_logged(&mut install, log, "安装推理依赖")?;
    Ok(())
}

/// Make sure a managed interpreter with torch/rfdetr exists. Safe to call on
/// every launch: a ready venv returns immediately.
pub fn ensure_layout_runtime(
    mut progress: impl FnMut(RuntimeProgress),
) -> Result<PathBuf, String> {
    let _awake = KeepAwake::start();
    let python = managed_python_path();
    if python.is_file() && python_imports_ready(&python) {
        progress(RuntimeProgress {
            stage: "runtime".into(),
            detail: format!("运行环境已就绪：{}", python.display()),
        });
        return Ok(python);
    }

    let _lock = StoreLock::acquire(&runtime_dir(), Duration::from_secs(600))?;
    if python.is_file() && python_imports_ready(&python) {
        return Ok(python);
    }

    fs::create_dir_all(logs_dir()).ok();
    let log_path = logs_dir().join("runtime-setup.log");
    let mut log = OpenOptions::new()
        .create(true)
        .append(true)
        .open(&log_path)
        .map_err(|e| format!("无法写入安装日志 {}: {e}", log_path.display()))?;

    progress(RuntimeProgress {
        stage: "python".into(),
        detail: "正在查找可用的 Python 3.10–3.13".into(),
    });
    let hosts = host_python_candidates();
    let host = hosts.first().cloned().ok_or_else(|| {
        "未找到 Python 3.10–3.13。macOS 请执行 `brew install python@3.12`，然后重新打开应用。".to_string()
    })?;
    let version = python_version_of(&host)
        .map(|(a, b)| format!("{a}.{b}"))
        .unwrap_or_else(|| "?".into());
    progress(RuntimeProgress {
        stage: "python".into(),
        detail: format!("使用 {} (Python {version}) 创建托管环境", host.display()),
    });

    let managed = if python.is_file() {
        python
    } else {
        create_venv(&host, &mut log)?
    };

    progress(RuntimeProgress {
        stage: "pip".into(),
        detail: "正在安装 torch / rfdetr 等推理依赖（首次可能需要几分钟）".into(),
    });
    pip_install(&managed, &mut log)?;
    if !python_imports_ready(&managed) {
        return Err(format!(
            "依赖安装后仍无法导入 torch/rfdetr。详见 {}",
            log_path.display()
        ));
    }
    progress(RuntimeProgress {
        stage: "ready".into(),
        detail: format!(
            "运行环境就绪 · {} · {}",
            probe_accel().as_str(),
            managed.display()
        ),
    });
    Ok(managed)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn python_version_window_matches_torch_wheels() {
        assert!(python_version_supported(3, 12));
        assert!(python_version_supported(3, 10));
        assert!(python_version_supported(3, 13));
        assert!(!python_version_supported(3, 9));
        assert!(!python_version_supported(3, 14));
        assert_eq!(parse_python_version("3.12.8\n"), Some((3, 12)));
    }

    #[test]
    fn macos_store_lives_in_application_support() {
        let data = app_data_dir();
        let models = models_store_dir();
        assert!(models.starts_with(&data));
        #[cfg(target_os = "macos")]
        {
            let text = data.to_string_lossy();
            assert!(text.contains("Application Support"));
            assert!(text.ends_with(APP_DIR_NAME));
        }
    }

    #[test]
    fn apple_silicon_probe_reports_metal() {
        #[cfg(all(target_os = "macos", target_arch = "aarch64"))]
        assert_eq!(probe_accel(), AccelBackend::Metal);
        #[cfg(windows)]
        assert_eq!(probe_accel(), AccelBackend::DirectMl);
    }

    #[test]
    fn store_lock_is_exclusive() {
        let dir = std::env::temp_dir().join(format!(
            "manga_runtime_lock_{}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&dir);
        let first = StoreLock::acquire(&dir, Duration::from_secs(1)).unwrap();
        let second = StoreLock::acquire(&dir, Duration::from_millis(250));
        assert!(second.is_err());
        drop(first);
        let third = StoreLock::acquire(&dir, Duration::from_secs(1));
        assert!(third.is_ok());
        let _ = fs::remove_dir_all(&dir);
    }
}
