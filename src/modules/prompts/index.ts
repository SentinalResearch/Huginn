/**
 * `prompts` module: public entry point. See README.md in this folder.
 */
export {
  HINT_STEPS,
  MAX_CODE_TOKENS,
  MAX_IDEA_LINES,
  PROMPTS_VERSION,
  anotherWayPrompt,
  hintLadderPrompt,
  mentorSystemPrompt,
  directionReminder,
  fileReminder,
  numberLines,
  plannerSystemPrompt,
} from "./prompts";
export type { AnotherWayRequest, CodeContext, HintRequest, MentorExtras, MentorMode, PromptMessage } from "./prompts";
export { cutToTokens, estimateTokens, questionRoom, windowAround } from "./budget";
export { PLANNING_PROMPTS_VERSION, planChangeSystemPrompt, planChatSystemPrompt, planJsonSystemPrompt, planJsonUserMessage, starterFileSystemPrompt, starterFileUserMessage } from "./planning";
export type { StarterFileRequest } from "./planning";
export { CODE_MAP_PROMPTS_VERSION, lineNotesPrompt } from "./codeMap";
export type { LineNotesRequest } from "./codeMap";
export { ANOTHER_WAY_SCHEMA, HINT_LADDER_SCHEMA, LINE_NOTES_SCHEMA, NEW_TASK_SCHEMA, PLAN_CHANGE_SCHEMA, PLAN_SCHEMA, WRAP_UP_SCHEMA } from "./schemas";
export type { AnswerSchema } from "./schemas";
export { setupExplainPrompt, setupHelloPrompt } from "./setup";
