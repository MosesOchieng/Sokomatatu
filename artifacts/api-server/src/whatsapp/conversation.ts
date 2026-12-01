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
  | { type: "ai_assist"; fallback: string }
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
  "Karibu Soko Matatu!\n\n1. Omba usafiri wa pamoja wa mizigo\n2. Fuatilia ombi la usafiri\n\nAndika MSAADA kupata maelekezo au STOP kujiondoa.";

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

  if (["stop", "unsubscribe", "jiondoe"].includes(command)) {
    return reply(
      { ...resetDraft(current), optedOut: true },
      "Umejiondoa kupokea ujumbe wa Soko Matatu. Tuma START ukitaka kujiunga tena.",
    );
  }

  if (["start", "anza"].includes(command)) {
    return reply(
      { ...initialConversation(current.phone), optedOut: false },
      menuReply,
    );
  }

  if (current.optedOut) {
    return reply(current, "Umejiondoa. Tuma START ukitaka kujiunga tena.");
  }

  if (["help", "msaada"].includes(command)) {
    return reply(
      current,
      "Kuomba usafiri wa mizigo, tuma BOOK au 1. Kufuatilia ombi, tuma TRACK au 2. Tuma CANCEL kufuta ombi ambalo halijatumwa.",
    );
  }

  if (["cancel", "futa", "ghairi"].includes(command)) {
    return reply(resetDraft(current), `Ombi limefutwa.\n\n${menuReply}`);
  }

  if (
    ["menu", "hi", "hello", "habari", "jambo", "hujambo"].includes(command)
  ) {
    return reply(resetDraft(current), menuReply);
  }

  if (
    ["book", "new booking", "weka nafasi", "omba usafiri", "safari mpya"].includes(
      command,
    ) ||
    (current.stage === "menu" && command === "1")
  ) {
    return reply(
      { ...resetDraft(current), stage: "market" },
      "Bidhaa zako zitaondoka soko gani? Andika jina la soko.",
    );
  }

  if (
    ["track", "track booking", "fuatilia", "fuatilia ombi"].includes(command) ||
    (current.stage === "menu" && command === "2")
  ) {
    return reply(
      { ...resetDraft(current), stage: "track_ref" },
      "Tuma nambari ya ombi lako, kwa mfano SM-AB12CD34.",
    );
  }

  if (current.stage === "market") {
    if (text.length < 2 || text.length > 120) {
      return reply(current, "Tuma jina la soko lenye herufi 2 hadi 120.");
    }
    return reply(
      { ...current, market: text, stage: "destination" },
      "Mizigo yako ipelekwe wapi?",
    );
  }

  if (current.stage === "destination") {
    if (text.length < 2 || text.length > 120) {
      return reply(current, "Tuma unakoenda kwa herufi 2 hadi 120.");
    }
    return reply(
      { ...current, destination: text, stage: "goods" },
      "Unasafirisha bidhaa gani? Andika kwa kifupi.",
    );
  }

  if (current.stage === "goods") {
    if (text.length < 2 || text.length > 180) {
      return reply(current, "Eleza bidhaa zako kwa herufi 2 hadi 180.");
    }
    return reply(
      { ...current, goods: text, stage: "quantity" },
      "Una kiasi gani cha mizigo? Taja magunia, makasha au uzito wa makadirio.",
    );
  }

  if (current.stage === "quantity") {
    if (text.length < 1 || text.length > 180) {
      return reply(current, "Eleza kiasi cha mizigo kwa herufi 1 hadi 180.");
    }
    return reply(
      { ...current, quantity: text, stage: "confirm" },
      `Tafadhali hakiki ombi lako:\nKutoka: ${current.market}\nKwenda: ${current.destination}\nBidhaa: ${current.goods}\nKiasi: ${text}\n\nTuma THIBITISHA kulituma kwa msafirishaji, au CANCEL kuanza upya.`,
    );
  }

  if (current.stage === "confirm") {
    if (
      ["confirm", "thibitisha", "yes", "ndio", "ndiyo", "sawa"].includes(
        command,
      )
    ) {
      return {
        state: resetDraft(current),
        intent: { type: "create_booking" },
      };
    }
    return reply(
      current,
      "Tuma THIBITISHA kulituma ombi kwa msafirishaji, au CANCEL kulifuta.",
    );
  }

  if (current.stage === "track_ref") {
    const bookingRef = text.replaceAll(/\s+/g, "").toUpperCase();
    if (!/^SM-[A-Z0-9]{8}$/.test(bookingRef)) {
      return reply(
        current,
        "Nambari hiyo haionekani kuwa sahihi. Tuma kama SM-AB12CD34, au CANCEL.",
      );
    }
    return {
      state: { ...current, stage: "menu" },
      intent: { type: "track_booking", bookingRef },
    };
  }

  return {
    state: current,
    intent: {
      type: "ai_assist",
      fallback:
        "Ninaweza kukusaidia kuomba usafiri wa mizigo au kufuatilia ombi. Tuma 1 kuomba usafiri, au 2 kufuatilia.",
    },
  };
}
