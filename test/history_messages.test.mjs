// The lines of the History tab: who wrote what, in the order it was written.
import { test } from "node:test";
import assert from "node:assert/strict";
import { getMessageList } from "../public/history_messages.mjs";

test("messages are in the order they were written, with who wrote them", () => {
  const getExchangeRow = (minuteString, columnDict) => ({ createdAtString: `2026-12-24T10:${minuteString}.000Z`, durationMillisecondInteger: 1000, toolString: "talk_to_theboringcode", visitorKeyString: "user:2", clientNameString: "", promptString: "", answerString: "", ...columnDict });
  const exchangeRowList = [
    getExchangeRow("02:00", { toolString: "review_code_changes", promptString: "third", answerString: "" }),
    getExchangeRow("01:00", { toolString: "chat", promptString: "second", answerString: null }),
    getExchangeRow("00:00", { clientNameString: "cursor", promptString: "first", answerString: "slow answer", durationMillisecondInteger: 90000 }),
  ];
  const getLineList = (isEveryone) => getMessageList(exchangeRowList, isEveryone).map(({ senderString, detailString, textString }) => `${senderString} (${detailString}): ${textString}`);
  assert.deepEqual(getLineList(true), ["Agent (Account 2 · cursor): first", "Customer (Account 2): second", "TBC (to Account 2): (no answer is kept for this one)", "TBC (to Account 2): slow answer", "Agent (Account 2): third", "TBC (to Account 2): (nothing to report)"]);
  assert.equal(getLineList(false)[0], "Agent (You · cursor): first");
});
