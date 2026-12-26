#![cfg_attr(
    all(not(debug_assertions), not(feature = "verify")),
    windows_subsystem = "windows"
)]
mod shortcuts;
mod system;
mod theme;
mod view;
mod wallpaper;
include!(concat!(env!("OUT_DIR"), "/embedded.rs"));

use anyhow::{Context, Result, ensure};
use rfd::{FileDialog, MessageButtons, MessageDialog, MessageDialogResult, MessageLevel};
use serde::Deserialize;
use serde_json::{Value, json};
use std::{
    fs,
    path::{Path, PathBuf},
    sync::{
        Arc,
        atomic::{AtomicBool, Ordering},
    },
    thread,
    time::{Duration, Instant},
};
use system::{CITIES, Player};
use tao::{
    dpi::{LogicalSize, PhysicalPosition, PhysicalSize},
    event::{Event, WindowEvent},
    event_loop::{ControlFlow, EventLoopBuilder, EventLoopProxy, EventLoopWindowTarget},
    platform::windows::{WindowBuilderExtWindows, WindowExtWindows},
    window::{Icon, Theme as WindowTheme, WindowBuilder},
};
use theme::{App, Kind, Theme, atomic};
use view::Surface;
use wallpaper::{Session, Windows};
use windows::Win32::{
    Foundation::HWND,
    System::Com::{COINIT_MULTITHREADED, CoInitializeEx},
};

type Proxy = EventLoopProxy<Message>;
type Target = EventLoopWindowTarget<Message>;

enum Message {
    Ipc(bool, String),
    Drop(Vec<PathBuf>),
    Drag(bool),
    Tick(Value),
    Media(Value),
    PlayerFailed,
    Weather(usize, Value),
    #[cfg(feature = "verify")]
    Captured(bool),
}

#[derive(Deserialize)]
#[serde(tag = "cmd", rename_all = "camelCase", deny_unknown_fields)]
enum Studio {
    Ready,
    Drag,
    Minimize,
    Maximize,
    Quit,
    Open {
        wall: bool,
    },
    Export {
        theme: Theme,
        preview: String,
    },
    Draft {
        theme: Theme,
    },
    Store {
        theme: Theme,
    },
    Load {
        slot: u8,
    },
    Forget {
        slot: u8,
    },
    Apply {
        theme: Theme,
        wall: bool,
    },
    Stop,
    City {
        index: Option<usize>,
    },
    Listen {
        music: bool,
    },
    Bind {
        index: usize,
        clear: bool,
    },
    #[cfg(feature = "verify")]
    Probe {
        op: String,
    },
}
#[derive(Deserialize)]
#[serde(tag = "cmd", rename_all = "camelCase", deny_unknown_fields)]
enum Panel {
    Ready,
    Shape { rects: Vec<[i32; 5]> },
    Launch { app: App },
    Editor,
    Player { action: Player },
}

fn background(proxy: Proxy, listen: Arc<AtomicBool>) {
    let metrics = proxy.clone();
    thread::spawn(move || {
        let mut data = system::Monitor::default();
        let _ = data.sample();
        thread::sleep(Duration::from_millis(450));
        loop {
            if let Ok(value) = data.sample()
                && metrics.send_event(Message::Tick(value)).is_err()
            {
                break;
            }
            thread::sleep(Duration::from_secs(2))
        }
    });
    thread::spawn(move || {
        unsafe {
            let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        }
        loop {
            if listen.load(Ordering::Relaxed) {
                let item = system::media(None).unwrap_or_default();
                if proxy.send_event(Message::Media(item)).is_err() {
                    break;
                }
            }
            thread::sleep(Duration::from_millis(2200))
        }
    });
}

fn slot_path(root: &Path, slot: u8) -> Result<PathBuf> {
    ensure!(slot < 12);
    Ok(root.join(format!("look-{slot}.json")))
}
fn catalog(root: &Path) -> Value {
    let mut list = vec![];
    for slot in 0..12u8 {
        if let Ok(path) = slot_path(root, slot)
            && let Ok(theme) = Theme::read(&path)
        {
            let thumb = if theme.image.is_some() {
                use base64::Engine;
                theme
                    .background()
                    .ok()
                    .and_then(|b| {
                        image::load_from_memory_with_format(&b, image::ImageFormat::Jpeg).ok()
                    })
                    .and_then(|img| {
                        let mut data = Vec::new();
                        image::codecs::jpeg::JpegEncoder::new(&mut data)
                            .encode_image(&img.thumbnail(240, 150))
                            .ok()?;
                        Some(format!(
                            "data:image/jpeg;base64,{}",
                            base64::engine::general_purpose::STANDARD.encode(data)
                        ))
                    })
            } else {
                None
            };
            list.push(
                json!({"slot":slot,"name":theme.name,"wallpaper":theme.wallpaper,"thumb":thumb}),
            )
        }
    }
    json!(list)
}

struct State {
    studio: Surface,
    panel: Option<Surface>,
    proxy: Proxy,
    root: PathBuf,
    launch_file: Option<PathBuf>,
    session: Session<Windows>,
    programs: shortcuts::Shortcuts,
    applied: Option<Theme>,
    panel_ready: bool,
    projection: bool,
    city: Option<usize>,
    weather: Value,
    metrics: Value,
    work_size: (i32, i32),
    checked: Option<Instant>,
    music: Arc<AtomicBool>,
    listen: bool,
    #[cfg(feature = "verify")]
    proof: usize,
}

impl State {
    fn notify(&self, event: &str, data: Value) {
        self.studio.send(event, data.clone());
        if let Some(panel) = &self.panel
            && self.projection
        {
            panel.send(event, data)
        }
    }
    fn error(&self, err: anyhow::Error) {
        if cfg!(feature = "verify") {
            eprintln!("Error {err:#}")
        }
        self.studio.send("error", json!(err.to_string()));
    }
    fn refresh(&mut self) {
        if let Some(index) = self.city
            && self
                .checked
                .is_none_or(|t| t.elapsed() > Duration::from_secs(1800))
        {
            self.checked = Some(Instant::now());
            let proxy = self.proxy.clone();
            thread::spawn(move || {
                let data = system::weather(index)
                    .unwrap_or_else(|_| json!({"error":true,"name":CITIES[index].0}));
                let _ = proxy.send_event(Message::Weather(index, data));
            });
        }
    }
    fn listening(&self) {
        self.music.store(
            self.listen || self.applied.as_ref().is_some_and(|t| t.has(Kind::Music)),
            Ordering::Relaxed,
        )
    }
    fn sync(&self) {
        if self.panel_ready
            && self.projection
            && let (Some(panel), Some(t)) = (&self.panel, &self.applied)
        {
            panel.send("labels", json!(self.programs.labels()));
            panel.send("theme", json!(t));
            panel.send("weather", self.weather.clone());
            panel.send("metrics", self.metrics.clone());
        }
        let name = self.applied.as_ref().map(|t| &t.name);
        self.studio
            .send("active", json!({"name":name,"wall":self.session.pending()}));
        self.listening();
    }
    fn apply(&mut self, target: &Target, theme: Theme, wall: bool) -> Result<()> {
        theme.check()?;
        ensure!(wall || theme.visible(), "Включите хотя бы один виджет");
        if self.panel.is_none() && theme.visible() {
            let r = system::area()?;
            let window = WindowBuilder::new()
                .with_title("RustDeskForge Widgets")
                .with_visible(false)
                .with_focused(false)
                .with_decorations(false)
                .with_resizable(false)
                .with_transparent(true)
                .with_skip_taskbar(true)
                .with_drag_and_drop(false)
                .with_always_on_bottom(true)
                .with_position(panel_position(r))
                .with_inner_size(PhysicalSize::new(
                    (r.right - r.left) as u32,
                    (r.bottom - r.top) as u32,
                ))
                .build(target)?;
            self.panel = Some(Surface::new(window, &self.root, true, self.proxy.clone())?);
            self.panel_ready = false;
        }
        if wall {
            ensure!(
                !cfg!(feature = "verify"),
                "Wallpaper changes disabled in tests"
            );
            self.session.apply(&theme.background()?)?;
        } else if self.session.pending() {
            self.session.restore()?
        }
        self.projection = theme.visible();
        if !self.projection
            && let Some(p) = &self.panel
        {
            p.window.set_visible(false);
            p.send("hide", Value::Null);
        }
        self.applied = Some(theme);
        self.sync();
        Ok(())
    }
    fn stop(&mut self) -> Result<()> {
        if let Some(view) = &self.panel {
            view.window.set_visible(false);
            #[cfg(feature = "verify")]
            {
                ensure!(!view.window.is_visible(), "Widget window did not hide");
                println!("Panel hidden");
            }
            view.send("hide", Value::Null);
        }
        self.projection = false;
        self.applied = None;
        let result = self.session.restore();
        self.sync();
        result
    }
    fn show(&self) {
        self.studio.window.set_minimized(false);
        self.studio.window.set_focus();
    }
    fn close(&mut self, flow: &mut ControlFlow) {
        if let Err(e) = self.stop() {
            self.show();
            let prompt = format!(
                "Не удалось вернуть обои. {e}\n\nЗакрыть программу и повторить при следующем запуске?"
            );
            let answer = MessageDialog::new()
                .set_title("RustDeskForge")
                .set_description(prompt)
                .set_level(MessageLevel::Warning)
                .set_buttons(MessageButtons::YesNo)
                .set_parent(&self.studio.window)
                .show();
            if answer != MessageDialogResult::Yes {
                return;
            }
        }
        *flow = ControlFlow::Exit;
    }
    fn panel_command(&mut self, msg: Panel) -> Result<()> {
        match msg {
            Panel::Ready => {
                self.panel_ready = true;
                self.sync();
            }
            _ if !self.projection => {}
            Panel::Shape { rects } => {
                if let Some(panel) = &self.panel {
                    let hwnd = HWND(panel.window.hwnd() as _);
                    system::region(hwnd, &rects)?;
                    // Keep the visibility flags in sync with Tao so the next hide takes effect.
                    if !panel.window.is_visible() {
                        panel.window.set_visible(true);
                    }
                    if cfg!(feature = "verify") {
                        ensure!(panel.window.is_visible(), "Widget window did not show");
                        println!("Panel clipped to {} regions", rects.len());
                        self.studio.send("clipped", json!(rects));
                    }
                }
            }
            Panel::Editor => self.show(),
            Panel::Launch { app } => {
                if !cfg!(feature = "verify") {
                    if app
                        .local()
                        .is_some_and(|i| self.programs.labels()[i].is_none())
                    {
                        self.show();
                        self.studio.send("configure", json!("dock"));
                    } else {
                        self.programs.launch(app)?
                    }
                }
            }
            Panel::Player { action } => {
                let proxy = self.proxy.clone();
                if !cfg!(feature = "verify") {
                    thread::spawn(move || {
                        unsafe {
                            let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
                        }
                        let m = system::media(Some(action))
                            .map(Message::Media)
                            .unwrap_or(Message::PlayerFailed);
                        let _ = proxy.send_event(m);
                    });
                }
            }
        }
        Ok(())
    }
    fn open(&self, path: &Path, wall: bool) -> Result<()> {
        let imported = theme::import(path, wall)?;
        self.studio.send("import", json!(imported));
        Ok(())
    }
    fn export(&self, theme: Theme, preview: String) -> Result<()> {
        let data = theme::export(&theme, &preview)?;
        #[cfg(not(feature = "verify"))]
        let Some(file) = ({
            let name: String = theme
                .name
                .chars()
                .filter(|c| c.is_alphanumeric() || " _-".contains(*c))
                .collect();
            FileDialog::new()
                .set_parent(&self.studio.window)
                .add_filter("RustDeskForge PNG", &["png"])
                .set_file_name(format!("RustDeskForge - {}.png", name.trim()))
                .save_file()
        }) else {
            self.studio.send("cancel", Value::Null);
            return Ok(());
        };
        #[cfg(feature = "verify")]
        let file = self.root.join(format!("sample-{}.png", theme.wallpaper));
        ensure!(
            file.extension()
                .is_some_and(|x| x.eq_ignore_ascii_case("png")),
            "Используйте расширение .png"
        );
        atomic(&file, &data)?;
        self.studio.send(
            "exported",
            json!(file.file_name().unwrap_or_default().to_string_lossy()),
        );
        Ok(())
    }
    fn command(&mut self, target: &Target, msg: Studio, flow: &mut ControlFlow) -> Result<()> {
        let win = &self.studio.window;
        match msg {
            Studio::Ready => {
                self.studio.send("screen", json!(self.work_size));
                let draft = Theme::read(&self.root.join("draft.json")).ok();
                let cities = CITIES.map(|v| v.0);
                self.studio.send("init",json!({"theme":draft,"cities":cities,"city":self.city,"list":catalog(&self.root)}));
                self.sync();
                self.studio.send("labels", json!(self.programs.labels()));
                self.studio.send("metrics", self.metrics.clone());
                self.studio.send("weather", self.weather.clone());
                if let Some(f) = self.launch_file.take() {
                    self.open(&f, false)?;
                }
            }
            Studio::Drag => {
                let _ = win.drag_window();
            }
            Studio::Minimize => win.set_minimized(true),
            Studio::Maximize => win.set_maximized(!win.is_maximized()),
            Studio::Quit => self.close(flow),
            Studio::Open { wall } => {
                if let Some(file) = FileDialog::new()
                    .set_parent(win)
                    .add_filter("PNG, JPG, WebP", &["png", "jpg", "jpeg", "webp"])
                    .pick_file()
                {
                    self.open(&file, wall)?;
                }
            }
            Studio::Draft { theme } => {
                theme.check()?;
                atomic(&self.root.join("draft.json"), &serde_json::to_vec(&theme)?)?;
            }
            Studio::Store { theme } => {
                theme.check()?;
                let dest = (0..12)
                    .filter_map(|s| slot_path(&self.root, s).ok())
                    .find(|p| !p.exists())
                    .context("В библиотеке 12 тем. Экспортируйте одну в PNG и освободите место")?;
                atomic(&dest, &serde_json::to_vec(&theme)?)?;
                self.studio
                    .send("library", json!({"saved":true,"list":catalog(&self.root)}));
            }
            Studio::Load { slot } => self.studio.send(
                "import",
                json!({"theme":Theme::read(&slot_path(&self.root,slot)?)?}),
            ),
            Studio::Forget { slot } => {
                fs::remove_file(slot_path(&self.root, slot)?)?;
                self.studio
                    .send("library", json!({"saved":false,"list":catalog(&self.root)}));
            }
            Studio::Export { theme, preview } => self.export(theme, preview)?,
            Studio::Apply { theme, wall } => self.apply(target, theme, wall)?,
            Studio::Stop => self.stop()?,
            Studio::Bind { index, clear } => {
                ensure!(index < 4);
                let path = if clear {
                    None
                } else {
                    let Some(p) = FileDialog::new()
                        .set_title("Выберите программу для панели RustDeskForge")
                        .set_parent(win)
                        .add_filter("Программа Windows", &["exe"])
                        .pick_file()
                    else {
                        return Ok(());
                    };
                    Some(p)
                };
                self.programs.set(&self.root, index, path)?;
                self.notify("labels", json!(self.programs.labels()));
            }
            Studio::Listen { music } => {
                self.listen = music;
                self.listening();
            }
            Studio::City { index } => {
                ensure!(index.is_none_or(|n| n < CITIES.len()));
                atomic(&self.root.join("city.json"), &serde_json::to_vec(&index)?)?;
                self.city = index;
                self.checked = None;
                self.weather = Value::Null;
                self.notify("weather", Value::Null);
                self.refresh();
            }
            #[cfg(feature = "verify")]
            Studio::Probe { op } => self.probe(op, flow)?,
        }
        Ok(())
    }
    #[cfg(feature = "verify")]
    fn probe(&mut self, op: String, flow: &mut ControlFlow) -> Result<()> {
        println!("probe {op}");
        match op.as_str() {
            "panel" => {
                let p = self.panel.as_ref().context("panel")?;
                view::capture(p, &self.root.join("panel.png"), self.proxy.clone())?;
            }
            "capture" => {
                let file = self.root.join(format!("view-{}.png", self.proof));
                self.proof += 1;
                view::capture(&self.studio, &file, self.proxy.clone())?;
            }
            "small" => self
                .studio
                .window
                .set_inner_size(LogicalSize::new(960., 640.)),
            "large" => self
                .studio
                .window
                .set_inner_size(LogicalSize::new(1440., 900.)),
            "read" => self.open(&self.root.join("sample-0.png"), false)?,
            "photo" => self.open(&self.root.join("sample-0.png"), true)?,
            "done" => {
                self.close(flow);
                fs::write(self.root.join("passed.txt"), "OK")?
            }
            "fail" => self.close(flow),
            _ => {}
        }
        Ok(())
    }
    fn event(&mut self, t: &Target, m: Message, cf: &mut ControlFlow) -> Result<()> {
        match m {
            Message::Ipc(true, s) => self.panel_command(serde_json::from_str(&s)?)?,
            Message::Ipc(false, s) => self.command(t, serde_json::from_str(&s)?, cf)?,
            Message::Drag(over) => self.studio.send("drag", json!(over)),
            Message::Drop(paths) => {
                self.studio.send("drag", json!(false));
                ensure!(paths.len() == 1, "Перетащите один файл");
                self.open(&paths[0], false)?;
            }
            Message::Tick(value) => {
                self.metrics = value.clone();
                self.notify("metrics", value);
                self.refresh();
                if let Ok(r) = system::area() {
                    let size = (r.right - r.left, r.bottom - r.top);
                    if size != self.work_size {
                        self.work_size = size;
                        self.studio.send("screen", json!(size));
                    }
                    if self.projection
                        && let Some(p) = &self.panel
                    {
                        let physical = PhysicalSize::new(size.0 as u32, size.1 as u32);
                        let pos = panel_position(r);
                        if p.window.outer_position().is_ok_and(|at| at != pos) {
                            p.window.set_outer_position(pos);
                        }
                        if p.window.inner_size() != physical {
                            p.window.set_inner_size(physical);
                        }
                    }
                }
            }
            Message::Media(v) => self.notify("media", v),
            Message::PlayerFailed => self.notify("notice", json!("Команда плеера недоступна")),
            Message::Weather(i, v) => {
                if Some(i) == self.city {
                    self.weather = v.clone();
                    self.notify("weather", v)
                }
            }
            #[cfg(feature = "verify")]
            Message::Captured(ok) => self.studio.send("captured", json!(ok)),
        }
        Ok(())
    }
}

fn panel_position(r: windows::Win32::Foundation::RECT) -> PhysicalPosition<i32> {
    if cfg!(feature = "verify") {
        PhysicalPosition::new(-20000, -20000)
    } else {
        PhysicalPosition::new(r.left, r.top)
    }
}

fn run() -> Result<()> {
    let root = if cfg!(feature = "verify") {
        PathBuf::from(std::env::var_os("FORGE_TEST_DIR").context("FORGE_TEST_DIR")?)
    } else {
        dirs::data_local_dir()
            .context("Нет LocalAppData")?
            .join("RustDeskForge")
    };
    fs::create_dir_all(&root)?;
    let guard = fs::OpenOptions::new()
        .create(true)
        .truncate(false)
        .read(true)
        .write(true)
        .open(root.join("instance.lock"))?;
    guard
        .try_lock()
        .context("RustDeskForge уже открыт. Перетащите файл в окно редактора")?;
    let events = EventLoopBuilder::<Message>::with_user_event().build();
    let proxy = events.create_proxy();
    let img = image::load_from_memory(include_bytes!("../assets/mark.png"))?.into_rgba8();
    let icon = Icon::from_rgba(img.into_raw(), 256, 256)?;
    let monitor = events.primary_monitor().context("Нет экрана")?;
    let scale = monitor.scale_factor();
    let rect = system::area()?;
    let (w, h) = (
        f64::from(rect.right - rect.left) / scale,
        f64::from(rect.bottom - rect.top) / scale,
    );
    let width = (w - 60.).clamp(920., 1440.).min(w);
    let height = (h - 52.).clamp(620., 920.).min(h);
    let mut builder = WindowBuilder::new()
        .with_title("RustDeskForge")
        .with_theme(Some(WindowTheme::Dark))
        .with_window_icon(Some(icon))
        .with_drag_and_drop(false)
        .with_decorations(false)
        .with_undecorated_shadow(true)
        .with_inner_size(LogicalSize::new(width, height))
        .with_min_inner_size(LogicalSize::new(900.0_f64.min(w), 600.0_f64.min(h)))
        .with_position(PhysicalPosition::new(
            rect.left + ((w - width) * scale / 2.) as i32,
            rect.top + ((h - height) * scale / 2.) as i32,
        ));
    if cfg!(feature = "verify") {
        builder = builder
            .with_position(PhysicalPosition::new(-20000, -20000))
            .with_focused(false)
            .with_inner_size(LogicalSize::new(1360., 850.))
            .with_skip_taskbar(true);
    }
    let win = builder.build(&events)?;
    let studio = Surface::new(win, &root, false, proxy.clone())?;
    let session = Session::new(Windows, &root);
    #[cfg(feature = "verify")]
    {
        use wallpaper::Desktop;
        println!("Default browser resolved {}", system::browser().is_ok());
        println!(
            "Static wallpaper allowed {}",
            session.backend.check_static().is_ok()
        );
        println!(
            "Windows wallpaper readable {}",
            session.backend.read().is_ok()
        );
    }
    let city = theme::limited(&root.join("city.json"), 50)
        .ok()
        .and_then(|b| serde_json::from_slice::<usize>(&b).ok())
        .filter(|i| *i < CITIES.len());
    let music = Arc::new(AtomicBool::new(false));
    background(proxy.clone(), music.clone());
    let mut state = State {
        programs: shortcuts::Shortcuts::load(&root),
        root,
        studio,
        panel: None,
        session,
        proxy,
        applied: None,
        panel_ready: false,
        projection: false,
        music,
        listen: false,
        city,
        weather: Value::Null,
        metrics: Value::Null,
        work_size: (rect.right - rect.left, rect.bottom - rect.top),
        checked: None,
        launch_file: std::env::args_os().nth(1).map(PathBuf::from),
        #[cfg(feature = "verify")]
        proof: 0,
    };
    #[cfg(feature = "verify")]
    let start = Instant::now();
    events.run(move |e, t, cf| {
        let _keep = &guard;
        *cf = ControlFlow::Wait;
        #[cfg(feature = "verify")]
        if start.elapsed() > Duration::from_secs(75) {
            eprintln!("Test timeout");
            *cf = ControlFlow::Exit;
            return;
        }
        match e {
            Event::UserEvent(m) => {
                if let Err(err) = state.event(t, m, cf) {
                    state.error(err)
                }
            }
            Event::WindowEvent {
                event: WindowEvent::CloseRequested,
                window_id,
                ..
            } => {
                if window_id == state.studio.window.id() {
                    state.close(cf);
                } else if let Err(e) = state.stop() {
                    state.error(e)
                }
            }
            _ => {}
        }
    })
}

#[cfg(test)]
#[test]
fn separate_panel_and_studio_commands() {
    for cmd in [
        r#"{"cmd":"launch","app":"files"}"#,
        r#"{"cmd":"player","action":"toggle"}"#,
    ] {
        assert!(serde_json::from_str::<Panel>(cmd).is_ok());
        assert!(serde_json::from_str::<Studio>(cmd).is_err());
    }
    for cmd in [r#"{"cmd":"quit"}"#, r#"{"cmd":"open","wall":true}"#] {
        assert!(serde_json::from_str::<Studio>(cmd).is_ok());
        assert!(serde_json::from_str::<Panel>(cmd).is_err());
    }
    assert!(serde_json::from_str::<Panel>(r#"{"cmd":"launch","app":"web","arg":"path"}"#).is_err());
    assert!(
        serde_json::from_str::<Studio>(r#"{"cmd":"bind","index":1,"clear":false,"path":"x"}"#)
            .is_err()
    );
}

fn main() {
    if let Err(err) = run() {
        if cfg!(feature = "verify") {
            eprintln!("{err:#}");
            std::process::exit(1);
        }
        MessageDialog::new()
            .set_title("RustDeskForge")
            .set_description(format!("{err:#}"))
            .set_level(MessageLevel::Error)
            .show();
    }
}
