# Roadmap: features people would use every day and pay for

The core insight: **the person who pays is often not the person who gets called.** Mothers and fathers pay for peace of mind; students pay for convenience and fun. Every idea below is built on what already works (voice cloning, live calls, the Bahana Meter, reminders) and keeps the same rules: consent first, no body or weight talk, no medical advice.

A call costs us about ₹2–3 (Sarvam STT, voice and LLM), so a plan with about 2 calls a day costs about ₹150 a month to run. Prices below leave room for that.

## Build first

| # | Feature | Why people pay | Effort |
|---|---|---|---|
| 1 | **Real phone calls** to the user's number (Exotel or Plivo in India), with the browser call as fallback | The biggest weakness today is "a website can't ring". A real ring is the product. Costs per minute, so it's naturally a paid feature | Medium: telephony audio bridge to our existing call loop |
| 2 | **Mummy's page becomes her dashboard**: weekly summary, streak, "send a voice note for tomorrow's call" | Parents become the payers. She sees "ate 18 of 21 meals this week" without reading transcripts | Small: data already exists (call results, Sunday note) |
| 3 | **Parents pay** ("Gift Khaana Khaya to your child") with UPI via Razorpay | Indian parents already pay for hostel, tiffin and phone plans; ₹99 a month is small next to that | Small to medium |
| 4 | **Care for parents** (the reverse): your voice calls your parents about BP medicine, walks and water | Elder care is a much bigger market than hostel students, and willingness to pay is higher. Same tech, new prompt and reminders | Medium: new persona, medicine schedule, missed-dose alert to the child |

## Next

| # | Feature | Why it matters |
|---|---|---|
| 5 | **WhatsApp fallback**: a missed call becomes a WhatsApp voice note in her voice | Reaches people who ignore notifications. Uses the WhatsApp Business API |
| 6 | **Siblings and family group**: one Mummy, several children, a friendly weekly leaderboard | Every family that joins brings 2–3 users. Natural sharing |
| 7 | **Occasion calls**: birthday, exam day, results day, Diwali, in Mummy's voice | One-time purchases (₹29–49) that work as gifts |
| 8 | **More voices**: Papa, Dadi, Nani, a partner (each with their own spoken consent) | Paid per extra voice. Same consent flow |
| 9 | **Medicine strip check**: photo of the strip, `gemma4` confirms the right tablet was taken | Caregivers pay for adherence. Reminders only, never advice |
| 10 | **"Ghar ka khana" button**: after a dodge, one tap to order a home-style meal nearby | Affiliate revenue, and solves the actual problem (no food in the hostel) |
| 11 | **Wind-down call at night**: she negotiates "5 more minutes" and then insists on sleep | Daily habit, strong retention |
| 12 | **Hostel and exam mode**: study-break, water and meal reminders on the exam timetable | Seasonal spikes in signups |

## Plans

| Plan | Price | What's in it |
|---|---|---|
| Free | ₹0 | Stock AI voice, 2 calls a day, browser calls |
| **Mummy Plus** | ₹99 a month | Her real voice, unlimited reminders, 5 calls a day, Sunday note, WhatsApp fallback |
| **Family** | ₹249 a month | Up to 3 children, 2 voices, 60 minutes of real phone calls, Mummy's dashboard |
| **Care** (for parents) | ₹399 a month | Real phone calls to parents, medicine schedule, missed-dose alerts to the child |

Students on the free plan are the growth engine; parents on Family and Care are the revenue.

## What to measure

- Answer rate per call, and the share answered within a minute
- Honest "eaten" streaks per week
- Parent dashboard visits per week (the payer's engagement)
- Free to paid conversion, and who paid (child or parent)
