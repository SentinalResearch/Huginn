/**
 * `project_setup` module: public entry point. Other modules import from here only.
 * See README.md in this folder.
 */
export { chooseLocation, createProject, detectCondaEnvs, detectPythons, homeFolder, projectConfig } from "./api";
export type { CondaEnv, CondaInfo, EnvChoice, ProjectConfig, PythonFound } from "./api";
export {
  DEFAULT_LOCATION,
  ENV_NOUN,
  ENV_ROW_LABEL,
  NEW_CONDA_ENV,
  PLACEHOLDER_NAME,
  condaNameFrom,
  condaNameProblem,
  envChoiceFor,
  envHint,
  envOptions,
  expandTilde,
  joinPath,
  madeLineTail,
  nameProblem,
  shortVersion,
  tildePath,
} from "./setup";
export type { EnvKind, EnvOption } from "./setup";
