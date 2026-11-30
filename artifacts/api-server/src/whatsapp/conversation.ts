export type ConversationStage =
  | "menu"
  | "market"
  | "destination"
  | "goods"
  | "quantity"
  | "confirm"
  | "track_ref";

export type ConversationState = {
  phone: string;
  stage: ConversationStage;
  market: string;
  destination: string;
  goods: string;
  quantity: string;
  optedOut: boolean;
};

export type ConversationIntent =
  | { type: "reply"; text: string }
  | { type: "create_booking" }
  | { type: "track_booking"; bookingRef: string };

export type ConversationTransition = {
  state: ConversationState;
  intent: ConversationIntent;
};

export const initialConversation = (phone: string): ConversationState => ({
  phone,
  stage: "menu",
  market: "",
  destination: "",
  goods: "",
  quantity: "",
  optedOut: false,
});

const menuReply =
  "Karibu Soko Matatu! Reply:\n1. Request a shared cargo ride\n2. Track a booking\n\nType HELP for help or STOP to opt out.";

const resetDraft = (state: ConversationState): ConversationState => ({
  ...state,
  stage: "menu",
  market: "",
  destination: "",
  goods: "",
  quantity: "",
});

const reply = (
  state: ConversationState,
  text: string,
): ConversationTransition => ({ state, intent: { type: "reply", text } });

export function transitionConversation(
  current: ConversationState,
  rawText: string,
): ConversationTransition {
  const text = rawText.trim();
  const command = text.toLocaleLowerCase();

  if (command === "stop" || command === "unsubscribe") {
    return reply(
      { ...resetDraft(current), optedOut: true },
      "You are opted out of Soko Matatu WhatsApp messages. Reply START to opt back in.",
    );
  }

  if (command === "start") {
    return reply(
      { ...initialConversation(current.phone), optedOut: false },
      menuReply,
    );
  }

  if (current.optedOut) {
    return reply(
      current,
      "You are opted out. Reply START to opt back in.",
    );
  }

  if (command === "help") {
    return reply(
      current,
      "To request a shared cargo ride, reply BOOK. To track a booking, reply TRACK. Type CANCEL to stop the current request.",
    );
  }

  if (command === "cancel") {
    return reply(resetDraft(current), `Request cancelled.\n\n${menuReply}`);
  }

  if (command === "menu" || command === "hi" || command === "hello") {
    return reply(resetDraft(current), menuReply);
  }

  if (
    command === "book" ||
    command === "new booking" ||
    (current.stage === "menu" && command === "1")
  ) {
    return reply(
      { ...resetDraft(current), stage: "market" },
      "Which market are your goods leaving from? Type the market name.",
    );
  }

  if (
    command === "track" ||
    command === "track booking" ||
    (current.stage === "menu" && command === "2")
  ) {
    return reply(
      { ...resetDraft(current), stage: "track_ref" },
      "Send your booking reference, for example SM-AB12CD34.",
    );
  }

  if (current.stage === "market") {
    if (text.length < 2 || text.length > 120) {
      return reply(current, "Please send a market name between 2 and 120 characters.");
    }
    return reply(
      { ...current, market: text, stage: "destination" },
      "Where should the shared load take your goods?",
    );
  }

  if (current.stage === "destination") {
    if (text.length < 2 || text.length > 120) {
      return reply(current, "Please send a destination between 2 and 120 characters.");
    }
    return reply(
      { ...current, destination: text, stage: "goods" },
      "What goods are you carrying? A few words is enough.",
    );
  }

  if (current.stage === "goods") {
    if (text.length < 2 || text.length > 180) {
      return reply(current, "Please describe your goods in 2 to 180 characters.");
    }
    return reply(
      { ...current, goods: text, stage: "quantity" },
      "How much cargo do you have? Add bags, crates or an estimated weight.",
    );
  }

  if (current.stage === "quantity") {
    if (text.length < 1 || text.length > 180) {
      return reply(current, "Please describe your quantity in 1 to 180 characters.");
    }
    return reply(
      { ...current, quantity: text, stage: "confirm" },
      `Please check your request:\nFrom: ${current.market}\nTo: ${current.destination}\nGoods: ${current.goods}\nAmount: ${text}\n\nReply CONFIRM to send it to the dispatcher, or CANCEL to start over.`,
    );
  }

  if (current.stage === "confirm") {
    if (command === "confirm" || command === "yes") {
      return {
        state: resetDraft(current),
        intent: { type: "create_booking" },
      };
    }
    return reply(
      current,
      "Reply CONFIRM to send this request to the dispatcher, or CANCEL to discard it.",
    );
  }

  if (current.stage === "track_ref") {
    const bookingRef = text.replaceAll(/\s+/g, "").toUpperCase();
    if (!/^SM-[A-Z0-9]{8}$/.test(bookingRef)) {
      return reply(
        current,
        "That reference does not look right. Send it like SM-AB12CD34, or type CANCEL.",
      );
    }
    return {
      state: { ...current, stage: "menu" },
      intent: { type: "track_booking", bookingRef },
    };
  }

  return reply(current, menuReply);
}
