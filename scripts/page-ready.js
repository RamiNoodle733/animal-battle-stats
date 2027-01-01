'use strict';

// What a browser test waits for before it measures a page or looks at a picture.

// Every face the page can use has loaded. document.fonts.ready alone answers at once while nothing has asked for a font yet,
// and on a slow machine the page was then measured in the fallback font, where a line can wrap.
async function fontsReady(page) {
    await page.evaluate(() => Promise.all([...document.fonts].map(face => face.load().catch(() => {}))).then(() => {}));
    await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
}

// How wide the files of these pictures are (0 = it never came). A picture that loads late and stands out of sight never
// answers decode() in Safari, and the whole group of tests hung on that. So it's fetched right away, without scrolling.
function pictureWidths(locator) {
    return locator.evaluateAll(list => Promise.all(list.map(async img => {
        if (!img.complete) await new Promise(done => {
            img.addEventListener('load', done, { once: true });
            img.addEventListener('error', done, { once: true });
            img.loading = 'eager';
        });
        return img.naturalWidth;
    })));
}

module.exports = { fontsReady, pictureWidths };
