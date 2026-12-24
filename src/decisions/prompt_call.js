// Which session_log rows are prompts to TBC: a review, a question or a chat message, answered or not.
export const PROMPT_CALL_CONDITION_STRING = "(mcp_tool IN ('review_code_changes', 'talk_to_theboringcode') OR (path IN ('/review', '/api/chat') AND http_method = 'POST'))";
export const TOOL_COLUMN_STRING = "CASE WHEN session_type = 'review' THEN 'review_hook' WHEN path = '/api/chat' THEN 'chat' ELSE mcp_tool END AS toolString";
