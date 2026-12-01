/**
 * `setup_check` module: the guide's words for the four stops, and the tips that fit what was
 * found on this Mac. Pure.
 */
import { formatMemory } from "./modelChoices";
import type { JourneyFacts, JourneyState } from "./journeyTypes";

/** One stop: its name, the header's and breadcrumb's words, its text and its Why?. */
export const STOPS = [
  { name: "Python", next: "On to checks",
    text: "Huginn runs your code with the Python on this Mac. Nothing is hidden inside the app, so what works here works in any Terminal.",
    why: "Using your own Python means the skills carry over: the same commands work in the Terminal, in other editors and on other computers." },
  { name: "Checks", next: "On to models",
    text: "Two helpers read your code as you type. Ruff spots mistakes and tidies style. basedpyright knows what every name is, so hover and the Mentor can explain it.",
    why: "Python teams everywhere use these same tools. In Huginn their notes arrive as soft underlines and plain sentences, never a wall of red." },
  { name: "Models", next: "Wake the Mentor",
    text: "The Mentor and the grey suggestions come from AI models you run yourself, on this Mac through Ollama or on a server you chose.",
    why: "A bigger model thinks more carefully but answers more slowly. Huginn suggests the biggest one that fits this Mac’s memory, and Settings ▸ Models can change it any time." },
  { name: "Your Mentor", next: "Finish",
    text: "Once its model is ready, the Mentor wakes. Say hello by running the line.",
    why: "The Mentor points at lines, asks questions and gives the smallest hint that helps. You stay the one who writes the code." },
];

/** A tip: an optional key and one or two sentences. */
export interface Tip {
  key?: string;
  text: string;
}

const TAB_TIP: Tip = { key: "Tab", text: "Grey text after a line is a suggestion. Tab accepts it. Later, the same key accepts code suggestions." };
const LIST_TIP: Tip = { key: "↑↓", text: "Pick from a list the way you pick a code suggestion: arrows to move, Enter to choose." };

/** The tips of stop `stop` (1 to 4) that fit this Mac. `memory` is in bytes, null when unknown. */
export function tipsFor(stop: number, facts: JourneyFacts, state: JourneyState, memory: number | null): Tip[] {
  const { tools, found, mentorRow } = facts;
  const tips: (Tip | false)[][] = [
    [
      !!tools && !tools.pythonFound && TAB_TIP,
      state.pythonListOpen && LIST_TIP,
      !!tools && !tools.managers.uv && !tools.managers.conda && { text: "No uv or Conda? Nothing is missing. Python brings venv and pip, and that’s all Huginn needs." },
      !facts.projectOpen && { text: "Amber means “later”, not “broken”. New project makes the environment, so tests work from the first run." },
    ],
    [
      !!tools?.basedpyright.fix && TAB_TIP,
      tools?.basedpyright.fix?.action === "installBasedpyrightTools" && { text: "No uv here, so Huginn makes a small tools environment of its own with Python’s venv. Nothing touches the Mac’s own Python." },
    ],
    [
      !!found && !found.ollama && !found.lmstudio && facts.serverRow.state !== "ok" && { text: "Ollama is a free app that runs AI models on your Mac. Install it, open it once, and Huginn finds it by itself." },
      !!found?.ollama && mentorRow.state !== "ok" && !state.mentorSize && LIST_TIP,
      memory !== null && { text: `This Mac has ${formatMemory(memory)} of memory, so sizes that would not fit are greyed out.` },
    ],
    [mentorRow.state === "ok" && state.ask === "idle" && { key: "⌘⏎", text: "Runs the line you are on. Try it." }],
  ];
  return tips[stop - 1].filter((tip): tip is Tip => tip !== false);
}
