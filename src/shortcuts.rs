use crate::{
    system,
    theme::{App, atomic, limited},
};
use anyhow::{Context, Result, ensure};
use std::path::{Component, Path, PathBuf, Prefix};

#[derive(Default)]
pub struct Shortcuts([Option<PathBuf>; 4]);

fn checked(path: &Path) -> Result<()> {
    ensure!(
        path.is_absolute()
            && matches!(path.components().next(),Some(Component::Prefix(p)) if matches!(p.kind(),Prefix::Disk(_)))
            && path
                .extension()
                .is_some_and(|ext| ext.eq_ignore_ascii_case("exe"))
            && path.is_file(),
        "Выберите установленную на этом ПК программу с расширением .exe"
    );
    Ok(())
}
impl Shortcuts {
    pub fn load(root: &Path) -> Self {
        limited(&root.join("programs.json"), 32768)
            .ok()
            .and_then(|b| serde_json::from_slice(&b).ok())
            .map(Self)
            .unwrap_or_default()
    }
    pub fn set(&mut self, root: &Path, index: usize, path: Option<PathBuf>) -> Result<()> {
        if let Some(p) = &path {
            checked(p)?;
        }
        let mut next = self.0.clone();
        *next.get_mut(index).context("Неверный номер ярлыка")? = path;
        let data = serde_json::to_vec(&next)?;
        ensure!(data.len() < 32768);
        atomic(&root.join("programs.json"), &data)?;
        self.0 = next;
        Ok(())
    }
    pub fn labels(&self) -> [Option<String>; 4] {
        self.0.each_ref().map(|p| {
            p.as_ref()?.file_stem()?.to_str().map(|s| {
                s.chars()
                    .filter(|c| {
                        !c.is_control()
                            && !matches!(c,'\u{202a}'..='\u{202e}'|'\u{2066}'..='\u{2069}')
                    })
                    .take(36)
                    .collect()
            })
        })
    }
    pub fn launch(&self, app: App) -> Result<()> {
        let Some(index) = app.local() else {
            return system::launch(app);
        };
        let path = self.0[index]
            .as_deref()
            .context("Назначьте программу в настройках панели")?;
        checked(path)?;
        std::process::Command::new(path)
            .current_dir(path.parent().context("Папка")?)
            .spawn()?;
        Ok(())
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_selected_local_executables() -> Result<()> {
        let d = tempfile::tempdir()?;
        let mut pins = Shortcuts::default();
        for path in [
            "test.cmd",
            r"\\example.invalid\test.exe",
            "C:\\Missing\\abc.txt",
        ] {
            assert!(pins.set(d.path(), 0, Some(path.into())).is_err());
        }
        let exe = d.path().join("Sample.exe");
        std::fs::write(&exe, [])?;
        pins.set(d.path(), 1, Some(exe))?;
        let mut restored = Shortcuts::load(d.path());
        assert_eq!(restored.labels()[1].as_deref(), Some("Sample"));
        restored.set(d.path(), 1, None)?;
        assert!(restored.labels()[1].is_none());
        Ok(())
    }
}
