/**
 * `ui_kit` module: the small coloured picture before a file's name (Python's snakes, JSON's
 * braces), in the file tree, tabs, quick open and find in files.
 *
 * The drawings in fileIcons/ are copied from opencode (packages/ui/src/assets/icons/file-types,
 * commit 325012a1, MIT; licence in src/styles/opencode/LICENSE). Which file gets which is decided in
 * fileIconFor.ts.
 */
import python from "./fileIcons/python.svg";
import markdown from "./fileIcons/markdown.svg";
import json from "./fileIcons/json.svg";
import toml from "./fileIcons/toml.svg";
import yaml from "./fileIcons/yaml.svg";
import document from "./fileIcons/document.svg";
import git from "./fileIcons/git.svg";
import readme from "./fileIcons/readme.svg";
import table from "./fileIcons/table.svg";
import database from "./fileIcons/database.svg";
import html from "./fileIcons/html.svg";
import css from "./fileIcons/css.svg";
import javascript from "./fileIcons/javascript.svg";
import typescript from "./fileIcons/typescript.svg";
import image from "./fileIcons/image.svg";
import console from "./fileIcons/console.svg";
import jupyter from "./fileIcons/jupyter.svg";
import tune from "./fileIcons/tune.svg";
import { FileIconName, fileIconFor } from "./fileIconFor";

/** Where each drawing is served from (small files are built into the app's script). */
const SOURCES: Record<FileIconName, string> = {
  python, markdown, json, toml, yaml, document, git, readme, table, database, html, css, javascript, typescript, image, console, jupyter, tune,
};

/** The picture for the file called `name`. Decorative: the name itself is always next to it. */
export function FileIcon({ name }: { name: string }) {
  return <img className="fi" src={SOURCES[fileIconFor(name)]} alt="" draggable={false} />;
}
