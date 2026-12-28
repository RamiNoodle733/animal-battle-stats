// Adapted from the Game 2 editor’s eight public clip challenges. Keep game data local.
import { clips, images, thumbs, pool, dials, pack } from "./questions.json";
import { readUnits } from "../../lib/matchup-units.mjs";
import { usText } from "../../lib/unit-text.mjs";
// This standalone page has a script-only CSP and renders its questions here.
const us = readUnits() === "imperial";
document.documentElement.classList.toggle("us-units", us);
const local = text => us && typeof text === "string" ? usText(text) : text;
const $ = (s) => document.querySelector(s);
const game = $("main").dataset.listing;
const ico = (k) => '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="' + {
    link: "M9 15l6-6M10 6l1-1a5.7 5.7 0 118 8l-2 2M14 18l-1 1a5.7 5.7 0 11-8-8l2-2",
    save: "M12 3v12m-5-5l5 5 5-5M4 16v5h16v-5",
    close: "M6 6l12 12M18 6L6 18",
    next: "M5 12h14m-6-6l6 6-6 6",
    external: "M6 18L18 6M7 6h11v11",
    redo: "M4 11a8 8 0 118 9M4 4v7h7",
    tick: "M4 12l5 5L20 6",
    share: "M12 15V3M7 8l5-5 5 5M5 12H3v9h18v-9"
}[k] + '"/></svg>';
const jpg = (id) => "/clip-quiz/" + images[id];
const pic = (id) => '<img draggable="false" class="' + id + '" src="' + jpg(id) + '" alt="">';
const fmt = (x) => x.toLocaleString("en-US", { maximumFractionDigits: 2 });

function heading(tag, title, gold, hint) {
    return '<div class="tag"><span>Clip ' + cur.n + "</span>" + tag + '</div><h1 tabindex="-1">' + title + " <em>" + gold + '</em></h1><p class="hint">' + hint + "</p>";
}

function start(c, kg = false) {
    reset(c);
    weight = kg;
    view = pack[c.id];
    document.title = "Clip " + c.n + " · " + view[1] + " " + view[2];
    document.querySelectorAll(".mini").forEach((b) => b.setAttribute("aria-current", String(b.dataset.id === c.n)));
    screenEl.innerHTML = heading(view[0], kg ? "How heavy is" : view[1], kg ? c.id === "python" ? "this python?" : "this giraffe?" : view[2], kg ? us ? "Estimate the weight in pounds." : "Estimate the weight in kilograms." : local(view[3]));
    if (view.length > 6)
        duel();
    else if (["capybara", "seal"].includes(c.id))
        names();
    else
        meter();
    window.scrollTo(0, 0);
}

function duel() {
    screenEl.insertAdjacentHTML("beforeend", '<div class="versus">' + [0, 1].map((i) => '<button class="tile ' + (i ? "red" : "") + '" data-choice="' + i + '"><span class="pic">' + pic(view[4 + i]) + '</span><span class="key">' + (i ? "B" : "A") + '</span><span class="pick">' + view[6 + i] + "</span></button>").join("") + pic("vs") + "</div>");
    document.querySelectorAll(".tile").forEach((b, i) => b.onclick = () => {
        decide({ i });
    });
}

function pair(a, b, op) {
    return '<div class="pair">' + pic(a) + "<span>" + op + "</span>" + pic(b) + "</div>";
}

function meter() {
    const k = cur.id, wt = ["python", "gators"].includes(k), cats = k === "python", isCount = wt && !weight, cm = k === "camel", oct = k === "octopus";
    const units = isCount ? cats ? "cats" : "gators" : oct ? "octopuses" : cm ? "m" : "kg";
    const a = isCount ? Array.from({ length: cats ? 30 : 20 }, (_, i) => i + 1) : dials[k];
    const startAt = weight ? cats ? 57 : 600 : { octopus: 5, camel: 970, gators: 3, python: 5 }[k];
    let idx = a.findIndex((r) => r === startAt);
    if (idx < 0)
        idx = Math.floor(a.length * 0.4);
    const display = (v) => local(fmt(cm ? v / 100 : v) + " " + (v === 1 && isCount ? units.slice(0, -1) : v === 1 && oct ? "octopus" : units));
    const alt = weight ? "Guess in " + unitsForAnimals() : us ? "Guess in pounds" : "Guess in kilograms";
    function unitsForAnimals() {
        return cats ? "house cats" : "alligators";
    }
    screenEl.insertAdjacentHTML("beforeend", '<section class="stage">' + pair(view[4], view[5], oct ? "VS" : cm ? "↔" : "≈") + '<div class="meter"><button class="adjust" id="less" aria-label="Decrease">−</button><output id="value" for="range"></output><button class="adjust" id="more" aria-label="Increase">+</button></div><input type="range" id="range" aria-label="Your guess in ' + (us && cm ? 'ft' : us && weight ? 'lb' : units) + '" min="0" max="' + (a.length - 1) + '" value="' + idx + '"><button class="lock" id="lock">Lock in ' + ico("tick") + "</button>" + (wt ? '<button class="toggle" id="toggle">' + alt + "</button>" : "") + "</section>");
    const slider = $("#range");
    function update() {
        idx = +slider.value;
        guess = a[idx];
        $("#value").textContent = display(guess);
        slider.setAttribute("aria-valuetext", display(guess));
        $("#less").disabled = idx === 0;
        $("#more").disabled = idx === a.length - 1;
        if (cm) {
            const unit = Math.min(0.409 * $(".pair").clientWidth, 0.95 * $(".pair").clientHeight * 1.3);
            $(".pair img:first-child").style.width = unit * Math.min(1, guess / 105) + "px";
            $(".pair img:last-child").style.width = unit * Math.min(1, 105 / guess) + "px";
        }
    }
    slider.oninput = update;
    $("#less").onclick = () => {
        slider.stepDown();
        update();
    };
    $("#more").onclick = () => {
        slider.stepUp();
        update();
    };
    update();
    if (wt)
        $("#toggle").onclick = () => start(cur, !weight);
    $("#lock").onclick = () => {
        decide({ guess, idx, isCount, picked: display(guess) });
    };
}

function names() {
    const cap = cur.id === "capybara";
    const options = cap ? ["alligator", "king-cobra", "seal", "bactrian-camel"] : ["polar-bear", "gray-wolf", "hyena", "tuna"];
    screenEl.insertAdjacentHTML("beforeend", '<section class="stage" id="names"><div class="target">' + small(view[4]) + "<span>Beat the " + view[4] + '</span></div><input class="search" id="animal" placeholder="Search game animals" aria-label="Find an animal" autocomplete="off"><div class="options" id="choices"></div></section>');
    function filter() {
        const q = clean($("#animal").value);
        const list = q ? Object.keys(pool).filter((id) => id !== view[4] && clean(pool[id]).includes(q)).sort((a, b) => clean(pool[a]).indexOf(q) - clean(pool[b]).indexOf(q) || a.localeCompare(b)).slice(0, 6) : options;
        $("#choices").innerHTML = list.map((id) => '<button class="option" data-animal="' + id + '">' + (thumbs[id] ? small(id) : "") + pool[id] + "</button>").join("") || "<span>No match. Try another name.</span>";
        document.querySelectorAll(".option").forEach((b) => b.onclick = () => submit(b.dataset.animal));
    }
    $("#animal").oninput = filter;
    $("#animal").onkeydown = (e) => {
        if (e.key === "Enter" && $(".option"))
            $(".option").click();
    };
    filter();
    function submit(id) {
        decide({ id, name: pool[id] });
    }
}

function download(blob, name) {
    const link = document.createElement("a"), u = URL.createObjectURL(blob);
    link.href = u;
    link.download = name;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(u), 3e4);
}

async function card() {
    const r = receipt, c = cur, v = view;
    const canvas = document.createElement("canvas");
    canvas.width = 1080;
    canvas.height = 1350;
    const ctx = canvas.getContext("2d"), im = new Image();
    im.src = jpg(r.hero);
    await Promise.all([im.decode(), document.fonts.ready]);
    const g = ctx.createRadialGradient(540, 530, 80, 540, 530, 880);
    g.addColorStop(0, "#3b79a4");
    g.addColorStop(1, "#07152b");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 1080, 1350);
    function word(s, y, size, color = "#fff") {
        ctx.font = size + "px Lucky";
        ctx.textAlign = "center";
        ctx.fillStyle = color;
        ctx.strokeStyle = "#091326";
        ctx.lineWidth = 11;
        ctx.lineJoin = "round";
        ctx.strokeText(s, 540, y, 965);
        ctx.fillText(s, 540, y, 965);
    }
    word("ANIMAL BATTLE STATS  ·  CLIP " + c.n, 107, 44, "#ffdb65");
    word(v[1], 250, 88);
    word(v[2], 353, 90, "#ffdb65");
    const k = Math.min(820 / im.width, 395 / im.height);
    ctx.drawImage(im, 540 - im.width * k / 2, 588 - im.height * k / 2, im.width * k, im.height * k);
    word(r.first + " " + r.second, 928, 103, r.hit ? "#89f1b9" : "#ffd361");
    word("My pick  ·  " + r.picked, 1034, 63);
    word(r.summary, 1122, 59, "#ffe18d");
    word("animalbattlestats.com/clip-quiz?clip=" + c.n, 1240, 42);
    word("Photo credits · animalbattlestats.com/credits", 1305, 28, "#b7cee7");
    canvas.toBlob((b) => download(b, "Result-" + c.n + ".png"));
}
const screenEl = $("#screen"), modal = $("#modal"), progress = $("#progress");
const clean = (s) => s.trim().toLowerCase().replace(/[^a-z0-9]/g, "");
let cur = null, answered = false, weight = false, guess, view, receipt, revision = 0;
// ABS strips trailing slashes. A relative "./" here would share the homepage.
const base = new URL("/clip-quiz", location.origin);

function href(c) {
    return c ? base.href + "?clip=" + c.n : base.href;
}

function small(id) {
    return '<img alt="" draggable="false" src="/clip-quiz/' + thumbs[id] + '">';
}

function thumb(c) {
    return '<img alt="" width="150" height="150" draggable="false" src="/clip-quiz/' + thumbs[pack[c.id][4]] + '">';
}

function reset(c) {
    revision++;
    answered = false;
    receipt = null;
    cur = c;
    if (modal.open)
        modal.close();
    $("#share").hidden = !cur;
    $("#list").hidden = !cur;
    $("footer").hidden = !cur;
    progress.textContent = "";
    screenEl.removeAttribute("aria-busy");
}

function focusTitle() {
    const h = $("h1");
    if (h)
        h.focus({ preventScroll: true });
    scrollTo(0, 0);
}

function directory(bad) {
    reset(null);
    document.title = "Play the clip · Animal Battle Stats";
    screenEl.innerHTML = '<div class="tag">Animal Quiz</div><h1 tabindex="-1">Pick a <em>challenge</em></h1><p class="hint" id="welcome">' + (bad ? "That clip wasn’t found. Pick one of the eight challenges below." : "Play the exact question from a clip. Choose an animal to start.") + '</p><section class="directory" aria-label="All clip challenges">' + clips.map((c) => {
        const v = pack[c.id];
        return '<a class="entry" data-id="' + c.n + '" href="' + href(c) + '">' + thumb(c) + "<div><b>Clip " + c.n + "</b><span>" + v[1] + " " + v[2] + "</span></div></a>";
    }).join("") + "</section>";
    scrollTo(0, 0);
}

function route() {
    const q = new URLSearchParams(location.search), matches = q.getAll("clip");
    const hash = location.hash.slice(1);
    if (matches.length > 1 || matches.length && hash) {
        directory(true);
        return;
    }
    if (!matches.length && !hash) {
        directory(false);
        return;
    }
    let key = matches.length ? matches[0] : hash;
    if (!matches.length) {
        try {
            key = decodeURIComponent(hash);
        } catch {
            directory(true);
            return;
        }
    }
    key = key.toLowerCase();
    const c = clips.find((x) => x.n === key || String(+x.n) === key || x.id === key || "quiz-" + x.id === key);
    if (!c) {
        directory(true);
        return;
    }
    if (location.href !== href(c))
        history.replaceState(null, "", href(c));
    start(c);
}

function go(c) {
    if (location.href !== href(c))
        history.pushState(null, "", href(c));
    route();
    focusTitle();
}
$("#deck").innerHTML = clips.map((c) => '<a class="mini" data-id="' + c.n + '" href="' + href(c) + '" title="' + pack[c.id][1] + " " + pack[c.id][2] + '" aria-label="Clip ' + c.n + ", " + pack[c.id][1] + " " + pack[c.id][2] + '">' + thumb(c) + "<b>" + c.n + "</b></a>").join("");
document.addEventListener("click", (e) => {
    const a = e.target.closest("a[data-id]");
    if (!a || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0)
        return;
    e.preventDefault();
    go(clips.find((x) => x.n === a.dataset.id));
});
$("#list").onclick = () => go(null);
$("#dismiss").innerHTML = ico("close");
$("#dismiss").onclick = () => modal.close();
$("#share").innerHTML = ico("link") + "<span>Share clip</span>";
$("#share").onclick = share;

function share() {
    if (!cur)
        return;
    const url = href(cur);
    $("#content").innerHTML = '<h2 id="shareTitle">Challenge a friend</h2><p class="hint">Clip ' + cur.n + " · " + view[1] + " " + view[2] + '</p><input id="clipURL" class="search" readonly aria-label="Direct link to the question"><button id="copy" class="lock">' + ico("link") + " Copy link</button>";
    $("#clipURL").value = url;
    $("#message").textContent = "The link opens the question without your answer.";
    modal.showModal();
    $("#clipURL").onclick = (e) => e.target.select();
    $("#copy").onclick = async () => {
        try {
            await navigator.clipboard.writeText(url);
            $("#message").textContent = "Link copied.";
        } catch {
            $("#clipURL").focus();
            $("#clipURL").select();
            $("#message").textContent = "Select and copy the link above.";
        }
    };
}

async function decide(input) {
    if (!cur || answered)
        return;
    const session = revision;
    answered = true;
    screenEl.setAttribute("aria-busy", "true");
    progress.textContent = "Checking your pick…";
    try {
        // Leave the answer tables off the landing page. A later navigation wins
        // if someone switches questions while the first result is loading.
        const mod = await import("./score.js");
        if (revision !== session)
            return;
        screenEl.removeAttribute("aria-busy");
        progress.textContent = "";
        reveal(...mod.score(cur.id, view, input).map(local));
    } catch {
        if (revision !== session)
            return;
        screenEl.removeAttribute("aria-busy");
        progress.innerHTML = 'Couldn’t load the result. <button id="refresh">Reload question</button>';
        $("#refresh").onclick = () => location.reload();
    }
}

function reveal(hit, first, second, body, clip, picked, summary, hero, extra = "") {
    const search = ["capybara", "seal"].includes(cur.id);
    const art = images[hero] ? hero : view[4];
    receipt = { hit, first, second, picked, summary, hero: art };
    const visual = search && !images[hero] ? '<div class="pair">' + pic(view[4]) + "</div>" : pair(view[4], art === view[4] ? view[5] : art, ["squid", "tuna", "seal", "capybara", "octopus"].includes(cur.id) ? "VS" : "≈");
    screenEl.innerHTML = heading(view[0], first, second, extra || "Your pick · " + picked) + '<section class="result">' + visual + "<p>" + body + '</p><p class="clipline">' + clip + '</p><div class="actions"><button id="next" class="lock">Next clip ' + ico("next") + '</button><a class="play" id="roblox" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">Play on Roblox ' + ico("external") + '</a></div><p class="note">Who Would Win? Animal Quiz opens with its normal rounds.</p></section><div class="tools"><button id="retry">' + ico("redo") + 'Retry</button><button id="card">' + ico("save") + 'Save result</button><button id="friend">' + ico("link") + "Share clip</button></div>";
    if (game)
        $("#roblox").href = game;
    else {
        $("#roblox").remove();
        $(".result .note").remove();
    }
    $("#next").onclick = () => go(clips[(clips.indexOf(cur) + 1) % clips.length]);
    $("#retry").onclick = () => {
        start(cur, weight);
        focusTitle();
    };
    $("#friend").onclick = share;
    $("#card").onclick = () => card().catch(() => progress.textContent = "Couldn’t save that card. You can still share the question.");
    focusTitle();
}
document.addEventListener("keydown", (e) => {
    if (cur && !modal.open && !answered && !e.repeat && !e.altKey && !e.ctrlKey && !e.metaKey && view.length > 6 && /^[ab]$/i.test(e.key))
        document.querySelectorAll(".tile")[e.key.toLowerCase() === "a" ? 0 : 1].click();
});
window.addEventListener("popstate", route);
window.addEventListener("hashchange", route);
window.addEventListener("pageshow", (e) => {
    if (e.persisted)
        route();
});
route();
