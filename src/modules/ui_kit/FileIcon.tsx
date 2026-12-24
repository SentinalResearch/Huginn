/**
 * `ui_kit` module: the small icon before a file's name, in the file tree, tabs, quick open and
 * find in files. Same lines as every other icon (iconArt.tsx) instead of each language's own
 * logo: a list of logos is the loudest thing on the page. Python is in the brand's blue, because
 * it is the code the person writes here; everything else is quiet grey.
 */
import { Icon } from "./Icon";
import { fileIconFor } from "./fileIconFor";

/** The icon for the file called `name`. Decorative: the name itself is always next to it. */
export function FileIcon({ name }: { name: string }) {
  const icon = fileIconFor(name);
  return <Icon name={icon} className={icon === "filePython" ? "fi fi-python" : "fi"} />;
}
