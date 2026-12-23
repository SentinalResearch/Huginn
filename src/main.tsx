/**
 * UI entry point: loads fonts, styles and Monaco's setup, then draws the App into #root.
 *
 * Fonts come from npm (never from the internet), as the design asks: Inter for everything you
 * read (the variable font, for the look's in-between weights), JetBrains Mono for code.
 *
 * StrictMode is left out on purpose: in development it mounts every component twice, which
 * would start and stop an extra shell each time the terminal panel appears.
 */
import ReactDOM from "react-dom/client";
import "@fontsource-variable/inter";
import "@fontsource/jetbrains-mono/400.css";
import "@fontsource/jetbrains-mono/500.css";
import "./styles/index.css";
// Must run before any editor is shown: points Monaco at the local copy instead of a CDN.
import "./modules/editor/monacoSetup";
import App from "./App";
// Last on purpose: the opencode look restyles everything loaded above.
import "./styles/opencode/index.css";

ReactDOM.createRoot(document.getElementById("root")!).render(<App />);
