# Pilot Kit — first real shop

Goal: one local shop / restaurant / pharmacy runs real deliveries for
1–2 weeks, free. We learn what breaks in the real world before building
Feature 7 (chat) or Feature 9 (API/webhook).

Live app: https://delivery-tracking-mvp.vercel.app
(Always use this short address — links shared from it open for everyone.)

## The offer to the shop (say this)

> "Your customers can track your delivery rider live on a map, like
> Zomato/Swiggy — but no app to install, just a WhatsApp link. You create
> a delivery in 30 seconds, send two links on WhatsApp, and both you and
> the customer watch the rider live. Delivery completes with a 4-digit
> code from the customer, so you have proof. It's free during the pilot;
> later it will be a small per-delivery charge. I just need your honest
> feedback for 1–2 weeks."

## Shop setup (5 minutes, do it with them)

1. Open the app → Register with shop name + mobile + password.
   (Tell them: note the password down — there is no "forgot password"
   yet; we reset it manually if needed.)
2. Create a test delivery to themselves. Send both WhatsApp links.
3. Customer link: share location, note the 4-digit code.
4. Rider link: Start delivery, walk outside, watch the pin move on the
   customer link, then complete with the code.
5. Dashboard: show History with proof time + location.

## Every real delivery (shop's routine)

1. **Create delivery** — customer name + mobile, rider name + mobile,
   pickup/drop notes.
2. Tap **WhatsApp** on the customer link → send. Same for the rider link.
3. Customer shares location from their link (one tap).
4. Rider taps **Start delivery** before leaving, keeps the page open.
5. At the door: customer tells the 4-digit code, rider enters it →
   Delivered, proof saved.

## Rider rules (tell every rider)

- Keep the rider page open and screen on while riding. Locking the
  screen or switching apps pauses live location (customer sees
  "Location paused").
- Use the Google Maps directions button for navigation, then come back
  to the rider page.
- Never complete without the customer's code. 5 wrong attempts locks it.

## Known limitations (be honest)

- ETA has no live traffic — rush hour can make it optimistic.
- Rider GPS pauses if the screen locks / app switches (browser limit).
- No in-app chat yet (Feature 7) — customer/rider still call if needed.
- No password reset yet — we reset manually.
- Free-tier backend can pause after ~1 week of no use; daily pilot use
  keeps it awake.

## What we track during the pilot

- Deliveries created / completed / cancelled per day
- Customers who shared location vs refused
- Rider GPS pauses (screen lock?) and battery complaints
- ETA accuracy complaints
- Every "I wish it could…" — that decides Feature 7 vs other work
- Would the shop pay per delivery? At what price? (ask at the end)

## Feedback questions (end of week 1)

1. What was the hardest part for you / rider / customer?
2. Did customers actually open the link and share location?
3. Did live tracking reduce "where is my order?" calls?
4. What one thing should we add next?
5. If this cost ₹X per delivery, would you continue?

## Success = pilot worked if

- Shop completes real deliveries without our help by day 3
- Customers share location most of the time
- Shop says they'd pay something per delivery to keep it
