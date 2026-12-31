// The share sheet. An animal shares as its card (the front, or front and back
// together) or as a short video of the card (with sound effects, no music) or a GIF of
// it. A matchup opens on the playable link, with the same image as the
// crawler. Its separate media tabs still offer the face-off, result, video
// or GIF. Media is drawn and recorded in the browser (card-scenes.js,
// card-reel.js). Phones get the share sheet with
// the file attached; iPhones and iPads get Save to Photos (the share sheet with
// only the file, which offers Save Image / Save Video); everyone else can save
// the file, and everyone can copy the link.
import './card-styles.js';
import { measure } from './analytics.js';
import { cardPicture, bothPicture, faceoffPicture } from './card-scenes.js';
import { cardReel, faceoffReel, record, videoType, CARD_REEL, FACEOFF_REEL } from './card-reel.js';
import { primeAudio, liveAudio } from './reel-audio.js';
import { encodeGif } from './card-gif.js';

const ICONS = {
    link: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7 0l4-4a5 5 0 0 0-7-7l-2 2M14 11a5 5 0 0 0-7 0l-4 4a5 5 0 0 0 7 7l2-2"/></svg>',
    card: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 15h8"/></svg>',
    both: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="5" width="9" height="14" rx="1.5"/><rect x="12.5" y="5" width="9" height="14" rx="1.5"/></svg>',
    video: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4.5v15l12.5-7.5z"/></svg>',
    versus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 4l9.5 9.5M20 4l-9.5 9.5M6.5 16.5L4 19M17.5 16.5L20 19"/></svg>',
    gif: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="5" width="19" height="14" rx="3"/><path d="M9.5 10H7.8a1.3 1.3 0 0 0-1.3 1.3v1.4A1.3 1.3 0 0 0 7.8 14h1.7v-2M12.5 10v4M15.5 14v-4h2.5M15.5 12h2"/></svg>'
};

let sheet = null;

function build() {
    const dialog = document.createElement('dialog');
    dialog.className = 'share-sheet';
    dialog.innerHTML = `
        <div class="ss-head"><b class="ss-title" data-ss-title>Share</b><button type="button" class="hud-btn" data-ss-close aria-label="Close"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>
        <div class="ss-tabs" role="group" aria-label="Format" data-ss-tabs></div>
        <div class="ss-preview" data-ss-preview aria-live="polite">
            <img alt="" data-ss-img />
            <video muted loop playsinline autoplay data-ss-video></video>
            <button type="button" class="ss-sound" data-ss-sound aria-pressed="false" hidden><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path class="on" d="M15.5 9a4.5 4.5 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11"/><path class="off" d="M16 9.5l5 5M21 9.5l-5 5"/></svg><span>Sound</span></button>
            <span class="ss-wait" data-ss-wait>Drawing the card…</span>
            <span class="ss-rec" data-ss-rec hidden>Recording</span>
            <span class="ss-progress" data-ss-progress hidden><i></i></span>
        </div>
        <div class="ss-actions">
            <button type="button" class="btn btn-gold" data-ss-share>Share</button>
            <button type="button" class="btn" data-ss-photos hidden>Save to Photos</button>
            <a class="btn" data-ss-save>Save</a>
            <button type="button" class="btn" data-ss-copy>Copy link</button>
        </div>
        <div class="ss-picks" data-ss-picks hidden>
            <strong data-ss-intro aria-live="polite">Pick your side to copy a challenge</strong>
            <div><button class="btn" type="button" data-ss-pick="a"></button><button class="btn" type="button" data-ss-pick="b"></button></div>
        </div>
        <button type="button" class="btn ss-challenge" data-ss-challenge hidden></button>
        <p class="ss-note" data-ss-note></p>`;
    document.body.appendChild(dialog);
    const $ = (selector) => dialog.querySelector(selector);
    const ui = {
        dialog,
        title: $('[data-ss-title]'),
        tabs: $('[data-ss-tabs]'),
        preview: $('[data-ss-preview]'),
        img: $('[data-ss-img]'),
        video: $('[data-ss-video]'),
        sound: $('[data-ss-sound]'),
        wait: $('[data-ss-wait]'),
        rec: $('[data-ss-rec]'),
        progress: $('[data-ss-progress]'),
        share: $('[data-ss-share]'),
        save: $('[data-ss-save]'),
        photos: $('[data-ss-photos]'),
        copy: $('[data-ss-copy]'),
        challenge: $('[data-ss-challenge]'),
        note: $('[data-ss-note]'),
        current: null
    };
    ui.video.muted = true;
    // the preview plays muted (autoplay); the button turns its sound on
    ui.sound.addEventListener('click', () => {
        ui.video.muted = !ui.video.muted;
        ui.sound.setAttribute('aria-pressed', String(!ui.video.muted));
        ui.video.play().catch(() => {});
    });
    $('[data-ss-close]').addEventListener('click', () => dialog.close());
    dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });
    dialog.addEventListener('close', () => {
        ui.current?.abort?.abort();
        ui.video.pause();
        ui.state?.results.forEach((result) => URL.revokeObjectURL(result.url));
        ui.state = null;
    });
    return ui;
}

function track(method, config, format) {
    const what = { method, content_type: config.contentType, item_id: config.name, format };
    if (method.startsWith('save')) window.gtag?.('event', 'share', what); // kept on the device, not sent
    else measure('share', what);
}

const slugify = (text) => String(text).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// config: { title, name, url, text, contentType, formats: [{ id, label, icon, note, kind, make }] }
function open(config) {
    sheet ||= build();
    const ui = sheet;
    ui.state = { config, results: new Map() };
    ui.title.textContent = config.title;
    ui.dialog.setAttribute('aria-label', config.title);
    ui.dialog.classList.toggle('pick-only', !!config.onPick);
    ui.tabs.replaceChildren(...config.formats.map((format) => {
        const tab = document.createElement('button');
        tab.type = 'button';
        tab.className = 'ss-tab';
        tab.dataset.format = format.id;
        tab.innerHTML = `${ICONS[format.icon] || ''}<span>${format.label}</span>`;
        tab.addEventListener('click', () => select(ui, format));
        return tab;
    }));
    ui.tabs.hidden = config.formats.length < 2;
    ui.challenge.hidden = !config.challengeUrl;
    const picks = ui.dialog.querySelector('[data-ss-picks]');
    picks.hidden = !config.labels || (!config.challengeUrl && !config.onPick);
    const intro = picks.querySelector('[data-ss-intro]');
    intro.textContent = config.onPick ? `Choose a team to ${navigator.share ? 'share' : 'copy'} your challenge.` : 'Pick your side to copy a challenge';
    for (const [i, button] of picks.querySelectorAll('[data-ss-pick]').entries()) {
        button.textContent = config.labels?.[i] || '';
        button.onclick = picks.hidden ? null : async () => {
            if (config.onPick) {
                const status = await config.onPick(button.dataset.ssPick);
                if (ui.state?.config !== config) return;
                if (status === 'shared') ui.dialog.close();
                if (status === 'copied') intro.textContent = `Copied your pick · ${config.labels[i]}`;
                return;
            }
            const url = new URL(config.challengeUrl);
            url.searchParams.set('pick', button.dataset.ssPick);
            const arena = { land: ' on land', water: ' in deep water' }[url.searchParams.get('arena')] || '';
            const message = `${config.name}${arena}. I'm taking ${config.labels[i]}. Who do you have? ${url}`;
            try {
                await navigator.clipboard.writeText(message);
                measure('challenge_copy', { with_pick: true });
                if (ui.state?.config === config) intro.textContent = `Copied your pick · ${config.labels[i]}`;
            } catch { window.prompt('Copy your challenge', message); }
        };
    }
    ui.challenge.textContent = 'Copy challenge without a pick';
    ui.challenge.onclick = async () => {
        try {
            await navigator.clipboard.writeText(config.challengeUrl);
            measure('challenge_copy');
            if (ui.state?.config === config) ui.challenge.textContent = 'Challenge copied ✓';
        } catch { window.prompt('Copy this challenge link', config.challengeUrl); }
    };
    if (!ui.dialog.open) ui.dialog.showModal();
    if (config.formats.length) select(ui, config.formats[0]);
}

export function pickChallengeSide(labels, onPick) {
    open({ title: 'Pick a side', labels, onPick, formats: [] });
}

function busy(ui, on) {
    for (const button of [ui.share, ui.save, ui.photos]) {
        button.classList.toggle('is-busy', on);
        button.setAttribute('aria-disabled', String(on));
    }
}

// iPhone and iPad (iPadOS reports a Mac with touch): there the only way into
// Photos is the share sheet.
export const isApplePhone = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

async function select(ui, format) {
    const { state } = ui;
    if (!state) return;
    const { config } = state;
    ui.current?.abort?.abort();
    // a video's sound needs audio started inside this tap (iPhones)
    if (format.kind === 'video') primeAudio();
    const current = { format, abort: format.kind === 'video' || format.kind === 'gif' ? new AbortController() : null };
    ui.current = current;
    const stale = () => ui.state !== state || ui.current !== current;
    const link = format.kind === 'link';
    ui.preview.classList.toggle('is-link', link);
    ui.share.textContent = link ? 'Share link' : 'Share';
    ui.copy.classList.toggle('btn-gold', link && !navigator.share);
    const copyLabel = format.copyResult ? 'Copy result' : 'Copy link';
    ui.copy.textContent = copyLabel;
    ui.copy.onclick = async () => {
        const caption = format.copyResult || config.contentType === 'animal_card';
        const value = caption ? `${config.text} ${config.url}` : format.url || config.url;
        try {
            await navigator.clipboard.writeText(value);
            track('copy_link', config, format.id);
            if (stale()) return;
            ui.copy.textContent = 'Copied';
            setTimeout(() => { if (!stale()) ui.copy.textContent = copyLabel; }, 1600);
        } catch { window.prompt(copyLabel, value); }
    };
    for (const tab of ui.tabs.children) tab.setAttribute('aria-pressed', String(tab.dataset.format === format.id));
    ui.note.textContent = format.note;
    ui.preview.querySelector('canvas')?.remove();
    ui.img.removeAttribute('src');
    ui.video.pause();
    ui.video.removeAttribute('src');
    ui.video.muted = true;
    ui.sound.hidden = true;
    ui.sound.setAttribute('aria-pressed', 'false');
    ui.rec.hidden = true;
    ui.progress.hidden = true;
    ui.share.onclick = ui.photos.onclick = ui.save.onclick = null;
    ui.save.removeAttribute('href');
    if (link) {
        // An attachment can swallow the playable URL in a phone's share
        // target. The link works even if the JPEG is slow or unavailable.
        busy(ui, false);
        ui.save.hidden = ui.photos.hidden = true;
        ui.share.hidden = !navigator.share;
        ui.share.onclick = async () => {
            try {
                await navigator.share({ title: format.teams, text: `${format.teams}. Who wins?`, url: format.url });
                track('native_link', config, format.id);
            } catch (error) {
                if (error.name !== 'AbortError' && !stale()) ui.copy.click();
            }
        };
        ui.wait.textContent = format.teams;
        ui.wait.hidden = false;
        ui.img.alt = '';
        ui.img.src = format.preview;
        try {
            await ui.img.decode();
            if (stale()) return;
            ui.img.alt = format.teams;
            ui.wait.hidden = true;
        } catch {
            if (!stale()) ui.img.removeAttribute('src');
        }
        return;
    }
    ui.wait.hidden = false;
    ui.wait.textContent = format.kind === 'video' ? 'Setting up the video…' : format.kind === 'gif' ? 'Making the GIF…' : 'Drawing the card…';
    ui.save.textContent = format.kind === 'video' ? 'Save video' : format.kind === 'gif' ? 'Save GIF' : 'Save image';
    busy(ui, true);

    let result = state.results.get(format.id);
    if (!result) {
        try {
            if (format.kind === 'image' || format.kind === 'gif') {
                const gif = format.kind === 'gif';
                const bar = ui.progress.firstElementChild;
                if (gif) {
                    ui.progress.hidden = false;
                    bar.style.setProperty('--p', '0');
                }
                const making = gif
                    ? format.make({ signal: current.abort.signal, onFrame: (p) => { bar.style.setProperty('--p', p.toFixed(3)); } })
                    : format.make();
                // never stuck for good: give up after half a minute (two for a GIF)
                const blob = await Promise.race([making, new Promise((resolve) => { setTimeout(resolve, gif ? 120000 : 30000, null); })]);
                if (!blob) throw new Error('No picture');
                result = { blob, ext: gif ? 'gif' : 'jpg' };
            } else {
                const reel = await format.make();
                if (stale()) { reel.dispose(); return; }
                // the sound is ready in a moment (it is rendered, not played)
                const sounds = await Promise.race([reel.sounds?.().catch(() => null), new Promise((resolve) => { setTimeout(resolve, 5000, null); })]);
                if (stale()) { reel.dispose(); return; }
                const audio = sounds && liveAudio() ? { context: liveAudio(), buffer: sounds } : null;
                ui.wait.hidden = true;
                ui.rec.hidden = false;
                ui.progress.hidden = false;
                ui.preview.append(reel.canvas);
                const bar = ui.progress.firstElementChild;
                try {
                    result = await record(reel.canvas, reel.draw, reel.duration, {
                        signal: current.abort.signal,
                        audio,
                        onFrame: (p) => { bar.style.setProperty('--p', p.toFixed(3)); }
                    });
                } finally {
                    reel.canvas.remove();
                    reel.dispose();
                }
            }
        } catch (error) {
            if (stale() || error?.name === 'AbortError') return;
            ui.preview.querySelector('canvas')?.remove();
            ui.rec.hidden = true;
            ui.progress.hidden = true;
            ui.wait.hidden = false;
            ui.wait.textContent = format.kind === 'video' ? 'This browser could not record the video. Try the picture or the GIF instead.' : `Could not make the ${format.kind === 'gif' ? 'GIF' : 'card'}. Tap ${format.label} to try again.`;
            return;
        }
        if (ui.state !== state) return;
        result.url = URL.createObjectURL(result.blob);
        state.results.set(format.id, result);
    }
    if (stale()) return;
    ui.rec.hidden = true;
    ui.progress.hidden = true;
    ui.wait.hidden = true;
    if (format.kind === 'video') {
        ui.video.src = result.url;
        ui.video.play().catch(() => {});
        ui.sound.hidden = !result.sound;
    } else ui.img.src = result.url;
    ui.img.alt = format.kind === 'video' ? '' : `${state.config.name}: ${format.label.toLowerCase()}`;

    const fileName = `${slugify(state.config.name)}-${format.id}.${result.ext}`;
    const file = new File([result.blob], fileName, { type: result.blob.type });
    ui.save.href = result.url;
    ui.save.download = fileName;
    ui.save.onclick = () => track('save', state.config, format.id);
    const canFiles = Boolean(navigator.canShare?.({ files: [file] }));
    ui.share.hidden = !navigator.share;
    // Save to Photos: the file alone, so the sheet offers Save Image / Save Video.
    const toPhotos = canFiles && isApplePhone();
    ui.photos.hidden = !toPhotos;
    ui.save.hidden = toPhotos;
    ui.photos.onclick = async () => {
        try {
            await navigator.share({ files: [file] });
            track('save_photos', state.config, format.id);
        } catch { /* cancelled */ }
    };
    ui.share.onclick = async () => {
        try {
            if (canFiles) await navigator.share({ files: [file], title: config.name, text: `${config.text} ${config.url}` });
            else await navigator.share({ title: config.name, text: config.text, url: config.url });
            track(canFiles ? `native_${format.kind}` : 'native_link', config, format.id);
        } catch { /* cancelled */ }
    };
    busy(ui, false);
}

const canVideo = () => Boolean(videoType());

// A GIF of a reel; the reel is freed once the GIF is made.
async function gifOf(makeReel, options) {
    const reel = await makeReel();
    try {
        return new Blob([await encodeGif(reel, options)], { type: 'image/gif' });
    } finally {
        reel.dispose();
    }
}
const seconds = (n) => `${/^(8|11|18)/.test(String(n)) ? 'An' : 'A'} ${n}-second`;

// ---------------------------------------------------------------- an animal's card

// card: the card data (abs-card.js); url: the page to send people to.
export function shareAnimal(card, { url }) {
    const text = card.rank
        ? `${card.name}: #${card.rank} of ${card.total}, ${card.tierLabel} tier, power ${card.power}. See the card:`
        : `${card.name} on Animal Battle Stats. See the card:`;
    const formats = [
        { id: 'card', label: 'Card', icon: 'card', kind: 'image', note: 'The card, sized for Instagram, X and Discord. The link opens it in 3D.', make: () => cardPicture(card) },
        { id: 'front-back', label: 'Front + back', icon: 'both', kind: 'image', note: 'Both sides: the stats, abilities and signature move on the back.', make: () => bothPicture(card) }
    ];
    if (canVideo()) formats.push({ id: 'video', label: 'Video', icon: 'video', kind: 'video', note: `${seconds(Math.round(CARD_REEL))} clip with sound for Reels, TikTok, Shorts and Stories: the card turns, flips and fills its stats.`, make: () => cardReel(card) });
    formats.push({ id: 'gif', label: 'GIF', icon: 'gif', kind: 'gif', note: 'The video as a looping GIF (no sound), for chats and Discord.', make: (options) => gifOf(() => cardReel(card), options) });
    open({ title: 'Share the card', name: card.name, url, text, contentType: 'animal_card', formats });
}

// ---------------------------------------------------------------- a matchup

// data: { a, b (cards), na, nb, labels, odds (left side, 0..100, or null while hidden), result ('a'|'b'|'draw'|null), url, playUrl (the Link tab's), preview, text, name }
export function shareMatchup(data) {
    const arena = { land: ' on land', water: ' in deep water' }[new URL(data.url).searchParams.get('arena')] || '';
    const note = data.result === 'draw'
        ? 'The card shows the draw and the win chance. The link opens this fight.'
        : data.result
            ? 'The card shows who won and the win chance. The link opens this fight.'
            : 'The win chance stays hidden, so your friends have to make their call first.';
    const formats = [
        { id: 'link', label: 'Link', icon: 'link', kind: 'link', url: data.playUrl, preview: data.preview, teams: data.name + arena, note: 'The link keeps the result hidden.' },
        { id: 'face-off', label: data.result ? 'Result' : 'Card', icon: 'versus', kind: 'image', copyResult: !!data.result, note, make: () => faceoffPicture(data) }
    ];
    if (canVideo()) formats.push({ id: 'video', label: 'Video', icon: 'video', kind: 'video', note: `${seconds(FACEOFF_REEL)} clip with sound: the cards square up, the VS slams in${data.result === 'draw' ? ' and it ends dead even' : data.result ? ' and the loser gets knocked out' : ''}.`, make: () => faceoffReel(data) });
    formats.push({ id: 'gif', label: 'GIF', icon: 'gif', kind: 'gif', note: 'The face-off as a looping GIF (no sound), for chats and Discord.', make: (options) => gifOf(() => faceoffReel(data), options) });
    open({ title: 'Share this fight', name: data.name, labels: data.labels, url: data.url, text: data.text, contentType: 'matchup', challengeUrl: data.challengeUrl, formats });
}
