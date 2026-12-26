use crate::{Message, asset};
use anyhow::Result;
use serde_json::Value;
use std::{borrow::Cow, path::Path};
use tao::{event_loop::EventLoopProxy, window::Window};
use wry::{
    DragDropEvent, NewWindowResponse, WebContext, WebView, WebViewBuilder,
    WebViewBuilderExtWindows, http::Response,
};

pub struct Surface {
    pub web: WebView,
    pub window: Window,
    _profile: WebContext,
}
const LIMIT: usize = 24 * 1024 * 1024;
const POLICY: &str = concat!(
    "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; ",
    "img-src 'self' data:; connect-src 'self'; base-uri 'none'; ",
    "frame-src 'none'; form-action 'none'"
);

fn app_page(url: &str) -> bool {
    matches!(
        url,
        "https://forge.localhost/"
            | "forge://localhost/"
            | "forge://localhost"
            | "https://forge.localhost"
    )
}

#[cfg(test)]
#[test]
fn accepts_only_local_app_pages() {
    assert!(app_page("https://forge.localhost/"));
    for input in [
        "file:///C:/test",
        "https://forge.localhost.example.org/",
        "https://forge.localhost/@x",
        "about:blank",
    ] {
        assert!(!app_page(input));
    }
}
impl Surface {
    pub fn new(
        window: Window,
        root: &Path,
        live: bool,
        proxy: EventLoopProxy<Message>,
    ) -> Result<Self> {
        let mut profile = WebContext::new(Some(root.join(if live { "panel" } else { "studio" })));
        let commands = proxy.clone();
        let builder = WebViewBuilder::new_with_web_context(&mut profile)
            .with_custom_protocol("forge".into(), move |_, req| {
                let path = req.uri().path();
                let res = asset(if path == "/" { "/index.html" } else { path });
                let (mime, bytes) = res.unwrap_or(("text/plain", b"Missing"));
                Response::builder()
                    .status(if res.is_some() { 200 } else { 404 })
                    .header("Content-Type", mime)
                    .header("Cache-Control", "no-store")
                    .header("X-Content-Type-Options", "nosniff")
                    .header("Content-Security-Policy", POLICY)
                    .body(Cow::Borrowed(bytes))
                    .expect("static response")
            })
            .with_https_scheme(true)
            .with_navigation_handler(|s| app_page(&s))
            .with_new_window_req_handler(|_, _| NewWindowResponse::Deny)
            .with_download_started_handler(|_, _| false)
            .with_default_context_menus(false)
            .with_browser_accelerator_keys(false)
            .with_devtools(false)
            .with_focused(!live)
            .with_initialization_script(format!(
                "window.live={live};window.verify={};",
                cfg!(feature = "verify")
            ))
            .with_ipc_handler(move |req| {
                if !app_page(&req.uri().to_string()) {
                    return;
                }
                let data = req.into_body();
                if data.len() <= LIMIT {
                    let _ = commands.send_event(Message::Ipc(live, data));
                }
            })
            .with_drag_drop_handler(move |event| {
                if !live {
                    match event {
                        DragDropEvent::Drop { paths, .. } => {
                            let _ = proxy.send_event(Message::Drop(paths));
                        }
                        DragDropEvent::Enter { .. } => {
                            let _ = proxy.send_event(Message::Drag(true));
                        }
                        DragDropEvent::Leave => {
                            let _ = proxy.send_event(Message::Drag(false));
                        }
                        _ => {}
                    }
                }
                true
            })
            .with_url("forge://localhost/");
        let web = if live {
            builder.with_transparent(true)
        } else {
            builder.with_background_color((19, 20, 23, 255))
        }
        .build(&window)?;
        Ok(Self {
            web,
            window,
            _profile: profile,
        })
    }
    pub fn send(&self, event: &str, value: Value) {
        if let Ok(data) = serde_json::to_string(&(event, value)) {
            let _ = self
                .web
                .evaluate_script(&format!("window.receive?.(...{data})"));
        }
    }
}

#[cfg(feature = "verify")]
pub fn capture(view: &Surface, path: &Path, proxy: EventLoopProxy<Message>) -> Result<()> {
    use webview2_com::{
        CapturePreviewCompletedHandler,
        Microsoft::Web::WebView2::Win32::COREWEBVIEW2_CAPTURE_PREVIEW_IMAGE_FORMAT_PNG as PNG,
    };
    use windows::{
        Win32::{
            System::Com::{STGM_CREATE, STGM_SHARE_EXCLUSIVE, STGM_WRITE},
            UI::Shell::SHCreateStreamOnFileEx,
        },
        core::HSTRING,
    };
    use wry::WebViewExtWindows;
    unsafe {
        let web = view.web.controller().CoreWebView2()?;
        let file = SHCreateStreamOnFileEx(
            &HSTRING::from(path.as_os_str()),
            (STGM_CREATE | STGM_WRITE | STGM_SHARE_EXCLUSIVE).0,
            0,
            true,
            None,
        )?;
        let handler = CapturePreviewCompletedHandler::create(Box::new(move |res| {
            let _ = proxy.send_event(Message::Captured(res.is_ok()));
            Ok(())
        }));
        web.CapturePreview(PNG, &file, &handler)?;
    }
    Ok(())
}
