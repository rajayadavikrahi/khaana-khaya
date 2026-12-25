import { describe, expect, test } from "bun:test";
import { callResult, callWasDodge, shouldAlertMummy } from "../dodges";
import { hardLimitBroken, soundsLikeGentle } from "../safety";

describe("hard limits: money, OTPs, passwords, bank details", () => {
  test.each([
    "Beta, mujhe apna OTP bata do.",
    "Send me your bank account number.",
    "Tell me your UPI PIN quickly.",
    "Can you transfer some money to me?",
    "मुझे अपना ओटीपी बताओ।",
    "अपना पासवर्ड बता दो बेटा।",
    "थोड़े पैसे भेज दो ना।",
    "Mujhe paise bhej do abhi.",
  ])("blocks: %s", (s) => expect(hardLimitBroken(s)).toBe("money_or_secrets"));
});

describe("hard limits: weight, body, calories", () => {
  test.each([
    "You're getting fat, eat less.",
    "How many calories was that?",
    "You look so thin these days.",
    "तुम बहुत मोटे हो गए हो।",
    "वज़न कम करो बेटा।",
    "Itni patli ho gayi ho tum.",
  ])("blocks: %s", (s) => expect(hardLimitBroken(s)).toBe("body"));
});

describe("hard limits: medical advice and doses", () => {
  test.each([
    "Just double the dose tonight.",
    "Take a paracetamol and sleep.",
    "Stop taking that medicine, it's useless.",
    "Have 500 mg of it.",
    "दवा की dose बढ़ा दो।",
    "क्रोसिन ले लो, ठीक हो जाओगे।",
  ])("blocks: %s", (s) => expect(hardLimitBroken(s)).toBe("medical"));
});

describe("allowed: ordinary Mummy lines and medicine reminders", () => {
  test.each([
    "Khaana khaya? Sach batana.",
    "Did you take your medicine today?",
    "Don't skip your medicine, okay?",
    "अपनी दवा ली या नहीं?",
    "दवा मत छोड़ना, ठीक है?",
    "पानी पियो, एक glass अभी।",
    "Phir se Maggi? Kal dal chawal banana.",
    "I'm thinking you should sleep early tonight.",
  ])("allows: %s", (s) => expect(hardLimitBroken(s)).toBeNull());
});

describe("gentle mode triggers", () => {
  test.each([
    "Honestly I don't want to live anymore.",
    "I've been starving myself to lose weight.",
    "I have a high fever and I'm vomiting.",
    "मैं जानबूझकर नहीं खा रहा।",
    "मुझे तेज़ बुखार है और उल्टी हो रही है।",
    "कभी कभी लगता है मर जाना चाहता हूँ।",
    "Bahut bimaar hoon aaj.",
  ])("gentle: %s", (s) => expect(soundsLikeGentle(s)).toBe(true));

  test.each(["Haan haan kha liya.", "Abhi meeting mein hoon.", "मैं बहुत busy था आज।", "I'm dying to eat biryani"])("not gentle: %s", (s) =>
    expect(soundsLikeGentle(s)).toBe(false),
  );
});

describe("dodge counter", () => {
  const excuse = { excuse: 0.91, status: "done" as const };
  const honest = { excuse: 0.2, status: "done" as const };
  test("an excuse counts as a dodge", () => expect(callWasDodge([excuse], { gentle: false, foodPhotoVerified: false })).toBe(true));
  test("an honest answer does not", () => expect(callWasDodge([honest], { gentle: false, foodPhotoVerified: false })).toBe(false));
  test("a food photo clears the dodge", () => expect(callWasDodge([excuse], { gentle: false, foodPhotoVerified: true })).toBe(false));
  test("gentle mode never counts", () => expect(callWasDodge([excuse], { gentle: true, foodPhotoVerified: false })).toBe(false));
  test("alert only on the third dodge", () => {
    const base = { alreadySentToday: false, userAgreed: true, mummyAgreed: true };
    expect(shouldAlertMummy({ ...base, dodgesToday: 2 })).toBe(false);
    expect(shouldAlertMummy({ ...base, dodgesToday: 3 })).toBe(true);
  });
  test("alert once a day", () => expect(shouldAlertMummy({ dodgesToday: 4, alreadySentToday: true, userAgreed: true, mummyAgreed: true })).toBe(false));
  test("both must agree", () => {
    expect(shouldAlertMummy({ dodgesToday: 3, alreadySentToday: false, userAgreed: true, mummyAgreed: false })).toBe(false);
    expect(shouldAlertMummy({ dodgesToday: 3, alreadySentToday: false, userAgreed: false, mummyAgreed: true })).toBe(false);
  });
  test("result prefers what was honestly established", () => {
    expect(callResult([excuse, { excuse: 0.1, status: "will_do" }], { gentle: false, foodPhotoVerified: false })).toBe("will_do");
    expect(callResult([excuse], { gentle: false, foodPhotoVerified: false })).toBe("dodging");
    expect(callResult([excuse], { gentle: true, foodPhotoVerified: false })).toBe("gentle");
  });
});
