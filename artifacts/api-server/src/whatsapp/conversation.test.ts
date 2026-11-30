import assert from "node:assert/strict";
import test from "node:test";
import {
  initialConversation,
  transitionConversation,
} from "./conversation";

test("booking requests require a final confirmation", () => {
  let state = initialConversation("whatsapp:+254700000001");
  for (const answer of ["BOOK", "Wakulima Market", "Westlands", "Tomatoes", "3 crates"]) {
    const result = transitionConversation(state, answer);
    state = result.state;
  }

  assert.equal(state.stage, "confirm");
  assert.equal(state.market, "Wakulima Market");
  assert.equal(state.destination, "Westlands");
  assert.deepEqual(transitionConversation(state, "not yet").intent, {
    type: "reply",
    text: "Reply CONFIRM to send this request to the dispatcher, or CANCEL to discard it.",
  });
  assert.equal(transitionConversation(state, "CONFIRM").intent.type, "create_booking");
});

test("numeric cargo amounts are not treated as menu commands mid-request", () => {
  const state = {
    ...initialConversation("whatsapp:+254700000001"),
    stage: "quantity" as const,
    market: "Gikomba",
    destination: "Nairobi CBD",
    goods: "Onions",
  };

  const result = transitionConversation(state, "2");
  assert.equal(result.state.quantity, "2");
  assert.equal(result.state.stage, "confirm");
});

test("STOP blocks further requests until START", () => {
  const optedOut = transitionConversation(
    initialConversation("whatsapp:+254700000001"),
    "STOP",
  ).state;

  assert.equal(optedOut.optedOut, true);
  const blocked = transitionConversation(optedOut, "BOOK").intent;
  assert.equal(blocked.type, "reply");
  if (blocked.type === "reply") assert.match(blocked.text, /opted out/i);
  const optedBackIn = transitionConversation(optedOut, "START");
  assert.equal(optedBackIn.state.optedOut, false);
  assert.equal(optedBackIn.state.stage, "menu");
});

test("tracking accepts only a booking reference shape", () => {
  const state = {
    ...initialConversation("whatsapp:+254700000001"),
    stage: "track_ref" as const,
  };
  assert.equal(
    transitionConversation(state, "SM-AB12CD34").intent.type,
    "track_booking",
  );
  assert.equal(
    transitionConversation(state, "not a booking").state.stage,
    "track_ref",
  );
});
