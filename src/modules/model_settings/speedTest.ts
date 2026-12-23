/**
 * `model_settings` module: the speed test, one short call to a role's model.
 *
 * Used by the Roles part of the Models settings ("Test") and by the Setup check after "Get
 * models", so both measure the same thing: Completions finishes one line of code
 * (fill-in-the-middle), the chat roles answer one short question with the role's own options.
 */
import { ChatMessage, ModelReply, chat, completeCode } from "./api";
import type { Role } from "./settings";
import type { RoleCall } from "./useModelSettings";

/** The code the Completions test asks the model to finish, and the question the others get. */
const CODE_TEST = { prefix: "def add(a, b):\n    ", suffix: "\n\n\nprint(add(2, 3))\n" };
const CHAT_TEST: ChatMessage[] = [{ role: "user", content: "In one sentence, what is a Python dictionary?" }];
/** Tokens the Completions test may use: one short line. */
const CODE_TEST_TOKENS = 48;

/**
 * Runs a short test of a role's model and resolves with its reply (`millis` is the time).
 * Side effect: one model call. Rejects with the server's error when the call fails.
 */
export function runRoleTest(role: Role, call: RoleCall): Promise<ModelReply> {
  return role === "completions"
    ? completeCode(call.endpoint, call.model, CODE_TEST.prefix, CODE_TEST.suffix, CODE_TEST_TOKENS)
    : chat(call.endpoint, call.model, CHAT_TEST, call.options);
}

/** "120 ms" or "2.4 s": a test's time, short. */
export function formatMillis(millis: number): string {
  return millis < 1000 ? `${millis} ms` : `${(millis / 1000).toFixed(1)} s`;
}
