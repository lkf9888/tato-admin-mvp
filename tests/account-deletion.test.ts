import assert from "node:assert/strict";
import test from "node:test";

import {
  DELETE_REQUEST_TTL_MS,
  allowDeleteRequestMail,
  signDeleteRequestToken,
  textToMailHtml,
  verifyDeleteRequestToken,
} from "../lib/account-deletion";

test("a deletion link names its account for an hour, then stops working", () => {
  const now = Date.now();
  const token = signDeleteRequestToken("user_1", "A@x.co", now);
  assert.deepEqual(verifyDeleteRequestToken(token, now + 1000), { userId: "user_1", email: "a@x.co" });
  assert.equal(verifyDeleteRequestToken(token, now + DELETE_REQUEST_TTL_MS + 1), null);
});

test("a forged, edited or missing token names nobody", () => {
  const token = signDeleteRequestToken("user_1", "a@x.co");
  const [payload, signature] = token.split(".");
  const otherPayload = Buffer.from(JSON.stringify({ uid: "user_2", em: "a@x.co", exp: Date.now() + 60_000 })).toString("base64url");
  assert.equal(verifyDeleteRequestToken(`${otherPayload}.${signature}`), null);
  assert.equal(verifyDeleteRequestToken(`${payload}.${signature}x`), null);
  assert.equal(verifyDeleteRequestToken(`${payload}`), null);
  assert.equal(verifyDeleteRequestToken(`${token}.extra`), null);
  assert.equal(verifyDeleteRequestToken(undefined), null);
  assert.equal(verifyDeleteRequestToken(""), null);
});

test("one email per address a minute, ten per IP an hour", () => {
  const now = 1_000_000;
  assert.equal(allowDeleteRequestMail({ email: "a@x.co", ip: "1.1.1.1" }, now), true);
  assert.equal(allowDeleteRequestMail({ email: "a@x.co", ip: "1.1.1.1" }, now + 1000), false);
  assert.equal(allowDeleteRequestMail({ email: "a@x.co", ip: "1.1.1.1" }, now + 61_000), true);
  for (let i = 0; i < 8; i += 1) assert.equal(allowDeleteRequestMail({ email: `b${i}@x.co`, ip: "1.1.1.1" }, now + 62_000), true);
  assert.equal(allowDeleteRequestMail({ email: "c@x.co", ip: "1.1.1.1" }, now + 63_000), false);
  assert.equal(allowDeleteRequestMail({ email: "c@x.co", ip: "2.2.2.2" }, now + 63_000), true);
});

test("mail HTML escapes what a person typed", () => {
  const html = textToMailHtml('Name: <b>"x"</b> & http://evil.test/"onmouseover=');
  assert.ok(!html.includes("<b>"));
  assert.ok(!html.includes('"onmouseover'));
});
