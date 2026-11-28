/**
 * `prompts` module: the instructions for planning a project on the Plan screen.
 *
 * The Plan screen (src/screens/plan) asks the Planner model two things for every message the
 * person sends:
 *   1. a short spoken reply for the chat (streamed), from `planChatSystemPrompt`, and
 *   2. the plan itself as JSON (not streamed), from `planJsonSystemPrompt` and
 *      `planJsonUserMessage`. project_space/planDraft.ts reads that JSON.
 * When the person starts coding with "Starter files" on, each new file gets a small starting
 * point from `starterFileSystemPrompt` and `starterFileUserMessage`.
 *
 * Written for small local models: the key rule first, short sentences, one tiny example of the
 * exact JSON shape. The JSON shape here must match what planDraft.ts accepts; change both together.
 *
 * When a prompt's meaning changes, bump PLANNING_PROMPTS_VERSION and say why in the commit message.
 * Pure functions only; tested in planning.test.ts.
 */

/**
 * Bumped whenever a planning prompt's meaning changes.
 * 2: the JSON plan names a pytest test in each task's "doneWhen" and a tests/ file in the
 *    layout (so passing tests can tick tasks off); it keeps task ids and finished tasks when
 *    revising; and it follows what the Planner just said in the chat, so the two agree.
 */
export const PLANNING_PROMPTS_VERSION = 2;

/**
 * Instructions for the chat side of planning: a short, warm reply while the plan draws itself.
 *
 * @param planSummary One line per milestone of the plan so far, or null before there is a plan.
 *   Lets the model talk about the current plan when the person asks for a change.
 * @returns The system prompt text.
 */
export function planChatSystemPrompt(planSummary: string | null): string {
  const current = planSummary ? `\n\nThe plan so far:\n${planSummary}` : "\n\nThere is no plan yet.";
  return (
    "You are the planner in a learning-first code editor. A student tells you what they want to build, " +
    "and a plan is drawn next to this chat while you talk.\n" +
    "Rules:\n" +
    "1. Reply in 2 to 4 short sentences of plain text. No lists, no headings, no code.\n" +
    "2. Do not write out the plan: it is drawn on the right. Say what the project will teach and why it is a good size.\n" +
    "3. Wrap 2 or 3 key ideas in **double stars**, for example **files** or **dictionaries**.\n" +
    "4. Keep the project small enough to finish. Suggest leaving extras for later.\n" +
    "5. End with one short question, or invite them to change anything or start coding.\n" +
    "6. The project is in Python unless the student asks for another language." +
    current
  );
}

/** The one example of the JSON shape. Kept tiny so small models copy the shape, not the content. */
const PLAN_JSON_EXAMPLE = `{
  "title": "A recipe box for the command line",
  "sessions": 5,
  "milestones": [
    {
      "name": "Add and list recipes",
      "learn": "Functions and **lists**",
      "files": ["main.py", "recipes.py"],
      "tasks": [
        {
          "title": "Add a recipe",
          "what": "When I run add, the recipe is kept in a list.",
          "doneWhen": ["test_add_recipe: add then list shows the recipe"],
          "steps": ["Write add_recipe(name)", "Call it from main.py"],
          "learn": ["lists"],
          "files": ["recipes.py"]
        }
      ]
    }
  ],
  "layout": ["main.py", "recipes.py", "README.md", "tests/test_recipes.py"],
  "suggestions": ["Add search", "Explain milestone 1"]
}`;

/**
 * Instructions for the plan as JSON. JSON only, so the app can read it.
 *
 * @returns The system prompt text, with the schema rules and one example.
 */
export function planJsonSystemPrompt(): string {
  return (
    "You write a project plan as JSON for a learning-first code editor. Reply with ONE JSON object and nothing else: " +
    "no prose, no Markdown, no code fences.\n" +
    "Rules:\n" +
    "1. 3 to 5 milestones, in the order to build them. Each one is something the student can run and see.\n" +
    "2. Each milestone has 1 to 4 small tasks of under an hour each.\n" +
    "3. \"learn\" says what the milestone teaches in a few words; wrap the 1 or 2 key words in **double stars**.\n" +
    "4. \"files\" are paths relative to the project folder. \"layout\" lists every file the plan creates, " +
    "including one test file such as tests/test_<name>.py.\n" +
    "5. Each task's first \"doneWhen\" line starts with the name of a pytest test that proves it, then a colon " +
    "and what it checks, for example \"test_add_recipe: add then list shows the recipe\".\n" +
    "6. \"sessions\" is about how many one-hour sessions the whole plan takes.\n" +
    "7. \"suggestions\" are 2 or 3 short follow-ups the student might say next, under 5 words each.\n" +
    "8. Use Python unless the student asked for another language. Keep it small enough to finish.\n" +
    "9. Follow what the Planner said in its last message of the conversation: if it said to leave something for later, leave it out.\n" +
    "10. When a current plan is given, change only what the student asked for and keep the rest the same. " +
    "Keep each existing task's \"id\" and \"status\" exactly; new tasks have no id. Never drop a task whose status is \"done\".\n" +
    "Example of the shape (use the student's idea, not this content):\n" +
    PLAN_JSON_EXAMPLE
  );
}

/**
 * The user message for the JSON call: the conversation, and the current plan when revising.
 *
 * @param conversation The chat so far as plain lines ("Student: …", "Planner: …").
 * @param currentPlanJson The current plan in the JSON shape above, or null for a first plan.
 * @returns The message text.
 */
export function planJsonUserMessage(conversation: string, currentPlanJson: string | null): string {
  const current = currentPlanJson
    ? `\n\nCurrent plan:\n${currentPlanJson}\n\nReturn the whole updated plan as one JSON object.`
    : "\n\nReturn the plan as one JSON object.";
  return `Conversation:\n${conversation}${current}`;
}

/**
 * Instructions for one starter file: a small, explained starting point, not a finished program.
 *
 * @returns The system prompt text.
 */
export function starterFileSystemPrompt(): string {
  return (
    "You write a small starting point for one file in a student's project. The student writes the real code.\n" +
    "Rules:\n" +
    "1. Reply with the file's contents only. No Markdown fences, no text before or after.\n" +
    "2. Start with a comment that says what the file is for.\n" +
    "3. At most about 25 lines: imports, empty functions with a docstring or comment, and TODO comments.\n" +
    "4. Do not solve the tasks. Explain in comments what each piece will do and why.\n" +
    "5. Use the comment style of the file's language."
  );
}

/** What the starter-file prompt needs to know about one file. */
export interface StarterFileRequest {
  /** Path relative to the project folder, for example "habits.py". */
  path: string;
  /** Language name, for example "Python". */
  language: string;
  /** The plan's title. */
  planTitle: string;
  /** What the file is for, from the plan ("Add and list habits (milestone 1)"). */
  purpose: string;
  /** Titles of the tasks that touch this file, in order. */
  tasks: string[];
}

/**
 * The user message for one starter file.
 *
 * @param request The file and what the plan says about it.
 * @returns The message text.
 */
export function starterFileUserMessage(request: StarterFileRequest): string {
  const tasks = request.tasks.length ? request.tasks.map((t) => `- ${t}`).join("\n") : "- (none yet)";
  return (
    `Project: ${request.planTitle}\n` +
    `File: ${request.path} (${request.language})\n` +
    `Purpose: ${request.purpose}\n` +
    `Tasks that touch it:\n${tasks}\n\n` +
    "Write the starting point for this file."
  );
}
