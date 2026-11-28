/**
 * UI entry point: loads fonts, styles and Monaco's setup, then draws the App into #root.
 *
 * Fonts come from npm (never from the internet), as the design asks: Inter for everything you
 * read, Source Serif 4 for big titles, JetBrains Mono for code.
 *
 * StrictMode is left out on purpose: in development it mounts every component twice, which
 * would start and stop an extra shell each time the terminal panel appears.
 */
import ReactDOM from "react-dom/client";
import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "@fontsource/source-serif-4/400.css";
import "@fontsource/source-serif-4/500.css";
import "@fontsource/source-serif-4/600.css";
import "@fontsource/jetbrains-mono/400.css";
import "@fontsource/jetbrains-mono/500.css";
import "./styles/index.css";
// Must run before any editor is shown: points Monaco at the local copy instead of a CDN.
import "./modules/editor/monacoSetup";
import App from "./App";

ReactDOM.createRoot(document.getElementById("root")!).render(<App />);
