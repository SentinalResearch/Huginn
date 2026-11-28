/**
 * Project screen: the ticket's right column (`.tks`): "Files this touches" (`.fx`, the first
 * file is the hub), "Connected" (`.lk`, the tasks before and after) and "You'll learn" chips.
 * Display only; TicketSheet.tsx passes in what ticket.ts worked out.
 */
import type { Plan, Task } from "../../modules/project_space";
import type { FileLine, LinkLine } from "./ticket";

/** Props for TicketSide. */
export interface TicketSideProps {
  plan: Plan;
  task: Task;
  files: FileLine[];
  links: LinkLine[];
}

/** The short badge for a file: "py", "md", "{}" for JSON, "··" for anything else (as the mockup draws them). */
function badge(path: string): string {
  const extension = path.slice(path.lastIndexOf(".") + 1).toLowerCase();
  if (extension === "json") return "{}";
  return ["py", "md", "txt", "toml", "csv"].includes(extension) ? extension : "··";
}

/** Files, connected tasks and concepts. */
export function TicketSide({ plan, task, files, links }: TicketSideProps) {
  return (
    <div className="tks">
      <p className="over">Files this touches</p>
      {files.length === 0 ? (
        <p className="pj-quiet">No files mapped yet.</p>
      ) : (
        <ul className="fx">
          {files.map((file) => (
            <li key={file.path} className={file.hub ? "hub" : file.data ? "nt" : undefined}>
              <span className="fi">{badge(file.path)}</span>
              <div>
                {file.path}
                <small>{file.about}</small>
              </div>
              {file.note && <em className={file.tone || undefined}>{file.note}</em>}
            </li>
          ))}
        </ul>
      )}
      <p className="over">Connected</p>
      {links.length === 0 ? (
        <p className="pj-quiet">The only task in the plan.</p>
      ) : (
        <ul className="lk">
          {links.map((link) => (
            <li key={link.relation}>
              <span>{link.relation}</span>
              {link.task.id} {link.task.title}
              {link.task.status === "done" ? <em className="okc">done</em> : link.where && <small>{link.where}</small>}
            </li>
          ))}
        </ul>
      )}
      <p className="over">You'll learn</p>
      {task.learn.length === 0 ? (
        <p className="pj-quiet">Nothing new named for this one.</p>
      ) : (
        <div className="chips">
          {task.learn.map((concept) => (
            <span key={concept} className={plan.learned.includes(concept) ? undefined : "new"}>{concept}</span>
          ))}
        </div>
      )}
    </div>
  );
}
