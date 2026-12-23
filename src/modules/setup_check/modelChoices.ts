/**
 * `setup_check` module: which Ollama models "Get models" offers, sized for this Mac's memory.
 *
 * Pure, so the choice is tested in modelChoices.test.ts. Sizes are Ollama's download sizes for
 * the Q4 builds (the default tag); a model needs about that much memory to run, plus room for
 * macOS, the editor and the context. The rule of thumb used here: a Mentor model may take up to
 * 40 % of memory. Bigger answers better but slower; all three are coder models, which know
 * Python well.
 */

/** One model "Get models" can download. */
export interface ModelChoice {
  /** The Ollama name, e.g. "qwen2.5-coder:7b". */
  model: string;
  /** Short words for the choice, e.g. "Balanced". */
  label: string;
  /** Download size in bytes (about the memory it needs). */
  sizeBytes: number;
  /** The least memory the Mac should have for it, in bytes. */
  minMemoryBytes: number;
}

/** Bytes in a gigabyte, as Macs count memory (16 GB = 16 × 2^30). */
const GIB = 2 ** 30;

/** The small, fast model for ghost text. Always the same: it fits every Apple Silicon Mac. */
export const COMPLETION_MODEL: ModelChoice = { model: "qwen2.5-coder:1.5b", label: "Completions", sizeBytes: 986e6, minMemoryBytes: 8 * GIB };

/** Mentor models, smallest first. */
export const MENTOR_CHOICES: ModelChoice[] = [
  { model: "qwen2.5-coder:3b", label: "Light", sizeBytes: 1.9e9, minMemoryBytes: 8 * GIB },
  { model: "qwen2.5-coder:7b", label: "Balanced", sizeBytes: 4.7e9, minMemoryBytes: 16 * GIB },
  { model: "qwen2.5-coder:14b", label: "Careful", sizeBytes: 9.0e9, minMemoryBytes: 32 * GIB },
];

/** True when `choice` fits a Mac with `memoryBytes` (unknown memory: only the lightest fits). */
export function fits(choice: ModelChoice, memoryBytes: number | null): boolean {
  if (memoryBytes === null) return choice === MENTOR_CHOICES[0];
  return memoryBytes >= choice.minMemoryBytes;
}

/** The biggest Mentor model that fits, or the lightest one when none does. */
export function recommendedMentor(memoryBytes: number | null): ModelChoice {
  const fitting = MENTOR_CHOICES.filter((choice) => fits(choice, memoryBytes));
  return fitting[fitting.length - 1] ?? MENTOR_CHOICES[0];
}

/** "16 GB" for this Mac's memory, as macOS's About This Mac says it. */
export function formatMemory(memoryBytes: number): string {
  return `${Math.round(memoryBytes / GIB)} GB`;
}
