use anyhow::{Context, Result, bail, ensure};
use base64::{Engine as _, engine::general_purpose::STANDARD as B64};
use image::{
    GenericImageView, ImageFormat, ImageReader, codecs::jpeg::JpegEncoder, imageops::FilterType,
};
use serde::{Deserialize, Serialize};
use std::{
    collections::HashSet,
    fs::File,
    io::{Cursor, Read, Write},
    path::Path,
};
use tempfile::NamedTempFile;
#[cfg(test)]
mod tests;

const CHUNK: &[u8; 4] = b"rdFG";
const PNG: &[u8; 8] = b"\x89PNG\r\n\x1a\n";
const MB: usize = 1024 * 1024;
const DATA_LIMIT: usize = 7 * MB;
const MAX_INPUT: usize = 32 * MB;
const PREFIX: &str = "data:image/jpeg;base64,";

#[derive(Clone, Copy, Debug, Hash, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    Clock,
    System,
    Music,
    Weather,
    Dock,
    Calendar,
}

#[derive(Clone, Copy, Debug, Hash, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum App {
    Files,
    Web,
    Notes,
    Settings,
    Calculator,
    Paint,
    Terminal,
    Taskmgr,
    Photos,
    Audio,
    Local1,
    Local2,
    Local3,
    Local4,
}
impl App {
    pub fn local(self) -> Option<usize> {
        match self {
            Self::Local1 => Some(0),
            Self::Local2 => Some(1),
            Self::Local3 => Some(2),
            Self::Local4 => Some(3),
            _ => None,
        }
    }
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Item {
    kind: Kind,
    x: f64,
    y: f64,
    scale: f64,
    visible: bool,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Theme {
    version: u8,
    pub name: String,
    pub wallpaper: u8,
    pub image: Option<String>,
    accent: String,
    opacity: u8,
    radius: u8,
    motion: bool,
    light: bool,
    seconds: bool,
    dial: bool,
    widgets: Vec<Item>,
    apps: Vec<App>,
}

impl Theme {
    pub fn check(&self) -> Result<()> {
        ensure!(self.version == 1, "Нужна тема RustDeskForge версии 1");
        let unsafe_char = |c: char| {
            c.is_control() || matches!(c, '\u{2028}'..='\u{202e}'|'\u{2066}'..='\u{2069}')
        };
        ensure!(
            !self.name.trim().is_empty()
                && self.name.chars().count() <= 40
                && !self.name.chars().any(unsafe_char),
            "Проверьте название темы"
        );
        ensure!(
            self.wallpaper < 10 && self.opacity >= 30 && self.opacity <= 100 && self.radius <= 40,
            "Неверные параметры оформления"
        );
        ensure!(
            self.accent.len() == 7
                && self.accent.starts_with('#')
                && self.accent[1..].bytes().all(|c| c.is_ascii_hexdigit()),
            "Неверный цвет"
        );
        ensure!(
            self.apps.len() <= 8
                && self.apps.len() >= 2
                && self.apps.iter().collect::<HashSet<_>>().len() == self.apps.len(),
            "Проверьте набор приложений"
        );
        ensure!(
            self.widgets.len() == 6
                && self
                    .widgets
                    .iter()
                    .map(|i| i.kind)
                    .collect::<HashSet<_>>()
                    .len()
                    == 6,
            "Неверные виджеты"
        );
        for w in &self.widgets {
            ensure!(
                (0.0..=1.0).contains(&w.x)
                    && (0.0..=1.0).contains(&w.y)
                    && (0.65..=1.6).contains(&w.scale),
                "Виджет не помещается на экране"
            );
        }
        if let Some(img) = self.image.as_deref() {
            ensure!(img.len() <= DATA_LIMIT - 8192, "Слишком большой фон");
            let b = jpeg(img)?;
            let bitmap = decode(&b, ImageFormat::Jpeg, 3840, 3840, 10_000_000)?;
            ensure!(bitmap.width() >= 1 && bitmap.height() >= 1);
        }
        Ok(())
    }
    pub fn has(&self, kind: Kind) -> bool {
        self.widgets.iter().any(|w| w.visible && w.kind == kind)
    }
    pub fn visible(&self) -> bool {
        self.widgets.iter().any(|w| w.visible)
    }
    pub fn background(&self) -> Result<Vec<u8>> {
        if let Some(img) = &self.image {
            return jpeg(img);
        }
        Ok(crate::asset(&format!("/assets/{}.jpg", self.wallpaper))
            .context("Фон недоступен")?
            .1
            .to_vec())
    }
    pub fn read(path: &Path) -> Result<Self> {
        let theme: Self = serde_json::from_slice(&limited(path, DATA_LIMIT)?)?;
        theme.check()?;
        Ok(theme)
    }
}
fn jpeg(s: &str) -> Result<Vec<u8>> {
    Ok(B64.decode(s.strip_prefix(PREFIX).context("Неверный фон")?)?)
}

fn decode(
    bytes: &[u8],
    format: ImageFormat,
    max_w: u32,
    max_h: u32,
    pixels: u64,
) -> Result<image::DynamicImage> {
    let (w, h) = ImageReader::with_format(Cursor::new(bytes), format).into_dimensions()?;
    ensure!(
        w > 0 && h > 0 && w <= max_w && h <= max_h && u64::from(w) * u64::from(h) <= pixels,
        "Слишком большое разрешение изображения"
    );
    let mut lim = image::Limits::default();
    lim.max_image_width = Some(max_w);
    lim.max_image_height = Some(max_h);
    lim.max_alloc = Some(240 * MB as u64);
    let mut r = ImageReader::with_format(Cursor::new(bytes), format);
    r.limits(lim);
    let mut decoder = r.into_decoder()?;
    use image::ImageDecoder;
    let orientation = decoder.orientation()?;
    let mut img = image::DynamicImage::from_decoder(decoder)?;
    img.apply_orientation(orientation);
    Ok(img)
}
pub fn limited(path: &Path, max: usize) -> Result<Vec<u8>> {
    let f = File::open(path)?;
    ensure!(f.metadata()?.is_file(), "Выберите файл");
    let mut b = Vec::new();
    f.take((max + 1) as u64).read_to_end(&mut b)?;
    ensure!(b.len() <= max, "Файл слишком большой");
    Ok(b)
}
pub fn atomic(path: &Path, data: &[u8]) -> Result<()> {
    let dir = path.parent().context("Укажите папку")?;
    let mut f = NamedTempFile::new_in(dir)?;
    f.write_all(data)?;
    f.as_file().sync_all()?;
    f.persist(path).map_err(|e| e.error)?;
    Ok(())
}

// Never trust advertised chunk sizes or skip CRC checks, even for ancillary chunks.
fn scan(bytes: &[u8]) -> Result<(usize, Option<&[u8]>)> {
    ensure!(bytes.starts_with(PNG), "Нужен PNG");
    let mut pos = 8;
    let mut data = None;
    for n in 0..8192 {
        ensure!(bytes.len().saturating_sub(pos) >= 12, "Обрыв данных PNG");
        let size = u32::from_be_bytes(bytes[pos..pos + 4].try_into()?) as usize;
        ensure!(size <= bytes.len() - pos - 12, "Неверная граница блока PNG");
        let end = pos + 8 + size;
        let key = &bytes[pos + 4..pos + 8];
        ensure!(
            n != 0 || (key == b"IHDR" && size == 13),
            "Нет заголовка PNG"
        );
        ensure!(
            bytes[end..end + 4] == crc32fast::hash(&bytes[pos + 4..end]).to_be_bytes(),
            "Повреждён PNG"
        );
        if key == CHUNK {
            ensure!(data.is_none() && size <= DATA_LIMIT, "Лишние данные темы");
            data = Some(&bytes[pos + 8..end]);
        } else if key == b"IEND" {
            ensure!(size == 0 && end + 4 == bytes.len(), "Проверьте конец PNG");
            return Ok((pos, data));
        }
        pos = end + 4;
    }
    bail!("Слишком много блоков PNG")
}
pub fn export(theme: &Theme, preview: &str) -> Result<Vec<u8>> {
    theme.check()?;
    ensure!(preview.len() <= 16 * MB);
    let mut pic = B64.decode(
        preview
            .strip_prefix("data:image/png;base64,")
            .context("Нужен снимок рабочего стола")?,
    )?;
    let (pos, existing) = scan(&pic)?;
    ensure!(existing.is_none());
    ensure!(decode(&pic, ImageFormat::Png, 1600, 900, 1440000)?.dimensions() == (1600, 900));
    let payload = serde_json::to_vec(theme)?;
    ensure!(payload.len() <= DATA_LIMIT);
    let last = pic.split_off(pos);
    pic.extend_from_slice(&(payload.len() as u32).to_be_bytes());
    pic.extend_from_slice(CHUNK);
    pic.extend_from_slice(&payload);
    pic.extend_from_slice(&crc32fast::hash(&pic[pos + 4..]).to_be_bytes());
    pic.extend_from_slice(&last);
    Ok(pic)
}

#[derive(Serialize)]
#[serde(untagged)]
pub enum Imported {
    Preset { theme: Theme },
    Wallpaper { image: String, accent: String },
}
pub fn import(path: &Path, wall_only: bool) -> Result<Imported> {
    let b = limited(path, MAX_INPUT)?;
    let fmt = image::guess_format(&b).context("Выберите PNG, JPG или WebP")?;
    ensure!(
        matches!(
            fmt,
            ImageFormat::Png | ImageFormat::Jpeg | ImageFormat::WebP
        ),
        "Выберите PNG, JPG или WebP"
    );
    if fmt == ImageFormat::Png
        && !wall_only
        && let (_, Some(payload)) = scan(&b)?
    {
        let t: Theme = serde_json::from_slice(payload).context("Неверный формат темы")?;
        t.check()?;
        decode(&b, fmt, 1600, 900, 1_440_000)?;
        return Ok(Imported::Preset { theme: t });
    }
    let raw = decode(&b, fmt, 10000, 10000, 32_000_000)?;
    let accent = palette(&raw);
    let mut img = if raw.width().max(raw.height()) > 3200 {
        raw.resize(3200, 3200, FilterType::Triangle)
    } else {
        raw
    };
    let mut data = Vec::new();
    for quality in [90, 81, 73] {
        data.clear();
        JpegEncoder::new_with_quality(&mut data, quality).encode_image(&img.to_rgb8())?;
        if data.len() < 5 * MB {
            break;
        }
        img = img.resize(2304, 2304, FilterType::Triangle);
    }
    ensure!(data.len() < 5 * MB, "Попробуйте картинку поменьше");
    Ok(Imported::Wallpaper {
        image: format!("{PREFIX}{}", B64.encode(data)),
        accent,
    })
}

fn palette(img: &image::DynamicImage) -> String {
    let mut bins = [[0u32; 4]; 512];
    for pix in img.thumbnail(80, 80).to_rgb8().pixels() {
        let [r, g, b] = pix.0.map(u32::from);
        let i = ((r / 32) * 64 + (g / 32) * 8 + b / 32) as usize;
        bins[i][0] += 1;
        bins[i][1] += r;
        bins[i][2] += g;
        bins[i][3] += b;
    }
    let mut top = (0, [255, 128, 88]);
    for [count, r, g, b] in bins {
        if count == 0 {
            continue;
        }
        let rgb = [r, g, b].map(|v| v / count);
        let max = *rgb.iter().max().unwrap();
        let min = *rgb.iter().min().unwrap();
        let score = (max - min + 8) * count.isqrt() * max;
        if score > top.0 && max > 0 {
            top = (score, rgb.map(|v| v * 193 / max + 52))
        }
    }
    let (_, [r, g, b]) = top;
    format!("#{r:02x}{g:02x}{b:02x}")
}
