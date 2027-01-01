// The owner's words on which projects and issues to look for. They are typed and saved in /cp, so there is no text in the code; without any, the search goes by contributions.json alone.
const MAX_INSTRUCTION_CHARACTER_INTEGER = 10000;

/**
 * Reads the saved instructions.
 *
 * @param {object} workerEnvironment Worker env with DB
 * @returns {Promise<string>} the text; "" when there is none
 */
export async function getInstructionString(workerEnvironment) {
  const controlRow = await workerEnvironment.DB.prepare("SELECT suggestion_instruction FROM contribution_control WHERE id = 1").first();
  return controlRow?.suggestion_instruction ?? "";
}

/**
 * Saves the instructions for the next search and the next automatic pick.
 *
 * @param {object} workerEnvironment Worker env with DB
 * @param {string} instructionString the text; "" clears it
 * @returns {Promise<void>}
 * @throws {RangeError} if it is too long
 */
export async function setInstructionString(workerEnvironment, instructionString) {
  if (instructionString.length > MAX_INSTRUCTION_CHARACTER_INTEGER) throw new RangeError(`Instructions: ${MAX_INSTRUCTION_CHARACTER_INTEGER} characters at most.`);
  // The live table is from before is_paused had a default.
  await workerEnvironment.DB.prepare("INSERT INTO contribution_control (id, is_paused, suggestion_instruction) VALUES (1, 0, ?) ON CONFLICT (id) DO UPDATE SET suggestion_instruction = excluded.suggestion_instruction").bind(instructionString.trim()).run();
}
