/**
 * Project screen: "Needs you" (`.pjneed`), the short list of things only the person can settle.
 * Items come from needs.ts; pressing a link calls `onAction` (ProjectScreen decides what it does).
 */
import type { NeedAction, NeedItem } from "./needs";

/** Props for NeedsYou. */
export interface NeedsYouProps {
  items: NeedItem[];
  onAction: (action: NeedAction) => void;
}

/** The items as the mockup's three-column list, or one calm line when nothing needs the person. */
export function NeedsYou({ items, onAction }: NeedsYouProps) {
  return (
    <div className="pjneed rise" style={{ "--i": 3 } as React.CSSProperties}>
      <p className="over">Needs you</p>
      {items.length === 0 ? (
        <p className="pj-quiet">Nothing right now. Tests, changes and the mentor's findings show up here.</p>
      ) : (
        <ul className="need">
          {items.map((item) => (
            <li key={`${item.action.kind}-${item.title}`}>
              <span className={`nd${item.tone ? ` ${item.tone}` : ""}`} />
              <div>
                {item.title}
                {item.detail && <small>{item.detail}</small>}
              </div>
              <a
                href="#"
                onClick={(event) => {
                  event.preventDefault();
                  onAction(item.action);
                }}
              >
                {item.link}
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
