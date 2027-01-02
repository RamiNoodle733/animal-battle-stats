# VIP on animalbattlestats.com

## Japanese answers and checkout

`PUBLIC_ABS_VIP=on` adds the unlisted, noindex `/ja/vip` page and a button at the end of both Japanese Rare Spawn modes.
The first immediate look is free on the device. Further looks show the first row and the player's own answers on the rest.
VIP sees all available rows. Fewer than four eligible questions hides the button. The public answer book remains available,
and the free previous-day window and daily rewards are unchanged. This is a display benefit, not access control on the public data.

The button uses the fixed 30-day price from the shared sign-in choices. No sales or account lookup is needed to quote it.
The page uses the same three offers and checkout as `/vip`, initially selecting Forever. Localized text lives in `data/vip/ja.json`.
The Japanese sign-up dialog continues the chosen purchase. Before handoff the browser remembers the receipt language.
The early script on `/vip?paid=…` forwards Japanese receipts before paint. A confirmed buyer coming from answers returns to
the same seven questions and their own answers in this tab, without replaying the round. Japanese records and rankings use
the same gold name and VIP number as the shop. Hidden names never expose a number.

If Cloudflare stops passing requests, the direct server pauses both shops until midnight UTC (09:00 in Japan).
A direct checkout probes again even within a good minute. Webhooks, receipts and existing benefits keep working.
The public steps `ja_ans_seen`, `ja_ans_free`, `ja_ans_lock`, `ja_vip_tap` and `ja_vip_open` count once per device per game day.
Regular `vip_*` counts remain private. See `docs/tally.md`.

## What changes

With the switch off there is no membership page, sign, offer, purchase API or payment text. Guests have one extra per game day shared between Extreme Diff and One Ton. Signed-in players have unlimited rounds. Both daily games, a sent round, leagues and streamer games never spend an extra. Opening a round spends nothing. Its first answer counts, including a themed set.

With the switch on a free account has five extra rounds each game day, shared by both games on all devices. The creation day and the following two game days are unlimited. The date changes with dayNumber at midnight, your time. The first five starts are shared across both games. An ordinary extra pays 50 BP and 40 XP after at least four animals in Extreme Diff or three in One Ton. Themed starts take a slot without paying. All later rounds and all past days are practice. Completed practice runs count toward personal records only. A guest's first answer transfers to the account on sign-in, including an unfinished theme. Only daily fights count toward the weekly Extreme Diff place. Opening a calendar day reserves it for practice before any answers are shown. Calendar scores use original daily scores when available and otherwise the best practice score saved separately on the account.

When a signed-in player uses the last free round, both games offer a reminder or a link to VIP with the current Forever price. The trial message and the limit share one price request per page. If it fails the link says VIP. The clock follows the next game day, pauses out of view and turns into Play when the new day arrives. Guests get the same clock and reminder beside a free account button with their level and the three unlimited game days. The saved points, name choice, available sign-ins and login sit below. At midnight Play replaces both doors and the signup choices. With the switch off, the original inline guest form remains.

The shop starts with Forever or the plan in the link. Choosing a card changes the price on the single payment button. Only paying starts checkout and counts a plan tap. The Forever sign shows the initial number of places and the later price, and nothing about how many are taken. It disappears at the regular price. Before buying nobody sees a VIP number either: the shop answers with one only for somebody who has or had VIP. The monthly estimate rounds the dollar price to cents per day.

VIP buys unlimited Extreme Diff rounds and One Ton runs, every past day, a gold name and an account number. One payment, no renewal. Thirty days stack on the remaining time. Forever replaces running days. The friends offer gives the selected player forever and one private link for three other signed-in players. Treat that link like an invitation. The first three eligible people who take a place keep it. Check who joined on the profile. A gift or parent payment credits the selected player, who also owns any places.

The server uses the payment’s client_reference_id, or the checkout email if there is no account reference. A missing designated recipient needs review in Stripe. Never reassign that gift to the person paying. A full refund removes the payment for everyone on it, whenever it comes. We give one within 14 days on request. Stripe, which handles the buyers' questions, may give one up to 60 days after the sale. An open or lost dispute suspends it. Winning restores it unless refunded. Independent payments still apply. Account deletion closes unused places, removes the account from the ledger and ends its VIP. Numbers are never recycled.

## Dare a friend

With VIP on, a free account at the limit can share the seven fights it just played in Extreme Diff.
The link uses the ordinary score address plus a random code. The first five starts still determine rewards.
Each of two different friends can add three practice starts shared by both games on the day they finish,
using the sender’s clock. The server replays at least five answers and checks the account, browser and connection.
A friend counts once a day for the same account and once for the same round, so two friends can dare each other every day.
A link with today's own seven opens the friend's real round, or takes the one they already finished. As practice it would show
the closest answers and then offer the same seven again.
The server makes the unique index on `dareCode` (`lib/models/User.js`) by itself when it starts, like every index a model names.
The wall checks again on return and every 20 seconds in view for ten minutes. The bell keeps each award once.
Set DARE in `lib/allowance.mjs` to false to remove the offer and the action in the next build and server release.

## When free days end

The first eligible signup day is December 28, 2026 UTC. The last free day ends at local midnight. Existing trials keep at least their original UTC cutoff. The server sends the cutoff and current time during the last free date and the following two dates. Earlier accounts and VIP members get no notice.

Extreme Diff and One Ton show one line by the replay button in place of the remaining count, with any smaller count included. Tomorrow refers to the player's next local calendar day. Otherwise the line gives the local time. The forever price comes from the current shop response and is omitted if unavailable. Tapping dismisses the line across both games for this account in this browser. Without local storage dismissal lasts for this page. The limit card still explains the first 48 hours. The counters `trial_seen` (once in view per page) and `trial_tap` (forever link) carry no account details.

## Private settings

Keep settings in the deployment environment. Only PUBLIC_ABS_VIP goes to the build. The counter Worker needs the same PUBLIC_ABS_VIP switch to accept and show membership events. The backend also needs that switch set to on, ABS_VIP_WEBHOOK_SECRET, ABS_VIP_FIRST (a nonnegative whole number) and ABS_VIP_OFFERS. Missing or malformed settings disable the payment API.

ABS_VIP_OFFERS is one JSON object. Its month field is a single offer. Its forever and friends fields each contain first and later offers. Each offer has price (display text including currency), link (a Stripe Payment Link without query parameters) and id (that link’s unique identifier). Each friends offer also needs each (display text per person for four players). Never put settings in source control.

The threshold counts confirmed paid checkouts across the three offers, once per payment, including gifts. Refunds do not reopen the first tier. The page checks the tier again at the tap. Already issued Stripe links are still honored. Disable distribution of early links after the threshold. Payment Links are reusable outside the site, so review direct purchases and duplicates in Stripe.

## Sandbox first

1. Use an isolated database with transactions and a separate test deployment. Keep the public switch off. Use the standalone server or a host that supplies the untouched request bytes for signature verification.
2. In Stripe’s sandbox create five one-time Payment Links with a fixed quantity of 1 and Managed Payments on: Stripe then takes care of sales tax, complaints and refunds for 3.5% more. It has to be on when a link is made, it can't be added later. The price already holds the tax (tax_behavior inclusive), so the button's price is what people pay. Links with Managed Payments don't let us pick the payment methods: they come from the account. Klarna, Affirm, Afterpay, Zip and crypto stay off there, also on the page of Link itself, because of interest. The two first links stop by themselves after 100 payments. Disable optional items and adjustable quantities. Set success redirects on all five to the site path /vip?paid={CHECKOUT_SESSION_ID}. Set the display text to match checkout. Check the two group amounts per person.
3. Register /api/auth?action=vip for checkout.session.completed, checkout.session.async_payment_succeeded, charge.refunded, charge.dispute.created and charge.dispute.closed. Store the signing secret and sandbox settings on that backend. Set SITE_ORIGIN to the test site for anonymous paid counts. No live events should reach the test database.
4. Enable PUBLIC_ABS_VIP=on for that build and server. Build and serve the site. Check /vip and /vip/for/<username> with no search indexing. Test all offers, the change of tier, a gift, a signed-out parent, three places and a rejected fourth. Repeat a webhook and test refund and dispute outcomes. Confirm the return button starts the requested round and no extra prizes appear.
5. Check the public build with the flag absent. Verify no page, payment copy, client offers or sitemap entry. For a separately authorized release configure matching live links and webhook on the live server, then deploy the enabled build and server together. Never mix databases or webhook environments.

## Operations

The vipSales collection stores one record per payment and the places taken. vipSequence stores separate paid totals by plan, the combined sales counter and the last allocated number. User.vip is the current entitlement. Its until is empty for forever. The account retains its number separately across lapses. Check failed deliveries in Stripe and resend after correcting the cause. Anonymous website counters use only event names.

The owner can give any account VIP forever for free: Community, Events, tap the name, "More about the account", "Give VIP forever" (`POST /api/auth?action=admin` with `{ op: "vip", userId, on }`, owner only). It is a vipSales row called `gift-<account id>`, so every recount after a payment, refund or dispute honors it. It takes the next number but is no sale: the sales counter, the early places and the anonymous paid counts do not move, and nothing happens at Stripe. The same button takes a gift back (`on: false` marks the row refunded; the number stays with the account). A paid membership is never touched there.

To switch off, pause distribution of Payment Links, remove PUBLIC_ABS_VIP from the site, backend and counter Worker, rebuild and replace the static output, clear cached pages and restart the backend deployment. Keep the ledger and numbering. Reconcile or resend events received during downtime before resuming sales. Keep honoring the 14-day refund policy.
