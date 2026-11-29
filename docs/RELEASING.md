# Releasing Huginn

How to turn the code into a `.dmg` you can install, and how to publish it as a GitHub release.
Follow the steps in order; every release goes the same way.

## 1. Pick the version

The version lives in three places and must be the same in all of them:

- `package.json` → `"version"`
- `src-tauri/Cargo.toml` → `version`
- `src-tauri/tauri.conf.json` → `"version"` (this one names the `.dmg` file)

We are pre-1.0, so: `0.0.x` for fixes and small changes, `0.x.0` for a new milestone.
Commit the version change on its own: `Version 0.0.2: <what is new in a few words>`.

## 2. Check, then build

```bash
npm test && npm run typecheck && (cd src-tauri && cargo test)
npm run tauri build
```

The build makes two files in `src-tauri/target/release/bundle/`:

- `macos/Huginn.app`, the app itself
- `dmg/Huginn_<version>_aarch64.dmg`, the installer (Apple Silicon only)

A first build takes several minutes; later ones reuse the compiled parts.

## 3. Check the .dmg

```bash
hdiutil verify src-tauri/target/release/bundle/dmg/Huginn_*_aarch64.dmg
```

Then open it, drag Huginn to Applications, start it, and check the Models screen reaches your
model servers.

## 4. Tag and publish on GitHub

Only after the person agrees (AGENTS.md: ask before pushing or publishing).

```bash
git push origin main
git tag -a v0.0.2 -m "Version 0.0.2"
git push origin v0.0.2
gh release create v0.0.2 src-tauri/target/release/bundle/dmg/Huginn_0.0.2_aarch64.dmg \
  --title "Huginn 0.0.2" --notes-file <notes.md>
```

The release notes list what changed since the last tag (`git log v0.0.1..v0.0.2 --oneline`),
in plain words.

## Signing, and the "can't be opened" warning

The app is signed ad hoc (`"signingIdentity": "-"` in tauri.conf.json), not with an Apple
Developer ID, and it is not notarized. That is fine on the Mac that built it. A copy downloaded
from GitHub gets macOS's quarantine mark, and Gatekeeper then says the app "can't be opened"
or "is damaged". To open it anyway, once, after dragging it to Applications:

```bash
xattr -dr com.apple.quarantine /Applications/Huginn.app
```

Or right-click Huginn in Applications, choose Open, and confirm.

To remove the warning for everyone, the app needs a "Developer ID Application" certificate (a
paid Apple Developer membership) and notarization: set `signingIdentity` to that certificate
and give the build `APPLE_ID`, `APPLE_PASSWORD` and `APPLE_TEAM_ID`. The "Apple Development"
certificate on this Mac is for testing only and cannot do this.
