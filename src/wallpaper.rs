use crate::theme::{atomic, limited};
use anyhow::{Context, Result, bail, ensure};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use windows::{
    Win32::{
        System::Com::{CLSCTX_ALL, CoCreateInstance, CoTaskMemFree},
        UI::Shell::{
            DSS_DISABLED_BY_REMOTE_SESSION, DSS_SLIDESHOW, DWPOS_SPAN, DesktopWallpaper,
            IDesktopWallpaper,
        },
    },
    core::{HSTRING, PCWSTR, PWSTR},
};

#[derive(Serialize, Deserialize, Clone, PartialEq)]
pub struct Screen {
    device: String,
    path: PathBuf,
}

pub trait Desktop {
    fn read(&self) -> Result<Screen>;
    fn check_static(&self) -> Result<()> {
        Ok(())
    }
    fn change(&self, device: &str, path: &Path) -> Result<()>;
}
pub struct Windows;
fn owned(s: PWSTR) -> Result<String> {
    ensure!(!s.is_null(), "Нет данных об обоях");
    unsafe {
        let v = s.to_string();
        CoTaskMemFree(Some(s.0.cast()));
        Ok(v?)
    }
}
fn service() -> Result<IDesktopWallpaper> {
    Ok(unsafe { CoCreateInstance(&DesktopWallpaper, None, CLSCTX_ALL)? })
}
impl Desktop for Windows {
    fn check_static(&self) -> Result<()> {
        use windows::{
            Win32::System::Registry::{HKEY_CURRENT_USER, RRF_RT_REG_DWORD, RegGetValueW},
            core::w,
        };
        let api = service()?;
        let mut mode = 0u32;
        let mut bytes = 4u32;
        unsafe {
            // Explorer may report a Spotlight image as a still file through COM.
            let known = RegGetValueW(
                HKEY_CURRENT_USER,
                w!("Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Wallpapers"),
                w!("BackgroundType"),
                RRF_RT_REG_DWORD,
                None,
                Some((&mut mode as *mut u32).cast()),
                Some(&mut bytes),
            )
            .is_ok();
            ensure!(
                !known || mode == 0,
                "В режиме динамического или однотонного фона выберите только виджеты"
            );
            let state = api.GetStatus()?.0;
            ensure!(
                state & (DSS_DISABLED_BY_REMOTE_SESSION.0 | DSS_SLIDESHOW.0) == 0
                    && api.GetPosition()? != DWPOS_SPAN,
                "Для слайд-шоу и общего фона нескольких экранов выберите только виджеты"
            );
        }
        Ok(())
    }
    fn read(&self) -> Result<Screen> {
        let api = service()?;
        unsafe {
            for i in 0..api.GetMonitorDevicePathCount()? {
                let id = owned(api.GetMonitorDevicePathAt(i)?)?;
                let hs = HSTRING::from(&id);
                let Ok(rect) = api.GetMonitorRECT(&hs) else {
                    continue;
                };
                if rect.left == 0 && rect.top == 0 && rect.bottom > 0 && rect.right > 0 {
                    let path = PathBuf::from(owned(api.GetWallpaper(&hs)?)?);
                    return Ok(Screen { device: id, path });
                }
            }
        }
        bail!("Windows не сообщает основной экран")
    }
    fn change(&self, device: &str, path: &Path) -> Result<()> {
        let id = HSTRING::from(device);
        let path = HSTRING::from(path.as_os_str());
        unsafe {
            service()?.SetWallpaper(&id, PCWSTR(path.as_ptr()))?;
        }
        Ok(())
    }
}

#[derive(Serialize, Deserialize, Clone)]
#[serde(deny_unknown_fields)]
struct Journal {
    old: Screen,
    slot: u8,
    previous: Option<u8>,
}
pub struct Session<T> {
    pub backend: T,
    root: PathBuf,
}
impl<T: Desktop> Session<T> {
    pub fn new(backend: T, root: &Path) -> Self {
        Self {
            backend,
            root: root.into(),
        }
    }
    fn path(&self, slot: u8) -> PathBuf {
        self.root.join(format!("desktop-{slot}.jpg"))
    }
    fn file(&self) -> PathBuf {
        self.root.join("restore.json")
    }
    pub fn pending(&self) -> bool {
        self.file().is_file()
    }
    fn load(&self) -> Result<Option<Journal>> {
        if !self.file().try_exists()? {
            return Ok(None);
        }
        let j: Journal = serde_json::from_slice(&limited(&self.file(), 65536)?)?;
        ensure!(
            j.slot < 2 && j.previous.is_none_or(|n| n < 2) && j.old.path.is_absolute(),
            "Проверьте резервные данные"
        );
        Ok(Some(j))
    }
    fn ours(&self, now: &Screen, j: &Journal) -> bool {
        now.device == j.old.device
            && (self.path(j.slot) == now.path
                || j.previous.is_some_and(|s| self.path(s) == now.path))
    }
    pub fn apply(&self, bytes: &[u8]) -> Result<()> {
        self.backend.check_static()?;
        let now = self.backend.read()?;
        ensure!(
            now.path.is_absolute() && now.path.is_file(),
            "Для однотонного фона или недоступных обоев выберите только виджеты"
        );
        let before = self.load()?;
        let current = before.as_ref().filter(|j| self.ours(&now, j));
        if let Some(j) = &before {
            ensure!(
                now.device == j.old.device,
                "Подключите прежний основной монитор"
            )
        }
        let previous = (0..=1).find(|s| self.path(*s) == now.path);
        ensure!(
            current.is_some() || previous.is_none(),
            "В Windows уже выбран временный фон. Выберите другой фон в параметрах Windows"
        );
        let old = current.map_or(now.clone(), |j| j.old.clone());
        ensure!(old.path.is_file(), "Прежний фон недоступен");
        let slot = previous.map_or(0, |s| 1 - s);
        let next = Journal {
            old,
            slot,
            previous,
        };
        let path = self.path(slot);
        atomic(&path, bytes)?;
        // Persist both possible active files before changing the OS setting. A crash
        // between the COM call and its return must still allow recovery.
        atomic(&self.file(), &serde_json::to_vec(&next)?)?;
        if let Err(e) = self.backend.change(&now.device, &path) {
            if self.backend.read().is_ok_and(|v| v == now) {
                if let Some(prior) = before {
                    atomic(&self.file(), &serde_json::to_vec(&prior)?)?;
                } else {
                    std::fs::remove_file(self.file())?
                }
            }
            return Err(e).context("Windows не применила фон");
        }
        Ok(())
    }
    pub fn restore(&self) -> Result<()> {
        let Some(j) = self.load()? else { return Ok(()) };
        let now = self.backend.read()?;
        ensure!(
            j.old.device == now.device,
            "Для возврата обоев подключите прежний монитор"
        );
        if self.ours(&now, &j) {
            self.backend.check_static()?;
            ensure!(
                j.old.path.is_file(),
                "Прежний файл обоев недоступен. Верните его или выберите другой фон в Windows"
            );
            self.backend.change(&j.old.device, &j.old.path)?;
        }
        std::fs::remove_file(self.file())?;
        for s in 0..=1 {
            let file = self.path(s);
            if now.path != file || self.ours(&now, &j) {
                let _ = std::fs::remove_file(file);
            }
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::{Cell, RefCell};
    struct Mock(RefCell<Screen>, Cell<bool>);
    impl Desktop for Mock {
        fn read(&self) -> Result<Screen> {
            Ok(self.0.borrow().clone())
        }
        fn change(&self, _: &str, path: &Path) -> Result<()> {
            ensure!(!self.1.get(), "denied");
            self.0.borrow_mut().path = path.into();
            Ok(())
        }
    }
    fn make(dir: &Path) -> Session<Mock> {
        let path = dir.join("old.jpg");
        std::fs::write(&path, "old").unwrap();
        Session::new(
            Mock(
                RefCell::new(Screen {
                    path,
                    device: "primary".into(),
                }),
                Cell::new(false),
            ),
            dir,
        )
    }
    #[test]
    fn repeated_apply_crash_and_restore() -> Result<()> {
        let d = tempfile::tempdir()?;
        let s = make(d.path());
        let old = s.backend.read()?.path;
        for i in 0..4 {
            s.apply(&[i])?;
            assert_eq!(std::fs::read(s.backend.read()?.path)?, [i]);
        }
        let restarted = Session::new(s.backend, d.path());
        restarted.restore()?;
        assert_eq!(restarted.backend.read()?.path, old);
        assert!(!restarted.pending());
        Ok(())
    }
    #[test]
    fn preserve_manual_changes() -> Result<()> {
        let d = tempfile::tempdir()?;
        let s = make(d.path());
        s.apply(&[1])?;
        let other = d.path().join("manual.jpg");
        s.backend.change("primary", &other)?;
        s.restore()?;
        assert_eq!(s.backend.read()?.path, other);
        Ok(())
    }
    #[test]
    fn failures_keep_original_and_allow_retry() -> Result<()> {
        let d = tempfile::tempdir()?;
        let s = make(d.path());
        let old = s.backend.read()?.path;
        s.backend.1.set(true);
        assert!(s.apply(&[2]).is_err());
        assert!(!s.pending());
        s.backend.1.set(false);
        s.apply(&[1])?;
        s.backend.1.set(true);
        assert!(s.apply(&[3]).is_err());
        assert!(s.restore().is_err());
        assert!(s.pending());
        s.backend.1.set(false);
        s.restore()?;
        assert_eq!(s.backend.read()?.path, old);
        Ok(())
    }
}
