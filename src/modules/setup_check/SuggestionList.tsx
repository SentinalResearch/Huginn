/**
 * `setup_check` module: a list drawn like the editor's completion menu, under a line of
 * setup.py: the Mentor's size, or how to install Python. The keys are in useJourneyKeys.ts.
 */

/** One choice. */
export interface ListOption {
  id: string;
  label: string;
  small: string;
  /** Right-hand words, e.g. "fits this Mac". */
  end: string;
  /** The recommended one. */
  good: boolean;
  disabled: boolean;
}

/** Draws `options`; `onChoose` gets the index clicked. No side effects of its own. */
export function SuggestionList(props: { title: string; options: ListOption[]; selected: number; onChoose: (index: number) => void }) {
  return (
    <section className="sug" role="listbox" aria-label={props.title}>
      <p>{props.title}<span><kbd>↑</kbd> <kbd>↓</kbd> move · <kbd>⏎</kbd> choose</span></p>
      {props.options.map((option, i) => (
        <button key={option.id} role="option" aria-selected={i === props.selected} disabled={option.disabled}
          className={`${option.good ? "fit" : ""}${i === props.selected ? " sel" : ""}`} onClick={() => props.onChoose(i)}>
          <i /><span>{option.label} <small>{option.small}</small></span><em>{option.end}</em>
        </button>
      ))}
    </section>
  );
}
