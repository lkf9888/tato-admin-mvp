import assert from "node:assert/strict";
import test from "node:test";

import { extractGuestMessageText } from "../lib/turo-subjects";

const header = "Guillaume has sent you a message about your Tesla Model Y.";
const mail = (first: string, message: string) =>
  `${first}\r\n\r\n${message}\r\n\r\nReply https://turo.com/reservation/1/messages\r\n\r\nTesla Model Y 2020\r\n`;

test("main account: the header line is dropped", () => {
  assert.equal(
    extractGuestMessageText(mail(header, "Where do I park?"), "Guillaume has sent you a message about your Tesla Model Y"),
    "Where do I park?",
  );
});

test("co-host prefix on the subject only: the header line is still dropped", () => {
  for (const prefix of ["(Kevin's vehicle) - ", "(Kevin’s vehicles) – ", "(SPEEDX's vehicle) - "]) {
    assert.equal(
      extractGuestMessageText(
        mail(header, "Where do I park?\nIs it free?"),
        `${prefix}Guillaume has sent you a message about your Tesla Model Y`,
      ),
      "Where do I park?\nIs it free?",
      prefix,
    );
  }
});

test("co-host prefix on both, or on the header only", () => {
  const plain = "Guillaume has sent you a message about your Tesla Model Y";
  const prefixed = `(Kevin's vehicle) - ${plain}`;
  assert.equal(extractGuestMessageText(mail(`(Kevin’s vehicle) - ${header}`, "Thanks"), prefixed), "Thanks");
  assert.equal(extractGuestMessageText(mail(`(Kevin's vehicle) - ${header}`, "Thanks"), plain), "Thanks");
});

test("a guest's own words in brackets are kept as written", () => {
  const message = "(My wife’s phone) - call her if I'm late";
  assert.equal(
    extractGuestMessageText(mail(header, message), "(Kevin's vehicle) - Guillaume has sent you a message about your Tesla Model Y"),
    message,
  );
});

test("a co-hosted mail with only the header and no message gives null", () => {
  assert.equal(
    extractGuestMessageText(
      `${header}\n\nReply https://turo.com/reservation/1/messages`,
      "(Kevin's vehicle) - Guillaume has sent you a message about your Tesla Model Y",
    ),
    null,
  );
});
