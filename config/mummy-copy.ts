/**
 * Everything Mummy reads or hears on her setup page, per language.
 * `spoken` lines are pre-recorded with the stock voice by `bun run make:prompts`
 * into public/voice/<lang>/<key>.mp3, so they cost nothing at runtime and must
 * not contain names.
 */
export type MummyLang = "hi" | "en";

type Copy = {
  langName: string;
  /** {child} is replaced with the child's name. */
  intro: string;
  start: string;
  useStock: string;
  listen: string;
  yourName: string;
  yourNamePlaceholder: string;
  consentTitle: string;
  /** {name}, {child}, {code} */
  consentSentence: string;
  consentHelp: string;
  record: string;
  stop: string;
  recordAgain: string;
  checking: string;
  consentOk: string;
  consentNo: string;
  linesTitle: string;
  linesHelp: string;
  making: string;
  previewTitle: string;
  previewPlay: string;
  previewYes: string;
  previewNo: string;
  notesTitle: string;
  notesHelp: string;
  notesListening: string;
  notesReading: string;
  notesConfirmTitle: string;
  notesConfirm: string;
  notesRedo: string;
  notesFields: Record<"nickname" | "foodsLoved" | "foodsAvoided" | "habits" | "reminderTimes" | "scoldings" | "neverSay", string>;
  dodgeTitle: string;
  dodgeHelp: string;
  dodgeYes: string;
  dodgeNo: string;
  doneTitle: string;
  doneHelp: string;
  manageHear: string;
  managePause: string;
  manageResume: string;
  manageDelete: string;
  deleteConfirmTitle: string;
  deleteConfirmHelp: string;
  deleteYes: string;
  deleteNo: string;
  deleted: string;
  expired: string;
  invalid: string;
  tooQuiet: string;
  tooLoud: string;
  tooShort: string;
  micBlocked: string;
  stockChosen: string;
  paused: string;
};

export const mummyCopy: Record<MummyLang, Copy> = {
  hi: {
    langName: "हिन्दी",
    intro: "{child} चाहते हैं कि खाना, पानी और नींद की याद दिलाने वाले calls आपकी आवाज़ में आएँ। फ़ैसला आपका है। तीन मिनट लगेंगे।",
    start: "शुरू करें",
    useStock: "मेरी आवाज़ नहीं, AI मम्मी की आवाज़ इस्तेमाल करें",
    listen: "सुनें",
    yourName: "आपका नाम",
    yourNamePlaceholder: "जैसे सुनीता",
    consentTitle: "यह लाइन ज़ोर से पढ़िए",
    consentSentence: "मैं {name} हूँ, और मैं Khaana Khaya को {child} के calls के लिए अपनी आवाज़ इस्तेमाल करने की अनुमति देती हूँ। मेरा code {code} है।",
    consentHelp: "बटन दबाइए, लाइन पढ़िए, फिर रोकिए। File upload नहीं होती, सिर्फ़ अभी की recording।",
    record: "Recording शुरू करें",
    stop: "रोकें",
    recordAgain: "फिर से record करें",
    checking: "जाँच रहे हैं…",
    consentOk: "धन्यवाद, आपकी अनुमति मिल गई।",
    consentNo: "पूरी लाइन साफ़ सुनाई नहीं दी, code के साथ। एक बार फिर पढ़िए।",
    linesTitle: "अब ऐसे बोलिए जैसे {child} से बात कर रही हों",
    linesHelp: "जैसे: आज क्या बनाया, या खाना time पे क्यों खाना चाहिए। 10 seconds काफ़ी है।",
    making: "आपकी AI आवाज़ बन रही है…",
    previewTitle: "अपनी AI आवाज़ सुनिए",
    previewPlay: "सुनें",
    previewYes: "हाँ, यह मेरी जैसी है",
    previewNo: "फिर से record करें",
    notesTitle: "अब {child} के बारे में बताइए",
    notesHelp: "बस बात कीजिए, दो मिनट तक: उन्हें क्या कहकर बुलाती हैं, क्या खाते हैं, क्या भूल जाते हैं, कब याद दिलाना है, और क्या कभी नहीं कहना।",
    notesListening: "सुन रहे हैं…",
    notesReading: "आपकी बातें लिख रहे हैं…",
    notesConfirmTitle: "क्या यह सही है?",
    notesConfirm: "हाँ, सही है",
    notesRedo: "फिर से बोलें",
    notesFields: {
      nickname: "प्यार का नाम",
      foodsLoved: "पसंद का खाना",
      foodsAvoided: "जो नहीं खाते",
      habits: "आदतें",
      reminderTimes: "याद दिलाने का time",
      scoldings: "पसंदीदा डाँट",
      neverSay: "यह कभी मत कहना",
    },
    dodgeTitle: "अगर {child} एक दिन में तीन बार टालें, तो क्या हम आपको बताएँ?",
    dodgeHelp: "आपको बस एक लाइन मिलेगी, उनकी बातें नहीं। {child} भी इसके लिए हाँ कह चुके हैं।",
    dodgeYes: "हाँ, बताइए",
    dodgeNo: "नहीं, रहने दीजिए",
    doneTitle: "हो गया!",
    doneHelp: "अब calls आपकी बताई बातों के साथ जाएँगे। इसी link से आप कभी भी आवाज़ रोक या मिटा सकती हैं।",
    manageHear: "मेरी AI आवाज़ सुनें",
    managePause: "मेरी आवाज़ रोकें",
    manageResume: "फिर से चालू करें",
    manageDelete: "मेरी आवाज़ हमेशा के लिए मिटाएँ",
    deleteConfirmTitle: "पक्का मिटाना है?",
    deleteConfirmHelp: "आपकी आवाज़ Sarvam से और हमारे database से हमेशा के लिए हट जाएगी। Calls AI मम्मी की आवाज़ में चलते रहेंगे।",
    deleteYes: "हाँ, मिटा दें",
    deleteNo: "नहीं",
    deleted: "आपकी आवाज़ मिटा दी गई।",
    expired: "यह link पुराना हो गया है। {child} से नया link भेजने को कहिए।",
    invalid: "यह link काम नहीं कर रहा। {child} से नया link भेजने को कहिए।",
    tooQuiet: "आवाज़ बहुत धीमी है। Phone पास रखकर बोलिए।",
    tooLoud: "आवाज़ बहुत तेज़ है। Phone थोड़ा दूर रखिए।",
    tooShort: "थोड़ा और बोलिए, कम से कम 5 seconds।",
    micBlocked: "Microphone की अनुमति नहीं मिली। Browser settings में microphone allow करके फिर कोशिश कीजिए।",
    stockChosen: "ठीक है, calls AI मम्मी की आवाज़ में होंगे।",
    paused: "आपकी आवाज़ रुकी हुई है। Calls AI मम्मी की आवाज़ में होंगे।",
  },
  en: {
    langName: "English",
    intro: "{child} would like reminder calls for food, water and sleep in your voice. It's your choice. It takes three minutes.",
    start: "Start",
    useStock: "Use the AI Mummy voice instead of mine",
    listen: "Listen",
    yourName: "Your name",
    yourNamePlaceholder: "For example, Sunita",
    consentTitle: "Read this line out loud",
    consentSentence: "I am {name}, and I allow Khaana Khaya to use my voice for calls to {child}. My code is {code}.",
    consentHelp: "Tap the button, read the line, then stop. Files can't be uploaded, only a recording made now.",
    record: "Start recording",
    stop: "Stop",
    recordAgain: "Record again",
    checking: "Checking…",
    consentOk: "Thank you, your permission is recorded.",
    consentNo: "We couldn't clearly hear the whole line with the code. Please read it once more.",
    linesTitle: "Now talk as if you're speaking to {child}",
    linesHelp: "For example, what you cooked today, or why meals on time matter. 10 seconds is enough.",
    making: "Making your AI voice…",
    previewTitle: "Hear your AI voice",
    previewPlay: "Play",
    previewYes: "Yes, it sounds like me",
    previewNo: "Record again",
    notesTitle: "Now tell us about {child}",
    notesHelp: "Just talk, for up to two minutes: what you call them, what they eat, what they forget, when to remind them, and anything never to say.",
    notesListening: "Listening…",
    notesReading: "Writing down what you said…",
    notesConfirmTitle: "Is this right?",
    notesConfirm: "Yes, that's right",
    notesRedo: "Say it again",
    notesFields: {
      nickname: "Pet name",
      foodsLoved: "Favourite food",
      foodsAvoided: "Doesn't eat",
      habits: "Habits",
      reminderTimes: "Reminder times",
      scoldings: "Favourite scoldings",
      neverSay: "Never say",
    },
    dodgeTitle: "If {child} dodges three times in a day, should we tell you?",
    dodgeHelp: "You'd get one line, never what they said. {child} has already agreed to this.",
    dodgeYes: "Yes, tell me",
    dodgeNo: "No, thank you",
    doneTitle: "All done!",
    doneHelp: "Calls will now use what you told us. You can pause or delete your voice from this same link at any time.",
    manageHear: "Hear my AI voice",
    managePause: "Pause my voice",
    manageResume: "Turn it back on",
    manageDelete: "Delete my voice forever",
    deleteConfirmTitle: "Delete your voice for good?",
    deleteConfirmHelp: "Your voice will be removed from Sarvam and from our database, forever. Calls will continue in the AI Mummy voice.",
    deleteYes: "Yes, delete it",
    deleteNo: "No",
    deleted: "Your voice has been deleted.",
    expired: "This link has expired. Ask {child} to send you a new one.",
    invalid: "This link doesn't work. Ask {child} to send you a new one.",
    tooQuiet: "That was very quiet. Hold the phone closer and speak normally.",
    tooLoud: "That was too loud. Hold the phone a little further away.",
    tooShort: "Please speak a little longer, at least 5 seconds.",
    micBlocked: "The microphone isn't allowed. Allow it in your browser settings and try again.",
    stockChosen: "Okay, calls will use the AI Mummy voice.",
    paused: "Your voice is paused. Calls will use the AI Mummy voice.",
  },
};

/** Pre-recorded spoken instructions (no names, no codes). */
export const spokenPrompts: Record<MummyLang, Record<string, string>> = {
  hi: {
    welcome: "नमस्ते। आपके बच्चे चाहते हैं कि खाने और पानी की याद दिलाने वाले calls आपकी आवाज़ में आएँ। फ़ैसला आपका है।",
    consent: "Screen पर लिखी लाइन, code के साथ, ज़ोर से पढ़िए। पहले बटन दबाइए, फिर पढ़िए, फिर रोकिए।",
    lines: "अब ऐसे बोलिए जैसे अपने बच्चे से बात कर रही हों। दस seconds काफ़ी है।",
    notes: "अब अपने बच्चे के बारे में बताइए। क्या खाते हैं, क्या भूल जाते हैं, और कब याद दिलाना है।",
    dodge: "अगर वो एक दिन में तीन बार टालें, तो क्या हम आपको बताएँ? आपको बस एक लाइन मिलेगी।",
  },
  en: {
    welcome: "Hello. Your child would like reminder calls for food and water in your voice. It's your choice.",
    consent: "Read the line on the screen out loud, with the code. Tap the button first, then read, then stop.",
    lines: "Now talk as if you're speaking to your child. Ten seconds is enough.",
    notes: "Now tell us about your child. What they eat, what they forget, and when to remind them.",
    dodge: "If they dodge three times in a day, should we tell you? You'd only get one line.",
  },
};

export function fill(template: string, vars: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (_, k: string) => vars[k] ?? "");
}
