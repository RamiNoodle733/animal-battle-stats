import map from '../../../images/road/road.json';
import { SECONDS, lineFor, KINDS as oldKinds, pointsOf, kindOf as oldKind } from '../lib/rare.mjs';
import { MILES, STEPS as KINDS, camera, destination, frame, itinerary, lands, lookout, milesOf as roadMiles, onward, roadside, stepOf as kindOf, zone } from '../lib/rare-road.mjs';
import { photo, shown, small, write } from './rare-card.js';
import { buzz, sfx } from './sfx.js';
import { say } from '../lib/tongue.mjs';
import { NAME } from '../lib/heard.mjs';

const motion = matchMedia('(prefers-reduced-motion: reduce)');
const bestKey = 'abs-road-farthest'; // deliberately outside the account's game records
const move = (x, y) => `translate3d(${x}px,${y}px,0)`;
const plus = document.documentElement.dir === 'rtl' ? '\u200e+' : '+'; // the mark keeps the sign in front of its number
const mileage = (n) => say('{n} {unit}', { n, unit: say(n === 1 ? 'mile' : 'miles') });
const ease = (part) => 1 - (1 - part) ** 2.2;
const hits = [sfx.select, sfx.countdown, sfx.hit, sfx.crit, sfx.ko];

function image(src) {
    const img = new Image();
    img.alt = '';
    img.decoding = 'async';
    img.src = src;
    return img;
}

// What stands on the stage comes first. Then fetch the next three tiles while somebody thinks, and keep them off the stage until the
// edge comes into view, and the strip for the view from high up. Tiles overlap a little, so no seam shows between them.
// here: called when everything on the stage has come.
function scenery(root, strip, here) {
    const mounted = new Map(), spare = new Map();
    let top = -1;
    const tile = (i) => image(`/images/road/${map.tiles[i][0]}`);
    const overview = new Image();
    overview.className = 'rr-overview';
    overview.alt = '';
    overview.fetchPriority = 'low';
    overview.decoding = 'async';
    overview.hidden = true;
    root.before(overview);
    const edges = root.parentNode.querySelectorAll('.rr-edge');
    let small = root.querySelector('[data-first]'); // the page's own small picture lies under the tiles until they're here
    return ({ left, bottom, scale, tiles, overview: far }) => {
        if (overview.hidden === far) overview.hidden = !far;
        if (far) overview.src ||= strip.src;
        if (far) overview.style.transform = `${move(left, bottom - map.height * scale)} scale(${scale * map.width / 192})`;
        for (const [i, img] of mounted) {
            if (tiles.includes(i)) continue;
            img.remove();
            mounted.delete(i);
        }
        for (const i of tiles) {
            if (mounted.has(i)) continue;
            const img = spare.get(i) || tile(i);
            spare.delete(i);
            const [, foot, tall] = map.tiles[i];
            img.style.bottom = `${foot}px`;
            img.style.height = `${tall + 2}px`;
            mounted.set(i, img);
            root.append(img);
        }
        if (top !== tiles.at(-1)) {
            const now = top = tiles.at(-1);
            for (const i of spare.keys()) if (i <= top || i > top + 3) spare.delete(i);
            Promise.all([...mounted.values()].map((img) => img.decode().catch(() => {}))).then(() => {
                if (small && [...mounted.values()].every((img) => img.naturalWidth)) small = small.remove();
                if (top !== now) return;
                for (let i = top + 1; i <= top + 3 && i < map.tiles.length; i++) if (!spare.has(i)) spare.set(i, tile(i));
                overview.src ||= strip.src;
                here();
            });
        }
        root.style.transform = `${move(left, bottom)} scale(${scale})`;
        // From 1% outside the road's picture to 15% inside it, on both sides.
        const wide = map.width * scale;
        edges[0].style.transform = `${move(left - wide * .01, 0)} scaleX(${wide * .0016})`;
        edges[1].style.transform = `${move(left + wide * 1.01, 0)} scaleX(${-wide * .0016})`;
    };
}

function makeSign([name, looks, id], score, grade = kindOf) {
    const points = score(looks);
    const el = document.createElement('li');
    const face = document.createElement('div');
    const label = document.createElement('b');
    const value = document.createElement('strong');
    el.className = `rs-${grade(points).id}`;
    el.hidden = true;
    write(label, name);
    value.textContent = `+${points}`;
    if (id) face.append(image(small(id)));
    face.append(label, value);
    el.append(face);
    return { el, face, points, passed: false };
}

function stopLabel(pick, grade, format) {
    const li = document.createElement('li');
    const label = document.createElement('div');
    const name = document.createElement('b');
    const value = document.createElement('strong');
    const miles = pick?.points || 0;
    li.className = `rs-${grade(miles).id}`;
    write(name, pick?.name ?? say('Nothing'));
    value.textContent = plus + format(miles);
    label.append(name, value);
    if (pick?.photo) li.append(image(small(pick.photo)));
    li.append(label);
    return li;
}

export function makeRoad(box, $, here, rules = {}) {
    const milesOf = rules.pointsOf || roadMiles;
    const preview = !box.dataset.drive;
    const foreign = Boolean(box.dataset.tongue);
    const record = foreign ? 'abs-rare-' + box.dataset.tongue + '-best' : bestKey;
    const examples = preview ? [] : JSON.parse(box.dataset.drive);
    let grade, score, format, kinds, skipped;
    const terrain = scenery($('map'), $('strip'), here);
    const jeep = $('jeep'), car = $('car'), count = $('count'), banner = $('zone');
    const number = document.createElement('span');
    count.append(number);
    const dust = $('dust');
    for (let i = 0; i < 8; i++) dust.append(document.createElement('i'));
    let size, phase, miles, lift, ahead, origin, arrival, stops;
    let launch = 0;
    let signs = [], better = [];
    let animation, pause;
    let best = 0;
    try { best = Number(localStorage.getItem(record)) || 0; } catch { /* tab only */ }
    // Whoever has finished a trip knows what counts (rare-spawn.js marks it).
    const known = () => { if (preview || foreign) return best; try { return localStorage.getItem('abs-rare-driven'); } catch { return null; } };

    function arrange() {
        const trip = $('trip');
        const stripWidth = Math.min(164, trip.clientWidth * .3);
        const layout = itinerary(stops, stripWidth, trip.clientHeight);
        Object.assign($('strip').style, { width: `${stripWidth}px`, height: `${layout.tall}px`, top: `${layout.top}px` });
        layout.stops.forEach(({ x, y }, i) => {
            const label = $('stops').children[i];
            label.style.top = `${y}px`;
            label.style.setProperty('--bend', `${x}px`);
        });
    }

    function placeSigns() {
        if (phase === 'start') {
            const c = camera(size, miles, phase);
            const top = box.querySelector('.rr-start > div');
            signs.forEach((sign, i) => {
                const y = c.y - Math.min(84, size.height * .1);
                const x = c.x + (i ? 1 : -1) * (size.signWidth * .62 + c.jeep * .9);
                sign.el.hidden = !size.split && (y - 50 < top.offsetTop + top.offsetHeight || y + 50 > top.nextElementSibling.offsetTop);
                sign.el.style.transform = move(Math.max(size.width - size.span + size.signWidth / 2, Math.min(x, size.width - size.signWidth / 2)), y) + ' translate(-50%,-50%)';
            });
            return;
        }
        const markers = better.map(({ points }) => origin + points);
        let above = lookout(size, arrival, markers);
        // In a tight bend all three signs matter more than the words above them.
        if (size.heading && above.includes(null)) {
            const bare = { ...size, heading: false }, all = lookout(bare, arrival, markers);
            if (all.filter(Boolean).length > above.filter(Boolean).length) { size = bare; above = all; }
        }
        signs.forEach((sign, i) => {
            sign.post = roadside(size, origin + sign.points, i);
            sign.above = above[better.indexOf(sign)];
            if (lift === 1) sign.el.hidden = !sign.above;
        });
    }

    // The signs alone don't say what they are: a first-time player took them for other people.
    function headline() {
        const shown = size.heading && lift ? better.filter(({ above }) => above).length : 0;
        $('better').hidden = !shown;
        $('better').textContent = say(shown === 1 ? 'A better answer' : 'Better answers');
    }

    // No layout reads on the animation path. Camera, wheels, counter and signs share the same instant.
    function paint() {
        const c = camera(size, miles, phase, lift, ahead, launch);
        terrain(c);
        jeep.style.transform = `${move(c.x, c.y)} translate(-50%,-50%) rotate(${c.angle}rad) scale(${c.scale / size.scale})`;
        if (!count.hidden) count.style.transform = `${move(c.x, c.y + c.jeep * 1.15)} translate(-50%,0)`;
        for (const { el, post: passed, above } of signs) {
            const post = lift ? above : passed;
            if (lift && post && el.hidden) {
                const x = c.left + post.edge * c.scale + post.side * size.signWidth;
                if (x >= size.width - size.span && x <= size.width && c.bottom >= post.up * c.scale) el.hidden = false;
            }
            if (el.hidden || !post) continue;
            const x = c.left + post.edge * c.scale + post.side * size.signWidth / 2;
            el.style.transform = `${move(x, c.bottom - post.up * c.scale)} translate(-50%,-50%)`;
        }
    }

    function fit() {
        if (!phase || !box.isConnected) return;
        const viewport = window.visualViewport;
        document.body.style.setProperty('--road-height', `${viewport?.height || innerHeight}px`);
        document.body.style.setProperty('--road-top', `${viewport?.offsetTop || 0}px`);
        size = frame(box.clientWidth, box.clientHeight);
        box.toggleAttribute('data-split', size.split);
        box.toggleAttribute('data-short', size.height < 560);
        box.toggleAttribute('data-tight', size.height < 410);
        box.toggleAttribute('data-keyboard', size.height < 210);
        box.style.setProperty('--sign-width', `${size.signWidth}px`);
        jeep.style.width = `${size.scale * map.road * .62}px`;
        if (phase === 'end') {
            if (stops) arrange();
            return;
        }
        if (signs.length) placeSigns();
        headline();
        paint();
    }
    window.visualViewport?.addEventListener('resize', fit);
    window.visualViewport?.addEventListener('scroll', fit);
    window.addEventListener('resize', fit);
    // With less motion switched on, a new height takes effect a moment after the event. The screen's own size is known when it has it.
    new ResizeObserver(fit).observe(box.closest('.screen'));

    function view(name, distance, rows = [], useMiles = true, untimed = false) {
        grade = useMiles ? kindOf : oldKind;
        score = useMiles ? milesOf : pointsOf;
        format = useMiles ? mileage : n => say('{n} points', { n });
        kinds = useMiles ? KINDS : oldKinds;
        skipped = untimed;
        if (!preview) $('unit').textContent = say(useMiles ? 'miles' : 'points');
        // Next, replay and a replacement challenge all cancel the same frame and camera delay.
        cancelAnimationFrame(animation);
        clearTimeout(pause);
        phase = name;
        miles = ahead = distance;
        launch = lift = 0;
        stops = null;
        signs = [];
        better = [];
        $('signs').replaceChildren();
        $('result').hidden = count.hidden = banner.hidden = $('better').hidden = true;
        for (const element of [car, banner, number, ...dust.children]) {
            for (const effect of element.getAnimations?.() || []) effect.cancel();
        }
        $('credit').textContent = '';
        delete box.dataset.motion;
        document.body.classList.toggle('rr-playing', name === 'ask' || name === 'show');
        box.hidden = false;
        if (name === 'start') {
            if (!preview) {
                signs = examples.map(row => makeSign(row, score, grade));
                $('signs').append(...signs.map(sign => sign.el));
            }
            $('farthest').hidden = (!preview && !foreign) || !best;
            $('farthest').textContent = say('Your farthest: {distance}', { distance: mileage(best) });
        } else if (name === 'ask') {
            $('miles').textContent = format(miles);
            if (useMiles && !miles && !known()) $('says').textContent = say('The fewer people know it, the farther you get.');
            for (const [, , id] of rows) if (id) image(small(id));
        }
        if (name !== 'show') fit();
    }

    function puff(strength) {
        if (motion.matches) return;
        [...dust.children].forEach((particle, i) => {
            const side = i % 2 ? -1 : 1;
            const dx = side * strength * (32 + 11 * i);
            const dy = strength * (24 + 25 * (i % 3));
            particle.animate([
                { transform: `translateX(${side * 65}%) scale(.45)`, opacity: .8 },
                { transform: `translate(${dx * 3}%,${dy * 4}%) scale(${strength * 3})`, opacity: 0 }
            ], { duration: 330 + i * 40, delay: (i % 4) * 28, easing: 'ease-out' });
        });
    }

    function land(index) {
        banner.textContent = say(lands[index]);
        banner.hidden = false;
        banner.animate([
            { opacity: 0, transform: 'scale(.8)' }, { opacity: 1, transform: 'scale(1.03)', offset: .18 },
            { opacity: 1, transform: 'scale(1)', offset: .73 }, { opacity: 0, transform: 'scale(1.09)' }
        ], { duration: 900, fill: 'forwards' });
    }

    function raise(now) {
        box.dataset.motion = 'rise';
        lift = .001;
        headline();
        const step = (time) => {
            const progress = Math.min(1, Math.max(0, time - now) / 560);
            lift = ease(progress);
            paint();
            if (progress < 1) animation = requestAnimationFrame(step);
            else box.dataset.motion = 'raised';
        };
        animation = requestAnimationFrame(step);
    }

    function drive(got, total, rows = [], turn, credit) {
        const points = got?.points || 0;
        const result = $('result'), pic = $('photo');
        const kind = grade(points);
        result.className = `rr-result rs-${kind.id}`;
        pic.hidden = !got?.photo;
        if (got?.photo) pic.src = photo(got.photo); else pic.removeAttribute('src');
        write($('name'), got ? shown(got) : (skipped ? say('Skipped.') : say('{s} seconds, zero animals.', { s: SECONDS })));
        $('points').textContent = got ? plus + format(points) : format(0);
        $('kind').textContent = got ? (rules.kindName?.(kind.id) || say(kind.name)) : '';
        $('line').textContent = got ? (got.line ?? (rules.lineFor || lineFor)(kind.id, got.name, turn)) : say('next one. type anything.');
        miles = origin = total - points;
        arrival = total;
        launch = points && !motion.matches ? 1 : 0;
        signs = rows.filter(([name]) => name !== got?.name).map(row => makeSign(row, score, grade));
        better = signs.filter((sign) => sign.points > points).slice(0, 3);
        ahead = origin + (better.at(-1)?.points ?? points);
        $('signs').append(...signs.map((sign) => sign.el));
        fit();

        function arrive() {
            launch = 0;
            miles = total;
            count.hidden = true;
            result.hidden = false;
            if (credit) {
                const link = document.createElement('a');
                link.href = `https://commons.wikimedia.org/wiki/${encodeURIComponent(credit[2].replace(/ /g, '_'))}`;
                link.rel = 'noopener noreferrer';
                link.target = '_blank';
                link.textContent = say('Photo: {name}', { name: credit[0] + ', ' + credit[1] });
                $('credit').append(link);
            }
            box.dataset.motion = motion.matches ? 'raised' : 'stop';
            // Clear the passed signs for the photo. The camera then reveals the alternatives.
            for (const sign of signs) sign.el.hidden = !motion.matches || !sign.above;
            if (motion.matches) {
                lift = 1;
                headline();
                $('map').animate([{ opacity: .45 }, { opacity: 1 }], 120);
            } else {
                car.animate(got ? [
                    { transform: 'translateY(0)' }, { transform: 'translateY(-5%) scaleY(.88)' },
                    { transform: 'translateY(2%) scaleY(1.03)' }, { transform: 'none' }
                ] : [0, -7, 5, -4, 2, 0].map((x) => ({ transform: `translateX(${x}%)` })), 340);
                puff(got ? .88 : .52);
                pause = setTimeout(() => raise(performance.now()), 700);
            }
            if (got) { sfx.brake(); buzz(32); } else sfx.sputter();
            paint();
        }
        if (!points || motion.matches) { arrive(); return; }

        box.dataset.motion = 'drive';
        count.hidden = false;
        number.textContent = '';
        car.animate([{ transform: 'none' }, { transform: 'translateY(6%) scaleY(.87)' }, { transform: 'none' }], 220);
        puff(1);
        const start = performance.now(), duration = 900 + 22 * points;
        let stage = -1, numberShown = -1, pulse = 0, gravel = 0, crossed = false;
        const step = (time) => {
            if (motion.matches) { arrive(); return; }
            launch = 1 - ease(Math.min(1, Math.max(0, time - start) / 365));
            const part = Math.min(1, Math.max(0, time - start - 120) / (duration - 120));
            const speed = (1 - part) ** 1.2 * (.35 + points * .0065);
            const travelled = part === 1 ? points : points * ease(part);
            miles = origin + travelled;
            if (time >= pulse) { sfx.engine(speed); pulse = time + 127 - 74 * speed; }
            if (time >= gravel && speed > .14) { sfx.pebble(); gravel = time + 190 - speed * 63; }
            if (!crossed && zone(miles) > zone(origin)) { crossed = true; land(zone(miles)); }
            for (const sign of signs) {
                if (!sign.post || sign.points > travelled + 28 || sign.passed) continue;
                sign.el.hidden = false;
                if (sign.points <= travelled) {
                    sign.passed = true;
                    sfx.tick();
                    sign.face.animate([0, 16, -9, 5, 0].map((angle) => ({ transform: `rotate(${angle * sign.post.side}deg)` })), 460);
                }
            }
            const shown = Math.floor(travelled);
            if (numberShown !== shown) {
                numberShown = shown;
                number.textContent = plus + say('{n} {unit}', { n: shown, unit: say(score === milesOf ? 'mi' : 'pts') });
                while (stage + 1 < kinds.length && kinds[stage + 1].from <= shown) {
                    stage++;
                    count.className = `rr-count rs-${kinds[stage].id}`;
                    hits[stage]();
                    if (stage) number.animate([{ transform: `scale(${1.2 + .07 * stage})` }, { transform: 'none' }], { duration: 245, easing: 'ease-out' });
                }
            }
            if (part === 1) { arrive(); return; }
            paint();
            animation = requestAnimationFrame(step);
        };
        animation = requestAnimationFrame(step);
    }

    function end(picks, sum, theirs) {
        stops = picks;
        $('total').textContent = sum;
        $('place').textContent = score === milesOf ? destination(sum) : say('Original scoring');
        $('onward').textContent = score === milesOf ? onward(sum) : '';
        $('stops').replaceChildren(...picks.map(pick => stopLabel(pick, grade, format)));
        arrange();
        if (foreign) {
            try { best = Number(localStorage.getItem(record)) || best; } catch { /* tab only */ }
        }
        if (!preview) return;
        $('best').hidden = sum <= best;
        $('dared').hidden = !theirs;
        if (theirs) $('dared').textContent = sum > theirs ? say('You beat your friend, {a} to {b}.', { a: sum, b: theirs }) : sum === theirs ? say('As far as your friend: {distance}.', { distance: mileage(theirs) }) : say('Your friend got {distance}.', { distance: mileage(theirs) });
        if (sum > best) {
            best = sum;
            try { localStorage.setItem(bestKey, String(best)); } catch { /* tab only */ }
        }
        sfx.win();
    }
    const share = (sum, signs) => say('{name}: {sum} of {max} miles.', { name: say(NAME), sum, max: MILES }) + ' ' + destination(sum, true) + '\n' + signs;
    return { view, drive, end, share, milesOf, kindOf };
}
