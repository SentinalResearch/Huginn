/**
 * UI entry point: loads fonts and Monaco's setup, then draws the App into index.html's #root.
 *
 * StrictMode is left out on purpose: in development it mounts every component twice, which
 * would start and stop an extra shell each time the terminal panel appears.
 */
import ReactDOM from "react-dom/client";
// Fonts from the Calm editor mockup, bundled from npm so nothing loads from the internet:
// Source Serif 4 for headings, Inter for the interface, JetBrains Mono for code.
import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "@fontsource/source-serif-4/400.css";
import "@fontsource/source-serif-4/500.css";
import "@fontsource/jetbrains-mono/400.css";
import "@fontsource/jetbrains-mono/500.css";
// Must run before any editor is shown: points Monaco at the local copy instead of a CDN.
import "./modules/editor/monacoSetup";
import App from "./App";

ReactDOM.createRoot(document.getElementById("root")!).render(<App />);
