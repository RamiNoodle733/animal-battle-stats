# Weekly place email
The switch in `data/sunday-mail.json` starts off. Keep it off for the first deployment.
With the switch off the signed POST returns the eligible count and sends nothing.
Preview with POST `/api/sunday-mail?test=1` on the origin and header `x-abs-mail` from `edge/mail.mjs` sign(secret, 'test=1').
The timer and server share ABS_EDGE_SECRET. Check the existing email webhook, sender and unsubscribe signing configuration.
To enable, set `on` to true and redeploy the site and server. Set it back to false and redeploy to pause.
Only verified opt-ins with a counted round qualify. The first week ends January 4, 2027 at 08:00 UTC.
The timer calls every half hour from 15:00 to 19:00 UTC on Monday, up to 40 attempts each.
At most 90 attempts in 24 hours. Retries run every half hour from 15:05 to 19:35 UTC the next day as capacity returns.
Each account and week is claimed before sending. Only recorded failures retry once. Claims expire after 60 days.
