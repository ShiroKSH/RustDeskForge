# Contributing to RustDeskForge

A useful bug report starts with the Windows build, display scale, number of monitors and steps to reproduce the problem. Include the expected and actual results. For an import problem, attach the original PNG only if its wallpaper is safe to share.

## Run locally

Use Windows 11 x64, Visual Studio C++ Build Tools, the Windows SDK, Rust via rustup and the WebView2 Runtime. Open PowerShell in the repository root.

```powershell
rustup component add rustfmt clippy
cargo fmt --all -- --check
cargo clippy --locked --all-targets --all-features -- -D warnings
cargo test --locked
cargo run --locked
```

For changes to the editor or widgets, run `.\tests\verify.ps1`. It builds a separate test executable and saves its own screenshots, exported themes and results in a temporary directory. Review the compact and wide previews. The test executable keeps your wallpaper intact and disables app launches and playback commands.

## Open a pull request

1. Keep each change focused on one user-visible outcome. Add a regression test when fixing a bug.
2. Keep the editor, desktop and PNG export on the shared renderer in `ui/widgets/desktop`. Check the impact of a theme format change on older PNGs.
3. Validate imported settings in Rust. Keep program paths, commands, media titles and weather preferences out of shared themes. Use the mock desktop for wallpaper tests.
4. Describe what changed and how you checked it. Include a screenshot for a visual change. The maintainer handles the changelog and version.

Built-in artwork lives in `assets`. Only contribute artwork you can license with the project.
