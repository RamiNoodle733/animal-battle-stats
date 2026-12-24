// Is this page open inside another app (TikTok, Instagram, YouTube and the like) and not in a browser of its own?
// Google refuses its sign-in there ("disallowed_useragent"):
// https://developers.google.com/identity/protocols/oauth2/policies#browsers
const APPS = /musical_ly|BytedanceWebview|\btrill|Instagram|Barcelona|FBAN|FBAV|FB_IAB|Snapchat|\[Pinterest\/|LinkedInApp|\bLine\/|MicroMessenger|Twitter for i|TwitterAndroid|Telegram-/;

// `installed`: the site on an iPhone's home screen (navigator.standalone), which doesn't call itself Safari either.
export const insideApp = (agent, installed = false) => !installed
    && (APPS.test(agent) || /; wv\)/.test(agent) || (/AppleWebKit\//.test(agent) && !/Safari\//.test(agent)));
