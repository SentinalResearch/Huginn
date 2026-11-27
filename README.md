# Learn Editor

A learning-first code editor for macOS. You write the code; local AI models help you go faster
and make sure you understand what you wrote.

**Status:** milestone 1, the editor shell. You can open a folder, browse files (with git change
markers), edit Python and other files in Monaco with tabs, save with ⌘S, and use a real terminal.
The AI features (ghost text, mentor, project space) come in later milestones.

## Run it

Needs Rust, Node.js and the Xcode command line tools.

```bash
npm install
npm run tauri dev
```

To build the app: `npm run tauri build`. It lands in
`src-tauri/target/release/bundle/macos/Learn Editor.app`.

## Read the code

Start with [AGENTS.md](AGENTS.md) for the rules and layout, then [src/App.tsx](src/App.tsx) for
how the window fits together. Each module in `src/modules/` has its own README.
