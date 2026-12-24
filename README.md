# Huginn

![Huginn icon](docs/brand/huginn-icon-1024.png)

A learning-first code editor for macOS, named after Huginn, Odin's raven of thought. You write the code; local AI models help you go faster
and make sure you understand what you wrote.

**Status:** the editor shell and local models. You can open a folder, browse files (with git
change markers), edit Python in Monaco with tabs, save with ⌘S, run a file in the built-in
terminal, and get ghost text from a local model at three help levels (Full line, Hint, Off).
The Models screen connects Ollama, LM Studio or any OpenAI-compatible server, picks a model for
each role, and tests them. A Mentor chat panel (⌘K) answers questions about the open file with streamed answers, and models can be loaded and unloaded from the editor. Reviews and the project space come in later milestones.

## Run it

Needs Rust, Node.js and the Xcode command line tools. For the AI features, a local model server:
Ollama (`http://localhost:11434`), LM Studio with its server on (`http://<pc>:1234`), Unsloth
Studio, llama.cpp or vLLM. Everything runs locally; if your computer can't run a good model, you
can turn on OpenRouter's free models with your own key in Settings › Models.

```bash
npm install
npm run tauri dev
```

To build the app: `npm run tauri build`. It lands in
`src-tauri/target/release/bundle/macos/Huginn.app`.

## Read the code

Start with [AGENTS.md](AGENTS.md) for the rules and layout, then [src/App.tsx](src/App.tsx) for
how the window fits together. Each module in `src/modules/` has its own README.
