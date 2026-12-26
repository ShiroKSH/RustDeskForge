use super::*;
use serde_json::{Value, json};

fn fixture() -> Theme {
    let widgets = ["clock", "music", "system", "weather", "calendar", "dock"].map(|kind| {
        json!({
            "kind":kind,"x":0.55,"y":0.25,"scale":1.2,"visible":true
        })
    });
    serde_json::from_value(
        json!({"version":1,"name":"Рассвет","wallpaper":0,"image":null,
        "accent":"#123456","opacity":85,"radius":25,"motion":false,"light":false,
        "seconds":false,"dial":false,"apps":["files","web","local1"],"widgets":widgets}),
    )
    .unwrap()
}
fn preview() -> String {
    let mut buffer = Cursor::new(Vec::new());
    image::RgbImage::new(1600, 900)
        .write_to(&mut buffer, ImageFormat::Png)
        .unwrap();
    format!("data:image/png;base64,{}", B64.encode(buffer.into_inner()))
}
#[test]
fn jpeg_in_png_round_trip() -> Result<()> {
    let dir = tempfile::tempdir()?;
    let path = dir.path().join("share.png");
    let mut original = fixture();
    original.image = Some(format!("{PREFIX}{}", B64.encode(original.background()?)));
    let png = export(&original, &preview())?;
    atomic(&path, &png)?;
    let Imported::Preset { theme } = import(&path, false)? else {
        panic!()
    };
    assert_eq!(
        serde_json::to_value(&theme)?,
        serde_json::to_value(&original)?
    );
    let Imported::Wallpaper { image, accent } = import(&path, true)? else {
        panic!()
    };
    assert!(image.starts_with(PREFIX) && accent.starts_with('#'));
    let plain = image::load_from_memory(&png)?;
    assert_eq!(plain.dimensions(), (1600, 900));
    Ok(())
}
#[test]
fn all_wallpapers_decode() -> Result<()> {
    let mut t = fixture();
    for i in 0..10 {
        t.wallpaper = i;
        let img = decode(&t.background()?, ImageFormat::Jpeg, 2400, 1350, 3240000)?;
        assert_eq!(img.dimensions(), (2400, 1350));
    }
    Ok(())
}
#[test]
fn damaged_or_ambiguous_png_is_rejected() -> Result<()> {
    let pic = export(&fixture(), &preview())?;
    let (end, chunk) = scan(&pic)?;
    let start = end - chunk.unwrap().len() - 12;
    let mut bad = pic.clone();
    bad[start + 8] ^= 0x40;
    assert!(scan(&bad).is_err());
    let mut duplicate = pic[..end].to_vec();
    duplicate.extend_from_slice(&pic[start..]);
    assert!(scan(&duplicate).is_err());
    let mut bad = pic.clone();
    bad[8..12].copy_from_slice(&u32::MAX.to_be_bytes());
    assert!(scan(&bad).is_err());
    for i in (0..pic.len()).step_by(23) {
        assert!(scan(&pic[..i]).is_err())
    }
    let mut tail = pic;
    tail.push(0);
    assert!(scan(&tail).is_err());
    Ok(())
}
#[test]
fn unknown_fields_and_executable_paths_are_rejected() -> Result<()> {
    let theme = serde_json::to_value(fixture())?;
    for (field, val) in [
        ("script", json!("run")),
        ("wallpaper", json!(10)),
        ("version", json!(2)),
        ("name", json!("\u{202e}test")),
        ("image", json!("file:///local.jpg")),
        ("apps", json!(["files", "C:/program.exe"])),
        ("apps", json!(["notes", "notes"])),
        ("accent", json!("#zzzz00")),
        ("widgets", Value::Null),
    ] {
        let mut bad = theme.clone();
        bad[field] = val;
        assert!(
            serde_json::from_value::<Theme>(bad)
                .ok()
                .is_none_or(|t| t.check().is_err()),
            "{field}"
        );
    }
    let mut t = fixture();
    t.widgets[0].x = f64::NAN;
    assert!(t.check().is_err());
    let mut t = fixture();
    t.widgets[0].scale = 2.;
    assert!(t.check().is_err());
    let mut t = fixture();
    t.widgets[0].kind = Kind::Dock;
    assert!(t.check().is_err());
    Ok(())
}
#[test]
fn oversize_rejected_before_decode() -> Result<()> {
    let mut bytes = export(&fixture(), &preview())?;
    bytes[16..20].copy_from_slice(&[0x1f, 0xff, 0xff, 0xff]);
    let sum = crc32fast::hash(&bytes[12..29]);
    bytes[29..33].copy_from_slice(&sum.to_be_bytes());
    assert!(decode(&bytes, ImageFormat::Png, 1600, 900, 1440000).is_err());
    Ok(())
}
#[test]
fn many_edits_replace_one_file() -> Result<()> {
    let d = tempfile::tempdir()?;
    let file = d.path().join("draft.json");
    for i in 0..10 {
        let mut t = fixture();
        t.wallpaper = i;
        atomic(&file, &serde_json::to_vec(&t)?)?;
        assert_eq!(Theme::read(&file)?.wallpaper, i);
    }
    assert_eq!(d.path().read_dir()?.count(), 1);
    Ok(())
}
