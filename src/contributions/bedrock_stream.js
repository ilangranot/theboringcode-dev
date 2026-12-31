// Writes a finished Claude answer as Amazon Bedrock streams one. Claude Code only streams, and our AWS user may only make plain calls, so the gateway asks for the whole answer and hands it over in this form.
// The format is AWS's event stream (vnd.amazon.eventstream): each message is its length, its headers' length and their checksum, the headers, the content, and a checksum of all of it.
const HEADER_DICT = { ":event-type": "chunk", ":content-type": "application/json", ":message-type": "event" };
const STRING_HEADER_TYPE_INTEGER = 7;
const PRELUDE_BYTE_INTEGER = 12;
const CHECKSUM_BYTE_INTEGER = 4;
const CHECKSUM_POLYNOMIAL_INTEGER = 0xedb88320;
const textEncoder = new TextEncoder();
const HEADER_BYTE_LIST = Object.entries(HEADER_DICT).flatMap(([nameString, valueString]) => [nameString.length, ...textEncoder.encode(nameString), STRING_HEADER_TYPE_INTEGER, 0, valueString.length, ...textEncoder.encode(valueString)]);
// Each kind of content block: how it starts, and the pieces that fill it. A kind that isn't here starts complete.
const BLOCK_PART_DICT_BY_TYPE = {
  text: ({ text }) => ({ startDict: { text: "" }, deltaDictList: [{ type: "text_delta", text }] }),
  tool_use: ({ input }) => ({ startDict: { input: {} }, deltaDictList: [{ type: "input_json_delta", partial_json: JSON.stringify(input) }] }),
  thinking: ({ thinking, signature }) => ({ startDict: { thinking: "", signature: "" }, deltaDictList: [{ type: "thinking_delta", thinking }, { type: "signature_delta", signature }] }),
};

/**
 * Writes an answer as an event stream.
 *
 * @param {object} messageDict Claude's whole answer, as the plain call returns it
 * @returns {Uint8Array} the body of an invoke-with-response-stream answer
 */
export function getEventStreamByteArray(messageDict) {
  const eventByteArrayList = getEventDictList(messageDict).map(getEventByteArray);
  const streamByteArray = new Uint8Array(eventByteArrayList.reduce((lengthInteger, eventByteArray) => lengthInteger + eventByteArray.length, 0));
  let offsetInteger = 0;
  for (const eventByteArray of eventByteArrayList) {
    streamByteArray.set(eventByteArray, offsetInteger);
    offsetInteger += eventByteArray.length;
  }
  return streamByteArray;
}

function getEventDictList({ content: blockDictList, stop_reason: stopReasonString, stop_sequence: stopSequenceString, usage, ...messageDict }) {
  return [
    { type: "message_start", message: { ...messageDict, content: [], stop_reason: null, stop_sequence: null, usage: { ...usage, output_tokens: 0 } } },
    ...blockDictList.flatMap(getBlockEventDictList),
    { type: "message_delta", delta: { stop_reason: stopReasonString, stop_sequence: stopSequenceString }, usage },
    { type: "message_stop" },
  ];
}

function getBlockEventDictList(blockDict, blockIndexInteger) {
  const { startDict, deltaDictList } = BLOCK_PART_DICT_BY_TYPE[blockDict.type]?.(blockDict) ?? { startDict: {}, deltaDictList: [] };
  return [
    { type: "content_block_start", index: blockIndexInteger, content_block: { ...blockDict, ...startDict } },
    ...deltaDictList.map((deltaDict) => ({ type: "content_block_delta", index: blockIndexInteger, delta: deltaDict })),
    { type: "content_block_stop", index: blockIndexInteger },
  ];
}

function getEventByteArray(eventDict) {
  const contentByteArray = textEncoder.encode(JSON.stringify({ bytes: getBase64String(JSON.stringify(eventDict)) }));
  const eventByteArray = new Uint8Array(PRELUDE_BYTE_INTEGER + HEADER_BYTE_LIST.length + contentByteArray.length + CHECKSUM_BYTE_INTEGER);
  const eventView = new DataView(eventByteArray.buffer);
  eventView.setUint32(0, eventByteArray.length);
  eventView.setUint32(4, HEADER_BYTE_LIST.length);
  eventView.setUint32(8, getCrc32ChecksumInteger(eventByteArray.subarray(0, 8)));
  eventByteArray.set(HEADER_BYTE_LIST, PRELUDE_BYTE_INTEGER);
  eventByteArray.set(contentByteArray, PRELUDE_BYTE_INTEGER + HEADER_BYTE_LIST.length);
  const checksumOffsetInteger = eventByteArray.length - CHECKSUM_BYTE_INTEGER;
  eventView.setUint32(checksumOffsetInteger, getCrc32ChecksumInteger(eventByteArray.subarray(0, checksumOffsetInteger)));
  return eventByteArray;
}

function getBase64String(textString) {
  return btoa(Array.from(textEncoder.encode(textString), (byteInteger) => String.fromCharCode(byteInteger)).join(""));
}

function getCrc32ChecksumInteger(byteArray) {
  let checksumInteger = 0xffffffff;
  for (const byteInteger of byteArray) {
    checksumInteger ^= byteInteger;
    for (let bitInteger = 0; bitInteger < 8; bitInteger += 1) checksumInteger = (checksumInteger >>> 1) ^ (checksumInteger & 1 ? CHECKSUM_POLYNOMIAL_INTEGER : 0);
  }
  return (checksumInteger ^ 0xffffffff) >>> 0;
}
