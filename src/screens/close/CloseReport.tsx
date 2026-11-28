/**
 * Close screen: the numbers row (`.clstats`) and the Report section (`#clRep`): the journey
 * through the milestones, "What you built" and "What you learned" bars. Display only; the data
 * comes from closeData.ts.
 */
import { Plan, milestoneProgress } from "../../modules/project_space";
import { Skill, Stat, count, shortDay } from "./closeData";

/** Props for CloseStats. */
export interface CloseStatsProps {
  stats: Stat[];
}

/** The row of big numbers. */
export function CloseStats({ stats }: CloseStatsProps) {
  return (
    // The mockup has five columns; real data may have fewer, so `--n` sets the count (close.css).
    <div className="clstats rise" style={{ "--i": 4, "--n": stats.length } as React.CSSProperties}>
      {stats.map((stat) => (
        <div key={stat.label}>
          <b>{stat.value}</b>
          <small>{stat.label}</small>
        </div>
      ))}
    </div>
  );
}

/** Props for ReportSection. */
export interface ReportSectionProps {
  plan: Plan;
  built: string[];
  /** "12 tests pass", added to "What you built" when tests passed; or "". */
  testsLine: string;
  skills: Skill[];
}

/** The journey, what was built and what was learned. */
export function ReportSection({ plan, built, testsLine, skills }: ReportSectionProps) {
  return (
    <section className="clsec" id="clRep">
      <div className="clh"><p className="over">Report</p><span>from your plan, tests and tasks</span></div>
      <ol className="journey" style={{ "--n": Math.max(1, plan.milestones.length) } as React.CSSProperties}>
        {plan.milestones.map((milestone) => {
          const done = milestoneProgress(milestone) === 1;
          return (
            <li key={milestone.id} className={done ? undefined : "cl-open"}>
              <i />
              <b>{milestone.name}</b>
              <small>{done ? `${shortDay(milestone.doneAt) || "done"} · ${count(milestone.tasks.length, "task")}` : "not done yet"}</small>
            </li>
          );
        })}
      </ol>
      <div className="clgrid">
        <div>
          <p className="sub">What you built</p>
          {built.length === 0 && !testsLine ? (
            <p className="cl-quiet">Finished tasks show here.</p>
          ) : (
            <ul className="clist">
              {built.map((title, index) => <li key={`${title}-${index}`}>{title}</li>)}
              {testsLine && <li>{testsLine}</li>}
            </ul>
          )}
        </div>
        <div>
          <p className="sub">What you learned</p>
          {skills.length === 0 ? (
            <p className="cl-quiet">Concepts show here as tasks that teach them are finished.</p>
          ) : (
            <>
              <ul className="skills">
                {skills.map((skill) => (
                  <li key={skill.concept}>
                    <span>{skill.concept}</span>
                    <em><i style={{ "--a": skill.start, "--b": skill.now } as React.CSSProperties} /></em>
                  </li>
                ))}
              </ul>
              <p className="legend"><i className="a" />at the start <i className="b" />now</p>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
