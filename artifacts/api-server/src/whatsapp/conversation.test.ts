import assert from "node:assert/strict";
import test from "node:test";
import {
  initialConversation,
  transitionConversation,
} from "./conversation";

test("Kiswahili booking requests require a final confirmation", () => {
  let state = initialConversation("whatsapp:+254700000001");
  for (const answer of [
    "BOOK",
    "Soko la Wakulima",
    "Westlands",
    "Nyanya",
    "makasha 3",
  ]) {
    const result = transitionConversation(state, answer);
    state = result.state;
  }

  assert.equal(state.stage, "confirm");
  assert.equal(state.market, "Soko la Wakulima");
  assert.equal(state.destination, "Westlands");
  assert.deepEqual(transitionConversation(state, "bado").intent, {
    type: "reply",
    text: "Tuma THIBITISHA kulituma ombi kwa msafirishaji, au CANCEL kulifuta.",
  });
  assert.equal(
    transitionConversation(state, "THIBITISHA").intent.type,
    "create_booking",
  );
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
  if (blocked.type === "reply") assert.match(blocked.text, /Umejiondoa/);
  const optedBackIn = transitionConversation(optedOut, "START");
  assert.equal(optedBackIn.state.optedOut, false);
  assert.equal(optedBackIn.state.stage, "menu");
});

test("menu FAQs request an AI answer with a safe Kiswahili fallback", () => {
  const result = transitionConversation(
    initialConversation("whatsapp:+254700000001"),
    "Mnafanya kazi vipi?",
  );
  assert.equal(result.intent.type, "ai_assist");
  if (result.intent.type === "ai_assist") {
    assert.match(result.intent.fallback, /Tuma 1/);
  }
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
