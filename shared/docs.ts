import { teleManas } from "../config/helplines";
import { languages } from "../config/languages";
import { limits } from "../config/limits";
import { freeEntitlements, freeTrialDays, guaranteedMinutes, plusEntitlements, priceFor, typicalMinutes } from "../config/plans";
import { laterMinutes, reminderDefaults } from "../config/reminders";

/**
 * Help pages, written for people who have never set up an app like this.
 * Numbers come from config, so the docs can't drift from what the app does.
 */
export type Block =
  | { t: "p"; text: string }
  | { t: "steps"; items: string[] }
  | { t: "list"; items: string[] }
  | { t: "tip"; text: string }
  | { t: "table"; rows: [string, string][] }
  | { t: "link"; label: string; href: string };

export type DocSection = { id: string; group: string; title: string; summary: string; blocks: Block[] };

const callMinutes = Math.round(limits.call.maxSeconds / 60);
const liveLanguages = languages
  .filter((l) => l.enabled)
  .map((l) => l.name)
  .join(", ");

export const docGroups = ["Start here", "Calls", "For Mummy", "Safety and privacy", "Help"] as const;

export const docs: DocSection[] = [
  {
    id: "what-it-is",
    group: "Start here",
    title: "What Khaana Khaya does",
    summary: "An AI that calls you in your mother's voice, with her permission.",
    blocks: [
      { t: "p", text: "Khaana Khaya calls you at the times you choose and asks if you've eaten, had water, taken your medicine or gone to bed. It speaks in your mother's own voice, once she has said yes and recorded a short clip." },
      { t: "p", text: "Every call starts with one fixed line saying she is an AI. After that she talks like Mummy: short, warm and a little suspicious of your excuses." },
      { t: "list", items: ["It is for adults, 18 and over.", `Calls work in ${liveLanguages}.`, "It runs in your browser. There is nothing to install, but you can add it to your Home Screen."] },
    ],
  },
  {
    id: "try-demo",
    group: "Start here",
    title: "Try the demo call",
    summary: "A real one-minute call on the home page, no sign-in.",
    blocks: [
      { t: "steps", items: ["Open the home page. A phone is ringing.", "Pick हिन्दी or English on the phone.", "Tap Accept and allow the microphone.", "Talk. Try an excuse like “Haan haan, kha liya”."] },
      { t: "p", text: `The demo uses a stock AI voice and lasts ${limits.call.demoMaxSeconds} seconds. Each internet connection gets ${limits.perIp.demoCallsPerDay} demo calls a day.` },
      { t: "link", label: "Go to the demo", href: "/" },
    ],
  },
  {
    id: "setup",
    group: "Start here",
    title: "Set up in five minutes",
    summary: "Sign in, turn on calls, pick times, send Mummy her link.",
    blocks: [
      { t: "steps", items: [
        "Sign in with Google and tell us what Mummy calls you.",
        "On Home, under Set up Mummy's calls, tap Turn on calls and allow notifications. We ring you once so you know what it looks like.",
        "Tap Use meal times (or Meals, water and sleep). Those calls switch on every day at the usual times.",
        "Tap Send her the link, then Open WhatsApp. Mummy does her part on her own phone.",
        "Tap Call me now and take your first call.",
      ] },
      { t: "tip", text: "The list ticks itself every few seconds. You never have to tick anything off. When Mummy finishes on her phone, your Home updates on its own." },
      { t: "link", label: "Open the app", href: "/app" },
    ],
  },
  {
    id: "how-calls-ring",
    group: "Calls",
    title: "How a call reaches you",
    summary: "A notification that says “Mummy (AI) is calling”.",
    blocks: [
      { t: "p", text: "A website can't ring like a normal phone call. At each reminder you get a notification that says “Mummy (AI) is calling”, with Answer and Later. If the app is open, it rings full screen." },
      { t: "p", text: `Later rings again after ${laterMinutes} minutes. A call that nobody answers is marked Missed.` },
      { t: "table", rows: [["Android", "Works in Chrome. Allow notifications when asked."], ["iPhone", "Add the site to your Home Screen first (Share, then Add to Home Screen), open it from there, then turn on calls."], ["Computer", "Works in Chrome, Edge and Firefox while the browser is running."]] },
    ],
  },
  {
    id: "reminders",
    group: "Calls",
    title: "Reminders and quiet hours",
    summary: "Pick a set in one tap, or set each time yourself.",
    blocks: [
      { t: "p", text: "On the Reminders page, tap a set to switch it on for every day:" },
      { t: "table", rows: (Object.keys(reminderDefaults) as (keyof typeof reminderDefaults)[]).map((k) => [reminderDefaults[k].label, reminderDefaults[k].time]) },
      { t: "p", text: "Change any time or day below the sets. For medicine you can add its name. Mummy only reminds you; she never gives medical advice." },
      { t: "p", text: "Quiet hours (11 pm to 7 am to start with) mean no calls at all in that window. You can change them on the same page." },
    ],
  },
  {
    id: "during-a-call",
    group: "Calls",
    title: "During a call",
    summary: "Talk normally. Interrupt her if you like.",
    blocks: [
      { t: "list", items: [
        "Just talk. She waits about half a second after you stop, then answers.",
        "You can talk over her. She stops and listens.",
        "Captions show what both of you said.",
        "Mute stops her hearing you. Tap again to unmute.",
        "Photo opens your camera so you can show her your plate.",
        `Calls end by themselves after ${callMinutes} minutes, with a goodbye.`,
      ] },
      { t: "tip", text: "If the line drops, the app reconnects once by itself within 10 minutes and she carries on where she stopped." },
    ],
  },
  {
    id: "rate-calls",
    group: "Calls",
    title: "Did that sound like Mummy?",
    summary: "One tap after a call makes the next one sound more like her.",
    blocks: [
      { t: "p", text: "After a call, tap Yes, just like her or Not quite. If not quite, tap what was off: too fast, too slow, too harsh, too soft, not her words, or more of her words. The next calls change a little each time, within safe limits." },
    ],
  },
  {
    id: "voice-notes",
    group: "Calls",
    title: "Missed calls become voice notes",
    summary: "Miss her call and she leaves a short note.",
    blocks: [
      { t: "p", text: "A few minutes after a call you didn't pick up, you get a notification: Mummy left you a voice note. It's written in her style and spoken in her voice when you open it, and it isn't stored. Tap Call her back to talk." },
    ],
  },
  {
    id: "bahana-meter",
    group: "Calls",
    title: "The Bahana Meter",
    summary: "A steel thali that scores your excuses.",
    blocks: [
      { t: "p", text: "Each answer gets a score from Sarvam's Prism model. “Dal chawal at 2, promise” scores low. “Haan haan, kha liya” scores high." },
      { t: "p", text: "When the score is high, Mummy asks for a photo of your plate. The photo is checked once and never stored." },
      { t: "tip", text: "It's for fun. It is not a lie detector." },
    ],
  },
  {
    id: "dodge-rule",
    group: "Calls",
    title: "The dodge rule",
    summary: `${limits.dodges.perDayBeforeAlert} dodges in a day, and the real Mummy gets one line.`,
    blocks: [
      { t: "p", text: `If you dodge ${limits.dodges.perDayBeforeAlert} times in one day, the real Mummy gets one short notification: “Chintu dodged three times today. Call him?” She never sees what you said.` },
      { t: "list", items: ["Dodges are counted by the app's code, never by the AI.", "It only works if both of you agreed: you in Settings, she on her page.", "You get a one-tap button to call her."] },
    ],
  },
  {
    id: "sunday-note",
    group: "Calls",
    title: "The Sunday note",
    summary: "A short weekly update for Mummy that you approve.",
    blocks: [
      { t: "p", text: "On Home, tap Write this week's note. It is made from your call results only (how many meals, your streak), never from your words. Edit it, then send it on WhatsApp or to her phone." },
    ],
  },
  {
    id: "mummy-link",
    group: "For Mummy",
    title: "Her private link",
    summary: "She needs no account and no app.",
    blocks: [
      { t: "steps", items: [
        "She opens the link from WhatsApp on her phone.",
        "She reads one line out loud that says she allows it, with a fresh code on the screen. A recording from before can't pass.",
        `She talks for ${limits.voiceSample.minSeconds} to ${limits.voiceSample.maxSeconds} seconds. That becomes her voice.`,
        "She hears a preview and says if it sounds like her.",
        "She talks about you for up to two minutes: nicknames, habits, how she scolds. She checks the notes before they're used.",
      ] },
      { t: "p", text: `The link works for ${limits.setupLink.ttlHours} hours. After setup it becomes her own page.` },
    ],
  },
  {
    id: "her-controls",
    group: "For Mummy",
    title: "Pause or delete her voice",
    summary: "Her page, her choice, any time.",
    blocks: [
      { t: "list", items: ["Hear: play her saved voice.", "Pause: calls use the stock AI voice until she resumes.", "Delete forever: her voice is deleted from Sarvam. We check that it's gone."] },
      { t: "p", text: "If she can't or won't record, choose Use the stock AI voice. Everything else works the same." },
    ],
  },
  {
    id: "moods",
    group: "For Mummy",
    title: "Her moods: calm, scolding, happy",
    summary: "Three short clips, so an angry line really sounds angry.",
    blocks: [
      { t: "p", text: "After her voice is saved, Mummy can record three short clips, 5 to 15 seconds each: one calm, one scolding, one happy. On calls, every reply has a mood, and the voice switches to her clip for that mood." },
      { t: "list", items: ["She can listen to each mood, record it again, or remove it from her page.", "Deleting her voice deletes the mood clips too.", "Without mood clips, the voice still changes its speed with the mood."] },
      { t: "p", text: "For the best voice, she talks naturally for half a minute to a minute when setting up. We pick the cleanest 14 seconds." },
    ],
  },
  {
    id: "new-lines",
    group: "For Mummy",
    title: "New lines, any time",
    summary: "Festival wishes, new scoldings: she just says them.",
    blocks: [
      { t: "steps", items: ["She opens her page and taps Record under Add new lines.", "She says a few lines exactly as she'd say them to you.", "She picks the ones to keep. Her exact words are used on calls, never changed."] },
      { t: "p", text: "Her home dialect is kept too: if she speaks Hindi with a Bhojpuri, Marwari or Haryanvi flavour, calls keep her words." },
    ],
  },
  {
    id: "her-week",
    group: "For Mummy",
    title: "Her view of your week",
    summary: "Only if you turn it on.",
    blocks: [
      { t: "p", text: "In Settings, turn on Let Mummy see my week. Her page then shows calls answered, meals eaten, glasses of water and dodges for the last 7 days. Never what you said." },
    ],
  },
  {
    id: "never-says",
    group: "Safety and privacy",
    title: "What she will never say",
    summary: "Hard limits, checked in code before anything is spoken.",
    blocks: [
      { t: "list", items: ["Never asks for money, OTPs, passwords or bank details.", "Never talks about your weight, body or calories.", "Never gives medical advice or changes a dose. Reminders like “don't skip your medicine” are fine."] },
      { t: "p", text: "Every sentence is checked by code before it's spoken. If one breaks a rule, she says a safe line instead." },
    ],
  },
  {
    id: "gentle-mode",
    group: "Safety and privacy",
    title: "Gentle mode and getting help",
    summary: "When you're not okay, the jokes stop.",
    blocks: [
      { t: "p", text: "If you sound unwell, say you're skipping food on purpose, or mention hurting yourself, the meter, jokes and dodge count switch off. She becomes gentle and the screen shows free support." },
      { t: "table", rows: [[teleManas.name, `${teleManas.shortNumber} or ${teleManas.tollFree}, free, any time`]] },
      { t: "link", label: `Call ${teleManas.shortNumber}`, href: teleManas.telLinks[0] },
    ],
  },
  {
    id: "privacy",
    group: "Safety and privacy",
    title: "What we keep, and for how long",
    summary: "No call audio, no photos. The rest is sealed.",
    blocks: [
      { t: "table", rows: [
        ["Call audio", "Never stored"],
        ["Plate photos", "Checked once, never stored"],
        ["Transcripts", `Sealed with AES-256, deleted after ${limits.retention.transcriptDays} days`],
        ["Mummy's voice clip and notes", "Sealed with AES-256, deleted when she or you delete"],
        ["Phone numbers", "Sealed with AES-256"],
      ] },
      { t: "p", text: "Settings has Export my data (a JSON file) and Delete my account, which removes everything, including Mummy's voice at Sarvam." },
    ],
  },
  {
    id: "troubleshooting",
    group: "Help",
    title: "Something isn't working",
    summary: "The usual fixes, in order.",
    blocks: [
      { t: "table", rows: [
        ["My phone didn't ring", "On Reminders, check “1 device will ring”. Tap Send me a test call. On Android, check that Chrome notifications are allowed and battery saver isn't blocking them."],
        ["She can't hear me", "Allow the microphone for this site (the lock icon next to the address). Check Mute is off."],
        ["I can't hear her", "Turn up the media volume, not the ringer. Turn off silent mode."],
        ["She cuts herself off", "On speakerphone her own voice can sound like you talking. Use earphones or hold the phone to your ear."],
        ["Demo says try tomorrow", `Each connection gets ${limits.perIp.demoCallsPerDay} demo calls a day. Sign in for your own calls.`],
        ["Call me now says limit reached", `The free plan is ${freeTrialDays} days with ${freeEntitlements.callsPerDay} call a day. After that, calls need Plus. See Plans and payment.`],
        ["It says this device already had its free days", "Each person gets the free days once. A second account on the same phone or computer goes straight to Plus."],
        ["Mummy's link expired", "On Home or the Mummy page, make a fresh link. Her voice and notes stay if she already recorded."],
      ] },
    ],
  },
  {
    id: "plans",
    group: "Help",
    title: "Plans and payment",
    summary: "Free to start. Plus for more calls.",
    blocks: [
      {
        t: "table",
        rows: [
          ["Free", `${freeTrialDays} days from sign-up: ${freeEntitlements.callsPerDay} call a day, up to ${freeEntitlements.maxCallSeconds / 60} minutes, at your ${freeEntitlements.remindersOn} reminder time. Once per person: a second account on the same device gets no free days.`],
          ["Plus in India", `${priceFor("in", "month").label} a month or ${priceFor("in", "year").label} a year. ${plusEntitlements("in").callsPerDay} calls a day, ${plusEntitlements("in").maxCallSeconds / 60} minutes each, all six reminders, the Sunday note, at least ${guaranteedMinutes(plusEntitlements("in").spendCapInr)} minutes a month (usually about ${typicalMinutes(plusEntitlements("in").spendCapInr)})`],
          ["Plus elsewhere", `${priceFor("intl", "month").label} a month or ${priceFor("intl", "year").label} a year. Same features, at least ${guaranteedMinutes(plusEntitlements("intl").spendCapInr)} minutes a month (usually about ${typicalMinutes(plusEntitlements("intl").spendCapInr)})`],
        ],
      },
      { t: "p", text: "Prices include taxes. Payment is by Dodo Payments, with UPI and cards in India. Talk time resets on the 1st of each month, India time." },
      { t: "steps", items: ["Open Plan in the app.", "Pick India or Other countries, and monthly or yearly.", "Tap Get Plus and pay on the secure checkout page.", "You come back to the app and Plus turns on within a few seconds."] },
      { t: "p", text: "To cancel, open Plan and tap Manage or cancel. You keep Plus until the end of the period you paid for." },
      { t: "link", label: "Open Plan", href: "/app/plan" },
    ],
  },
  {
    id: "limits",
    group: "Help",
    title: "Limits",
    summary: "Small limits keep it free and fast.",
    blocks: [
      { t: "table", rows: [
        ["Length of a call", `${callMinutes} minutes`],
        ["Demo call", `${limits.call.demoMaxSeconds} seconds, ${limits.perIp.demoCallsPerDay} a day per connection`],
        ["Your calls (free)", `${freeEntitlements.callsPerDay} a day, up to ${freeEntitlements.maxCallSeconds / 60} minutes each`],
        ["Your calls (Plus)", `${plusEntitlements("in").callsPerDay} a day, up to ${plusEntitlements("in").maxCallSeconds / 60} minutes each`],
        ["Languages", liveLanguages],
        ["Mummy's link", `${limits.setupLink.ttlHours} hours`],
      ] },
    ],
  },
];

/** Plain text of a section, for search. */
export function sectionText(s: DocSection): string {
  const parts = [s.title, s.summary, s.group];
  for (const b of s.blocks) {
    if (b.t === "p" || b.t === "tip") parts.push(b.text);
    else if (b.t === "steps" || b.t === "list") parts.push(...b.items);
    else if (b.t === "table") for (const [a, c] of b.rows) parts.push(a, c);
    else parts.push(b.label);
  }
  return parts.join(" ").toLowerCase();
}
