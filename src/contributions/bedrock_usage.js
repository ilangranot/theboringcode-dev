// Reads what an answer from Amazon Bedrock used. A streamed answer is binary (AWS event stream) with each Claude event in base64 inside; the first and last of them carry the usage.
const EVENT_REGEX = /"bytes":"([A-Za-z0-9+/=]+)"/g;

/**
 * Reads an answer's token usage.
 *
 * @param {ArrayBuffer} answerBuffer the whole answer, streamed or not
 * @param {boolean} isStreamed true for invoke-with-response-stream
 * @returns {object|null} Claude's usage, or null when the answer has none
 */
export function getBedrockUsageDict(answerBuffer, isStreamed) {
  const answerString = new TextDecoder("latin1").decode(answerBuffer);
  return isStreamed ? getStreamedUsageDict(answerString) : getPlainUsageDict(answerString);
}

function getPlainUsageDict(answerString) {
  try {
    return JSON.parse(answerString).usage ?? null;
  } catch {
    return null;
  }
}

function getStreamedUsageDict(answerString) {
  const usageDictList = [...answerString.matchAll(EVENT_REGEX)].map(([, eventBase64String]) => JSON.parse(atob(eventBase64String))).map((eventDict) => eventDict.message?.usage ?? eventDict.usage).filter(Boolean);
  // message_delta repeats some counts as they stand at the end, so the last one wins.
  return usageDictList.length ? Object.assign({}, ...usageDictList) : null;
}
