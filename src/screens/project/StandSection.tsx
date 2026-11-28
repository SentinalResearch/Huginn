/**
 * Project screen: "Where the project stands" (`.stand`): a done / in progress / missing bar and
 * the two columns "Works now" and "Still missing". The data comes from projectText's `standing`.
 */
import type { StandItem, Standing } from "./projectText";

/** Props for StandSection. */
export interface StandSectionProps {
  standing: Standing;
}

/** The bar and the two columns. */
export function StandSection({ standing }: StandSectionProps) {
  const total = standing.done + standing.working + standing.missing;
  return (
    <div className="stand rise" style={{ "--i": 4 } as React.CSSProperties}>
      <div className="sth">
        <p className="over">Where the project stands</p>
        <span>{total === 0 ? "no tasks yet" : `${standing.done} of ${total} done`}</span>
      </div>
      <div className="stbar">
        {/* Flex grows by count, as in the mockup; a zero part simply takes no room. */}
        <i className="d" style={{ flex: standing.done }} />
        <i className="w" style={{ flex: standing.working }} />
        <i className="m" style={{ flex: total === 0 ? 1 : standing.missing }} />
      </div>
      <div className="stcols">
        <div>
          <p className="stl"><span className="sdot sd" />Works now</p>
          <StandList items={standing.works} empty="Nothing finished yet." />
        </div>
        <div>
          <p className="stl"><span className="sdot sm" />Still missing</p>
          <StandList items={standing.stillMissing} empty="Nothing. Every task is done." />
        </div>
      </div>
    </div>
  );
}

/** One column's lines, or a quiet line when it is empty. */
function StandList({ items, empty }: { items: StandItem[]; empty: string }) {
  if (items.length === 0) return <p className="pj-quiet">{empty}</p>;
  return (
    <ul>
      {items.map((item, index) => (
        <li key={`${item.where}-${index}`} className={item.tone}>
          {item.title}
          {item.label && <em>{item.label}</em>}
          <small>{item.where}</small>
        </li>
      ))}
    </ul>
  );
}
