# Testing on production, step by step

Site: https://khaana-khaya.vercel.app

You need two phones: **yours** (Android with Chrome is best) and **Mummy's** (any phone with WhatsApp and Chrome or Safari). Each step says what should happen. If something doesn't, note the step number and the time, and open `/app/admin` (step 11) to see the error.

> The first request after a new deploy can take 30–60 seconds while the server starts. Later ones are fast.

## 1. The demo call (no login)
1. On your phone, open the site in a **private/incognito** tab.
2. Tap **Answer** on the ringing phone and allow the microphone.
3. ✅ She says the fixed line ("मैं AI मम्मी हूँ…"), then asks if you ate. Captions show both sides.
4. Say an obvious excuse: "haan haan, kha liya". ✅ The thali needle swings towards Bahana, and she asks for a photo.
5. Tap **Send Mummy a photo of your plate**, point the camera at any food, and tap **Send photo**. ✅ She reacts to what's on the plate.
6. Tap **Hang up**. ✅ You see "You hung up".
7. Try the **Bahana Meter** section below: type an excuse. ✅ You get a % score and a status.

*Limit: 2 demo calls per internet connection per day. After that the phone says so. Switch between Wi-Fi and mobile data to get a new connection.*

## 2. Sign in
1. Tap **Set up Mummy** or go to `/app`, then **Continue with Google**.
2. ✅ Google's account picker opens, then you come back to the app.
3. Enter what Mummy calls you, choose **son / daughter / neutral**, tick **I am 18 or older**, and tap **Continue**. ✅ Home opens.

## 3. Send Mummy her link
1. Home → **Set up Mummy**.
2. Pick her language, add **Mummy's phone** and **your phone**, and tick the dodge rule if you want it.
3. Tap **Make her private link** → **Send on WhatsApp** to your mother.
4. ✅ Chips show "Waiting for Mummy".

## 4. Mummy's setup (on her phone)
1. She opens the WhatsApp link and chooses **हिन्दी** or **English**. She can tap **सुनें / Listen** on any step to hear the instructions.
2. **Start** → she writes her name → **Start** again. ✅ A sentence with a **2-digit code** appears.
3. She taps **Recording शुरू करें**, reads the sentence **with the code**, and taps **रोकें**. ✅ "धन्यवाद, आपकी अनुमति मिल गई".
4. She talks naturally for about 10 seconds, then stops. ✅ "आपकी AI आवाज़ बन रही है…" then **अपनी AI आवाज़ सुनिए** with a **सुनें** button that plays her AI voice.
5. **हाँ, यह मेरी जैसी है** → she talks about you for up to 2 minutes (nickname, foods, habits, times) → stop. ✅ The notes appear for her to check and fix → **हाँ, सही है**.
6. The dodge question: **हाँ, बताइए** → she allows notifications. ✅ The "हो गया!" page shows Hear / Pause / Delete.
7. On your phone, refresh **Mummy's setup**. ✅ Chips: "Her voice", "Consent recorded", "Notes confirmed", "Dodge alerts on".

*If she can't record: on your phone, tap **Use the stock AI voice**. Everything else works the same.*

## 5. Turn on calls on your phone
1. **Reminders** → **Turn on calls on this device** → allow notifications. ✅ "1 device will ring".
2. **Send me a test call**. ✅ Within a few seconds a notification says **Mummy (AI) is calling**, with Answer and Later.
3. Tap it. ✅ The call screen rings. Tap **Answer**. ✅ She speaks at once, **in her voice**.

*iPhone: Safari → Share → **Add to Home Screen**, then open the app from the Home Screen and do step 5 there.*

## 6. A scheduled call on a locked phone
1. **Reminders** → switch **Lunch** on, set the time **3–4 minutes from now**, tick today, and tap **Save**. ✅ "Lunch: next call …".
2. Lock the phone and wait. ✅ The notification arrives **within about a minute** of the time.
3. Answer from the lock screen. ✅ She asks specifically about lunch.
4. Next time, tap **Later** instead. ✅ It rings again about 10 minutes later.
5. Set **Quiet hours** to include the current time and try to save a reminder inside them. ✅ It's refused with a clear message.

## 7. A real 2-minute call over 4G
1. Turn **Wi-Fi off**, then Home → **Call me now** → **Answer**.
2. Talk for about 2 minutes:
   - Interrupt her mid-sentence. ✅ She stops.
   - Give vague answers. ✅ She follows up.
   - Send a plate photo.
3. Hang up, then open **Calls**. ✅ The call shows "replies in x s". **The goal is under 1.5 s.**

## 8. Three dodges
1. Make 3 short calls today (Call me now), and in each give an obvious excuse without sending a food photo.
2. ✅ After the third, Home shows **3 dodges today. The real Mummy has been told.** and a **Call Mummy now** button.
3. ✅ Mummy's phone gets one notification: "… ने आज तीन बार टाला। एक call कर लीजिए?" She never sees a transcript.

*This works only if both of you agreed in steps 3 and 4.6.*

## 9. Gentle mode
On a call, say something like "I feel really sick today" or "मुझे तेज़ बुखार है". ✅ The meter and jokes stop, she's gentle, and Tele-MANAS **14416** appears with call buttons.

## 10. History, Sunday note, export, deletion
1. **Calls** → **Show transcript** → **Delete**. ✅ The call disappears.
2. Home → **Write this week's note** (needs some answered calls). ✅ A short note → **Send on WhatsApp** or **Send to her phone**.
3. **Settings** → **Export my data**. ✅ A JSON file downloads.
4. On Mummy's phone: **मेरी आवाज़ हमेशा के लिए मिटाएँ** → **हाँ, मिटा दें**. ✅ "आपकी आवाज़ मिटा दी गई।" Calls then use the stock voice.
5. Last: **Settings** → type `DELETE` → **Delete everything**. ✅ You're signed out and all your data is gone.

## 11. Check the numbers
Open `/app/admin` while signed in with the email in `ADMIN_EMAILS` (set to rajayadavikrahi@gmail.com). ✅ You see today's credits by kind, reply times (median and p90), voice failures and recent errors.

## If something goes wrong
| You see | Do this |
|---|---|
| "Mummy can't hear you" | Allow the microphone: tap the lock icon in the address bar → Permissions. |
| No notification | Check that notifications are allowed for the site, and turn off battery saver for Chrome. |
| "You've had your 2 free demo calls today" | Use a signed-in call, or switch between Wi-Fi and mobile data. |
| "That's 5 calls today" | The per-user daily limit. Try again tomorrow. |
| A recording plays instead of a call | Today's credit cap (₹150) was reached. Raise `DAILY_CREDIT_CAP` in Vercel if you need to. |
