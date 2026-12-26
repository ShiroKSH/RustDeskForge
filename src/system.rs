use crate::theme::App;
use anyhow::{Context, Result, ensure};
use serde::Deserialize;
use serde_json::{Value, json};
use std::time::Duration;
use windows::{
    Media::Control::{
        GlobalSystemMediaTransportControlsSessionManager as Manager,
        GlobalSystemMediaTransportControlsSessionPlaybackStatus as Status,
    },
    Win32::{
        Foundation::{FILETIME, HWND, RECT},
        Graphics::Gdi::{
            CombineRgn, CreateRectRgn, CreateRoundRectRgn, DeleteObject, HGDIOBJ, RGN_OR,
            SetWindowRgn,
        },
        System::{
            SystemInformation::{GlobalMemoryStatusEx, MEMORYSTATUSEX},
            Threading::GetSystemTimes,
        },
        UI::{Shell::ShellExecuteW, WindowsAndMessaging::*},
    },
    core::{HSTRING, PCWSTR, w},
};

#[derive(Default)]
pub struct Monitor(Option<(u64, u64)>);
impl Monitor {
    pub fn sample(&mut self) -> Result<Value> {
        let mut mem = MEMORYSTATUSEX {
            dwLength: std::mem::size_of::<MEMORYSTATUSEX>() as u32,
            ..Default::default()
        };
        let (mut idle, mut kernel, mut user) = (
            FILETIME::default(),
            FILETIME::default(),
            FILETIME::default(),
        );
        unsafe {
            GlobalMemoryStatusEx(&mut mem)?;
            GetSystemTimes(Some(&mut idle), Some(&mut kernel), Some(&mut user))?;
        }
        let ticks = |t: FILETIME| ((t.dwHighDateTime as u64) << 32) + t.dwLowDateTime as u64;
        let idle = ticks(idle);
        let total = ticks(kernel) + ticks(user);
        let cpu = self.0.replace((idle, total)).and_then(|(i, t)| {
            let elapsed = total.checked_sub(t)?;
            let busy = elapsed.saturating_sub(idle.saturating_sub(i));
            busy.saturating_mul(100).checked_div(elapsed)
        });
        Ok(json!({"ram":mem.dwMemoryLoad, "cpu":cpu}))
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Player {
    Prev,
    Toggle,
    Next,
}
pub fn media(action: Option<Player>) -> Result<Value> {
    let s = Manager::RequestAsync()?.join()?.GetCurrentSession()?;
    if let Some(action) = action {
        let command = match action {
            Player::Prev => s.TrySkipPreviousAsync(),
            Player::Next => s.TrySkipNextAsync(),
            Player::Toggle => s.TryTogglePlayPauseAsync(),
        }?;
        ensure!(command.join()?, "Плеер не поддерживает эту команду");
    }
    let playing = s.GetPlaybackInfo()?.PlaybackStatus()? == Status::Playing;
    let props = s.TryGetMediaPropertiesAsync()?.join()?;
    let clean = |v: HSTRING| {
        v.to_string_lossy()
            .chars()
            .filter(|c| !c.is_control())
            .take(120)
            .collect::<String>()
    };
    Ok(json!({"title":clean(props.Title()?),"artist":clean(props.Artist()?),"playing":playing}))
}

pub fn browser() -> Result<std::path::PathBuf> {
    use std::{ffi::OsString, os::windows::ffi::OsStringExt};
    use windows::{
        Win32::UI::Shell::{ASSOCF_IS_PROTOCOL, ASSOCSTR_EXECUTABLE, AssocQueryStringW},
        core::PWSTR,
    };
    let mut buffer = vec![0u16; 32768];
    let mut len = buffer.len() as u32;
    unsafe {
        AssocQueryStringW(
            ASSOCF_IS_PROTOCOL,
            ASSOCSTR_EXECUTABLE,
            w!("https"),
            w!("open"),
            Some(PWSTR(buffer.as_mut_ptr())),
            &mut len,
        )
        .ok()?;
    }
    ensure!(
        len > 1 && (len as usize) <= buffer.len(),
        "Укажите браузер по умолчанию в Windows"
    );
    let path = std::path::PathBuf::from(OsString::from_wide(&buffer[..len as usize - 1]));
    ensure!(
        path.is_absolute()
            && path.is_file()
            && path
                .extension()
                .is_some_and(|ext| ext.eq_ignore_ascii_case("exe")),
        "Браузер недоступен"
    );
    Ok(path)
}

pub fn launch(app: App) -> Result<()> {
    let win = std::env::var_os("SystemRoot")
        .map(std::path::PathBuf::from)
        .context("Windows")?;
    let sys = win.join("System32");
    let file = match app {
        App::Files => win.join("explorer.exe"),
        App::Web => browser()?,
        App::Notes => sys.join("notepad.exe"),
        App::Settings => "ms-settings:".into(),
        App::Calculator => sys.join("calc.exe"),
        App::Paint => sys.join("mspaint.exe"),
        App::Terminal => sys.join("cmd.exe"),
        App::Taskmgr => sys.join("Taskmgr.exe"),
        App::Photos => "ms-photos:".into(),
        App::Audio => "mswindowsmusic:".into(),
        App::Local1 | App::Local2 | App::Local3 | App::Local4 => {
            anyhow::bail!("Назначьте программу")
        }
    };
    let h = HSTRING::from(file.as_os_str());
    let dir = HSTRING::from(sys.as_os_str());
    let result =
        unsafe { ShellExecuteW(None, w!("open"), &h, PCWSTR::null(), &dir, SW_SHOWNORMAL) };
    ensure!(result.0 as isize > 32, "Приложение не найдено");
    Ok(())
}

pub fn area() -> Result<RECT> {
    let mut r = RECT::default();
    unsafe {
        SystemParametersInfoW(
            SPI_GETWORKAREA,
            0,
            Some((&mut r as *mut RECT).cast()),
            SYSTEM_PARAMETERS_INFO_UPDATE_FLAGS(0),
        )?;
    }
    ensure!(r.right > r.left && r.bottom > r.top);
    Ok(r)
}

pub fn region(hwnd: HWND, rects: &[[i32; 5]]) -> Result<()> {
    let r = area()?;
    let (width, height) = (r.right - r.left, r.bottom - r.top);
    ensure!(
        rects.len() <= 8
            && rects.iter().all(|[x, y, w, h, round]| *x >= -4
                && *y >= -4
                && *w > 0
                && *h > 0
                && *w <= width + 8
                && *h <= height + 8
                && *x <= width
                && *y <= height
                && (0..=1024).contains(round)),
        "Размер виджета вышел за пределы экрана"
    );
    unsafe {
        let union = CreateRectRgn(0, 0, 0, 0);
        ensure!(!union.0.is_null());
        for &[x, y, w, h, round] in rects {
            let item = CreateRoundRectRgn(x, y, x + w + 1, y + h + 1, round, round);
            let added = CombineRgn(Some(union), Some(union), Some(item), RGN_OR);
            let _ = DeleteObject(HGDIOBJ(item.0));
            if added.0 == 0 {
                let _ = DeleteObject(HGDIOBJ(union.0));
                anyhow::bail!("Область экрана недоступна");
            }
        }
        // On success ownership passes to the window manager.
        if SetWindowRgn(hwnd, Some(union), true) == 0 {
            let _ = DeleteObject(HGDIOBJ(union.0));
            anyhow::bail!("Не удалось показать панель")
        }
        #[cfg(feature = "verify")]
        {
            use windows::Win32::Graphics::Gdi::{GetWindowRgn, PtInRegion};
            let check = CreateRectRgn(0, 0, 0, 0);
            let clipped = GetWindowRgn(hwnd, check).0 > 0
                && rects
                    .iter()
                    .all(|[x, y, w, h, _]| PtInRegion(check, x + w / 2, y + h / 2).as_bool())
                && !PtInRegion(check, width - 1, height - 1).as_bool();
            let _ = DeleteObject(HGDIOBJ(check.0));
            ensure!(clipped, "Invalid Win32 clipping region");
        }
    }
    Ok(())
}

pub const CITIES: [(&str, &str); 20] = [
    ("Москва", "55.75&longitude=37.62"),
    ("Санкт-Петербург", "59.94&longitude=30.32"),
    ("Казань", "55.79&longitude=49.12"),
    ("Екатеринбург", "56.84&longitude=60.61"),
    ("Новосибирск", "55.03&longitude=82.92"),
    ("Краснодар", "45.04&longitude=38.98"),
    ("Сочи", "43.59&longitude=39.72"),
    ("Самара", "53.20&longitude=50.15"),
    ("Владивосток", "43.12&longitude=131.89"),
    ("Калининград", "54.71&longitude=20.51"),
    ("Минск", "53.90&longitude=27.56"),
    ("Киев", "50.45&longitude=30.52"),
    ("Алматы", "43.24&longitude=76.93"),
    ("Астана", "51.17&longitude=71.45"),
    ("Тбилиси", "41.72&longitude=44.78"),
    ("Ереван", "40.18&longitude=44.51"),
    ("Берлин", "52.52&longitude=13.40"),
    ("Лондон", "51.51&longitude=-0.13"),
    ("Нью-Йорк", "40.71&longitude=-74.01"),
    ("Токио", "35.68&longitude=139.65"),
];
pub fn weather(city: usize) -> Result<Value> {
    let (name, coords) = CITIES.get(city).context("Выберите город")?;
    let url = format!(
        "https://api.open-meteo.com/v1/forecast?latitude={coords}&current=temperature_2m,weather_code"
    );
    let agent: ureq::Agent = ureq::Agent::config_builder()
        .max_redirects(0)
        .timeout_global(Some(Duration::from_secs(8)))
        .build()
        .into();
    let data = agent
        .get(&url)
        .call()?
        .body_mut()
        .with_config()
        .limit(32_768)
        .read_to_vec()?;
    weather_value(name, &data)
}
fn weather_value(name: &str, data: &[u8]) -> Result<Value> {
    let v: Value = serde_json::from_slice(data)?;
    let temp = v["current"]["temperature_2m"]
        .as_f64()
        .context("temperature")?;
    let code = v["current"]["weather_code"].as_u64().context("weather")?;
    ensure!((-100.0..100.0).contains(&temp) && code <= 99);
    Ok(json!({"name":name,"temp":temp.round() as i32,"code":code}))
}
#[cfg(test)]
mod tests {
    #[test]
    #[ignore = "Uses a public weather service"]
    fn weather_service() -> anyhow::Result<()> {
        let value = super::weather(17)?;
        assert!(value["temp"].is_i64() && value["code"].is_u64());
        Ok(())
    }
    #[test]
    fn temperatures() {
        assert_eq!(
            super::weather_value(
                "Москва",
                br#"{"current":{"temperature_2m":-4.9,"weather_code":71}}"#
            )
            .unwrap()["temp"],
            -5
        );
        assert!(super::weather_value("?", b"{}").is_err());
    }
    #[test]
    fn windows_reads() {
        let mut mon = super::Monitor::default();
        assert!(mon.sample().unwrap()["ram"].as_u64().unwrap() <= 100);
        std::thread::sleep(std::time::Duration::from_millis(100));
        assert!(mon.sample().unwrap()["cpu"].as_u64().unwrap() <= 100);
        super::area().unwrap();
    }
}
