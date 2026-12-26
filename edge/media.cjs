'use strict';

// Files a browser asks for in pieces (HTTP Range requests): video and sound.
//
// Cloudflare's static files ignore Range and always send the whole file
// (cloudflare/workers-sdk issue 8967, closed as "not planned"; the same in
// `wrangler dev`). An iPhone plays a video only from a host that answers Range
// with 206. So these files are not uploaded to Cloudflare
// (scripts/edge/prepare-assets.js) and the Worker sends their visitors to the
// picture host (ABS_MEDIA_ORIGIN), which does answer Range, as the standalone
// host has done for every picture.

const STREAMED = /\.(mp4|m4v|mov|webm|mp3|m4a|ogg|wav)$/i;

// That host is filled by hand, not by a release. Short films and sounds that a page fetches whole and plays from memory (astro/src/scripts/
// loops.js and sfx.js) need no pieces, so these folders stay on Cloudflare with everything else.
const WHOLE = /^\/images\/(?:lion|roblox-games)\//;

// The picture host is a copy of /images only.
const MEDIA_ROOT = '/images/';

function isStreamed(pathname) {
    return STREAMED.test(pathname) && !WHOLE.test(pathname);
}

function onMediaHost(pathname) {
    return pathname.startsWith(MEDIA_ROOT) && isStreamed(pathname);
}

module.exports = { STREAMED, WHOLE, MEDIA_ROOT, isStreamed, onMediaHost };
