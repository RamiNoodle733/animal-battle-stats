# Sunday place email
The switch in `data/sunday-mail.json` starts off. Keep it off for the first deployment.
With the switch off the signed POST returns the eligible count and sends nothing.
Preview with POST `/api/sunday-mail?test=1` on the origin and header `x-abs-mail` from `edge/mail.mjs` sign(secret, 'test=1').
The timer and server share ABS_EDGE_SECRET. Check the existing email webhook, sender and unsubscribe signing configuration.
To enable, set `on` to true and redeploy the site and server. Set it back to false and redeploy to pause.
Only verified opt-ins with a counted round qualify. The first week ends January 3, 2027 at 6 PM Central.
The timer calls every half hour from 00:20 to 04:20 UTC Monday and again at 14:00 UTC, up to 40 attempts each.
At most 90 attempts in 24 hours. Monday evening Central retries overflow as capacity returns, never after Monday.
Each account and week is claimed before sending. Only recorded failures retry once. Claims expire after 60 days.
