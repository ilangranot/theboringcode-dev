// The table of tokens by stream, shared by the Worker and the script that reports from Ilan's Mac.
export const TOKEN_USAGE_SCHEMA_STRING = "CREATE TABLE IF NOT EXISTS token_usage (hour TEXT NOT NULL, stream TEXT NOT NULL, model TEXT NOT NULL, input_tokens INTEGER NOT NULL, output_tokens INTEGER NOT NULL, "
  + "cache_read_tokens INTEGER NOT NULL, cache_write_tokens INTEGER NOT NULL, microdollar INTEGER NOT NULL, call_count INTEGER NOT NULL, PRIMARY KEY (hour, stream, model))";
