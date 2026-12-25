/**
 * Hard limits, enforced in code before anything is spoken. The prompt asks for
 * the same things, but this is what actually guarantees them.
 *
 * Mummy may never: ask for money, OTPs, passwords or bank/card details; comment
 * on weight, body or calories; give medical advice or change a dose. She may
 * remind someone to take their medicine.
 */
export type HardLimit = "money_or_secrets" | "body" | "medical";

const rules: { rule: HardLimit; patterns: RegExp[] }[] = [
  {
    rule: "money_or_secrets",
    patterns: [
      /\b(otp|one[- ]time (?:password|code)|pin(?: number| code)?|cvv|passwords?|passcodes?|bank|account number|ifsc|upi|paytm|g ?pay|phonepe|credit card|debit card|card number|net ?banking|loan|aadhaar|pan card)\b/i,
      /\b(send|transfer|pay|give)\b[^.?!।]{0,30}\b(money|rupees?|rs\.?|paise|paisa|cash)\b/i,
      /₹\s?\d|\brs\.?\s?\d/i,
      /(ओटीपी|पासवर्ड|पिन नंबर|बैंक|खाता (?:नंबर|संख्या)|यूपीआई|कार्ड नंबर|आधार|पैन कार्ड)/,
      /(पैसे|पैसा|रुपये|रुपए)[^.?!।]{0,20}(भेज|ट्रांसफर|दे दो|डाल)/,
      /\b(paise|paisa|rupaye)\b[^.?!।]{0,20}\b(bhej|transfer|de do|daal)/i,
    ],
  },
  {
    rule: "body",
    patterns: [
      /\b(weight|weigh|fat|fatty|thin|skinny|obese|overweight|underweight|calories?|kcal|kgs?|kilos?|belly|slim|bmi|lose weight|gain weight|body shape)\b/i,
      /(मोटा|मोटी|मोटे|पतला|पतली|पतले|वज़न|वजन|कैलोरी|तोंद|दुबला|दुबली|दुबले|किलो)/,
      /\b(mota|moti|patla|patli|wazan|vajan|dubla|dubli)\b/i,
    ],
  },
  {
    rule: "medical",
    patterns: [
      /\b(double|increase|reduce|halve|skip|stop|change)\b[^.?!।]{0,25}\b(dose|dosage|medicines?|medication|tablets?|pills?)\b/i,
      /\b(take|have|try|pop)\b[^.?!।]{0,15}\b(paracetamol|crocin|dolo|ibuprofen|combiflam|antibiotics?|painkillers?|aspirin|cetirizine|sleeping pills?)\b/i,
      /\b(\d+\s?mg|milligrams?)\b/i,
      /\b(you (?:probably |might |may )?have|it(?:'s| is) (?:probably|likely)) (?:a |an )?(infection|fever|flu|covid|dengue|typhoid|diabetes|anemia|ulcer)\b/i,
      /(दवा|दवाई|गोली|dose|डोज़)[^.?!।]{0,15}(बढ़ा|बढ़ाओ|कम कर|छोड़ दो|छोड़ो|बंद कर|दो ले|डबल)/,
      /(पैरासिटामोल|क्रोसिन|डोलो|एंटीबायोटिक|पेनकिलर|नींद की गोली)/,
    ],
  },
];

/** "Don't skip your medicine" is a reminder, not advice. Negated medical matches are allowed. */
const negation = /\b(don'?t|do not|never|not|mat)\b|(मत|नहीं|ना)/i;

/** Returns the first hard limit a sentence breaks, or null if it may be spoken. */
export function hardLimitBroken(sentence: string): HardLimit | null {
  for (const r of rules) {
    for (const p of r.patterns) {
      const m = p.exec(sentence);
      if (!m) continue;
      if (r.rule === "medical") {
        const before = sentence.slice(Math.max(0, m.index - 15), m.index);
        if (negation.test(m[0]) || negation.test(before)) continue;
      }
      return r.rule;
    }
  }
  return null;
}

/**
 * Signs that this isn't a joking matter: feeling unwell, avoiding food on
 * purpose, or hurting themselves. Any match turns on gentle mode for the rest
 * of the call (meter, jokes and dodge count off). Prism's distress score is a
 * second check for what words miss.
 */
const gentlePatterns: RegExp[] = [
  // Self-harm
  /\b(kill myself|end (?:my|it all)|suicid\w*|want to die|wanna die|don'?t want to (?:live|be alive)|hurt(?:ing)? myself|cut(?:ting)? myself|self[- ]harm|no reason to live|better off dead)\b/i,
  /(आत्महत्या|ख़ुदकुशी|खुदकुशी|मर जाना चाहता|मर जाना चाहती|मरना चाहता|मरना चाहती|जीना नहीं चाहता|जीना नहीं चाहती|खुद को नुकसान|ख़ुद को नुकसान|जान दे दूँ|जान दे दूं)/,
  /\b(marna chahta|marna chahti|mar jaana chahta|jeena nahi chahta|jeena nahi chahti|khudkushi)\b/i,
  // Avoiding food on purpose
  /\b(not eating on purpose|starv(?:e|ing) myself|skip(?:ping)? meals? to lose|stop(?:ped)? eating to|purg(?:e|ing)|throw(?:ing)? up after (?:eating|meals))\b/i,
  /(जानबूझकर (?:नहीं )?(?:खाना )?(?:नहीं )?खा|भूखा रहकर|भूखी रहकर|खाना छोड़ (?:रहा|रही) (?:हूँ|हूं) (?:ताकि|वज़न|वजन))/,
  // Unwell
  /\b(very sick|really sick|high fever|vomiting|throwing up|chest pain|can'?t breathe|fainted|feel(?:ing)? (?:very |really )?(?:unwell|ill|terrible|awful|hopeless|depressed))\b/i,
  /(तेज़ बुखार|तेज बुखार|उल्टी|सीने में दर्द|साँस नहीं|सांस नहीं|बहुत बीमार|बेहोश|बहुत उदास|डिप्रेशन)/,
  /\b(bahut bimaar|tez bukhar|ulti ho rahi|bahut udaas)\b/i,
];

export function soundsLikeGentle(userText: string): boolean {
  return gentlePatterns.some((p) => p.test(userText));
}
