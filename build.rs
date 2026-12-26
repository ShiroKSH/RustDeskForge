use std::{env, fmt::Write as _, fs, path::Path};

fn embed(folder: &Path, source: &mut String) {
    let mut list = fs::read_dir(folder)
        .unwrap()
        .map(|x| x.unwrap().path())
        .collect::<Vec<_>>();
    list.sort();
    for file in list {
        if file.is_dir() {
            embed(&file, source);
            continue;
        }
        let mime = match file.extension().and_then(|v| v.to_str()) {
            Some("html") => "text/html; charset=utf-8",
            Some("css") => "text/css; charset=utf-8",
            Some("js") => "text/javascript; charset=utf-8",
            Some("jpg") => "image/jpeg",
            Some("png") => "image/png",
            _ => continue,
        };
        let path = file.to_str().unwrap().replace('\\', "/");
        let key = path.strip_prefix("ui/").unwrap_or(&path);
        writeln!(source, "\"/{key}\"=>Some((\"{mime}\", include_bytes!(concat!(env!(\"CARGO_MANIFEST_DIR\"), \"/{path}\")))),").unwrap();
    }
}

fn main() {
    let mut res = winresource::WindowsResource::new();
    res.set_icon("assets/icon.ico")
        .set("FileDescription", "RustDeskForge")
        .set("ProductName", "RustDeskForge")
        .set("CompanyName", "ShiroKSH")
        .set("OriginalFilename", "RustDeskForge.exe")
        .set("LegalCopyright", "Copyright ShiroKSH")
        .compile()
        .unwrap();
    let mut code =
        String::from("fn asset(key:&str)->Option<(&'static str,&'static [u8])>{match key {\n");
    for folder in ["ui", "assets"] {
        println!("cargo:rerun-if-changed={folder}");
        embed(Path::new(folder), &mut code);
    }
    if std::env::var_os("CARGO_FEATURE_VERIFY").is_some() {
        println!("cargo:rerun-if-changed=tests/verify.js");
        code.push_str(r#""/verify.js"=>Some(("text/javascript",include_bytes!(concat!(env!("CARGO_MANIFEST_DIR"),"/tests/verify.js")))),"#);
    }
    code.push_str("_=>None }}");
    fs::write(
        Path::new(&env::var_os("OUT_DIR").unwrap()).join("embedded.rs"),
        code,
    )
    .unwrap();
}
