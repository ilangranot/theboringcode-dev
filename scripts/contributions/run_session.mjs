// The runner of the open source contributions, in GitHub Actions (.github/workflows/contribute.yml): claims queued sessions from /cp's Worker one after another and runs each in a fresh container.
// The container holds the other project's code, Claude Code, one short-lived token for Claude and, for a session with TBC, one for TBC's MCP server; everything that could report a result or claim a session stays outside it.
import { AgentSession } from "./agent_session.mjs";
import { getClaimedSessionDict, SessionReporter } from "./session_reporter.mjs";

const SITE_ORIGIN_STRING = process.env.SITE_ORIGIN;

for (let sessionDict = await getClaimedSessionDict(SITE_ORIGIN_STRING); sessionDict; sessionDict = await getClaimedSessionDict(SITE_ORIGIN_STRING)) {
  const sessionReporter = new SessionReporter(SITE_ORIGIN_STRING, sessionDict.runnerTokenString);
  const agentSession = new AgentSession(sessionDict, sessionReporter);
  try {
    await sessionReporter.sendResult({ isFinished: true, ...await agentSession.getResultDict() });
    console.log(`session ${sessionDict.idInteger}: finished`);
  } catch (sessionError) {
    // The panel gets the reason; this log is public, so it gets none of the session's content.
    console.log(`session ${sessionDict.idInteger}: failed`);
    await sessionReporter.sendResult({ isFinished: false, summaryString: String(sessionError.message).slice(-3000) });
  } finally {
    await agentSession.close();
  }
}
