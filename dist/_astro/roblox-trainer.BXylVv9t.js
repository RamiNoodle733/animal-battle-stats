import{t as e}from"./prize.Dy4kJJTP.js";import"./site.DpLm4qQg.js";import{t}from"./animal-search.DAMYfNei.js";var n=null;function r(){return n||=fetch(`/data/roblox-lite.json`).then(e=>e.ok?e.json():Promise.reject(Error(String(e.status)))).then(e=>({...e,animalBy:new Map(e.animals.map(([e,t,n,r,i,a])=>[e,{slug:e,name:t,rarity:n,biome:r,family:i,thumb:a}])),rarityBy:new Map(e.rarities.map(e=>[e.id,e])),biomeBy:new Map(e.biomes.map(e=>[e.id,e])),familyBy:new Map(e.families.map(e=>[e.id,e])),trophyBy:new Map(e.trophies.map(e=>[e.id,e]))})).catch(e=>{throw n=null,e}),n}var i=e=>Number(e||0).toLocaleString(`en-US`),a=(t,n=18)=>`<img src="${t===`fire`?e.flame.small:t===`coin`?e.coin.small:`/images/ui/icons/${t}.svg`}" width="${n}" height="${n}" alt="" loading="lazy" decoding="async" />`,o=e=>String(e||``).split(/[\s&]/)[0];function s(e,t=Date.now()){let n=t-new Date(e).getTime();if(!Number.isFinite(n))return``;let r=Math.round(n/6e4);if(r<1)return`just now`;if(r<60)return`${r} min ago`;let i=Math.round(r/60);if(i<36)return`${i} h ago`;let a=Math.round(i/24);return a<60?`${a} days ago`:new Date(e).toLocaleDateString(`en-US`,{month:`short`,year:`numeric`})}function c(e){if(!e)return`–`;let t=Math.floor(e/60),n=(e%60).toFixed(2).padStart(5,`0`);return t?`${t}:${n}`:`${Number(n)}s`}var l=e=>`<span class="tc-stars" aria-label="${e} stars">${`★`.repeat(e)}</span>`;function u(e,n,r,{champion:i=!1}={}){let o=e.animalBy.get(n);if(!o)return``;let s=e.rarityBy.get(o.rarity),[c,u]=r||[];return`<a class="tc-animal${i?` is-champ`:``}" href="/stats/${encodeURIComponent(n)}" style="--rar:${s?.color||`#aab4c4`}" title="${t(o.name)}${c?` · level ${c}, ${u} star${u===1?``:`s`}`:``}">
        ${o.thumb?`<img src="${t(o.thumb)}" alt="${t(o.name)} card" width="360" height="504" loading="lazy" decoding="async" />`:``}
        ${i?`<span class="tc-champ">${a(`crown`,14)}</span>`:``}
        ${c?`<span class="tc-lv"><b>Lv ${c}</b>${l(u)}</span>`:`<span class="tc-lv">${t(o.name)}</span>`}
    </a>`}function d(e,n,r){let i=e.trophyTiers[n.tier]||{},o=n.hidden&&r==null;return`<li class="tc-trophy${r==null?` is-locked`:``}" style="--tier:${i.color||`#ff9646`}">
        <span class="tc-cup">${a(r==null?`lock`:`trophy`,18)}</span>
        <span><b>${t(o?`???`:n.name)}</b><small>${t(o?n.hint||`A secret trophy`:n.desc)}${n.title&&!o?` · Title: ${t(n.title)}`:``}</small></span>
        <em>${t(i.name||n.tier)}${r?`<small>${new Date(r).toLocaleDateString(`en-US`,{month:`short`,day:`numeric`,year:`numeric`})}</small>`:``}</em>
    </li>`}function f(e,n,{days:r=0,who:l=null,at:f=null,own:p=!1,now:m=Date.now()}={}){if(!n)return``;let h=n.trainer||{level:1,into:0,need:0},g=h.need?Math.min(100,Math.round(h.into/h.need*100)):100,_=n.playing?`<span class="tc-status is-on"><i></i>Playing now</span>`:n.lastPlayed?`<span class="tc-status">Last played ${t(s(n.lastPlayed,m))}</span>`:``,v=n.trophies||{earned:{},count:0,total:0,level:1},y=Object.entries(v.earned||{}).map(([t,n])=>({trophy:e.trophyBy.get(t),when:n})).filter(e=>e.trophy).sort((t,n)=>(n.when||0)-(t.when||0)||(e.trophyTiers[n.trophy.tier]?.points||0)-(e.trophyTiers[t.trophy.tier]?.points||0)),b=e.trophyCategories.map(t=>{let n=e.trophies.filter(e=>e.category===t.id&&!e.extra);return{category:t,list:n,have:n.filter(e=>e.id in(v.earned||{})).length}}).filter(e=>e.list.length),x=(n.islands||[]).map(n=>{let r=e.biomeBy.get(n.id),i=n.total?Math.round(n.owned/n.total*100):0,s=[n.seal?`<span title="Seal broken: all 3 Royal Guards beaten">${a(`shield`,14)}</span>`:``,n.boss?`<span title="Boss beaten: ${t(r?.bossTitle||`the island boss`)}">${a(`crown`,14)}</span>`:``,n.crown?`<span class="tc-medal is-${t(n.crown)}" title="Showdown won${n.crown===`won`?``:`, ${n.crown} medal`}${n.best?` · best ${n.best}s`:``}${n.hunter?` · HUNTER mode`:``}">${a(`medal`,14)}</span>`:``,n.legend?`<span class="tc-legend" title="LEGEND tier ${n.legend} rematch won">L${n.legend}</span>`:``].join(``);return`<li style="--isle:${r?.accent||`#00d4ff`}">
            <b>${t(o(r?.name||n.id))}</b>
            <span class="tc-ibar"><i style="width:${i}%"></i></span>
            <small>${n.owned}/${n.total}</small>
            <span class="tc-marks">${s}</span>
        </li>`}).join(``),S=e.rarities.filter(e=>n.rarities?.[e.id]?.[1]).map(e=>{let[r,i]=n.rarities[e.id];return`<span class="tc-rar" style="--rar:${e.color}"><b>${r}</b>/${i} ${t(e.name)}</span>`}).join(``),C=(n.team||[]).map(t=>u(e,t,n.animals?.[t],{champion:t===n.champion})).join(``),w=n.record||{},T=n.cup||{},E=n.race||{},D=n.keepsakes||{},O=[[`Animals`,`${i(n.count)}<small>/${i(n.total)}</small>`,`${i(n.seen)} seen`],[`Trophies`,`${i(v.count)}<small>/${i(v.total)}</small>`,`Trophy level ${v.level}${v.platinum?` · Platinum`:``}`],[`Battles won`,i(w.wins),`${i(w.battles)} fought`],[`Best streak`,i(w.bestStreak),`${i(w.perfects)} PERFECT hits`],[`Weekly Cup`,`${i(T.gold)}<small> gold</small>`,`${i(T.silver)} silver · ${i(T.bronze)} bronze`],[`Sky Trail`,c(E.best),`${i(E.finishes)} finishes`]].map(([e,t,n])=>`<div><dt>${e}</dt><dd>${t}</dd><small>${n}</small></div>`).join(``),k=[n.safari?`${a(`camera`,16)}${i(n.safari)} safari photos`:``,D.titan||D.festival||D.mega?`${a(`star`,16)}${i((D.titan||0)+(D.festival||0)+(D.mega||0))} keepsakes`:``,r?`${a(`fire`,16)}${i(r)} ${r===1?`day`:`days`} in a row on ABS`:``,p&&n.coins!=null?`${a(`coin`,16)}${i(n.coins)} Coins · ${i(n.wildTracks)} Wild Tracks`:``,n.joined?`${a(`flag`,16)}Started ${new Date(n.joined).toLocaleDateString(`en-US`,{month:`long`,year:`numeric`})}`:``].filter(Boolean).map(e=>`<li>${e}</li>`).join(``);return`<div class="tc">
        <header class="tc-head">
            ${l?`<span class="tc-avatar">${l.headshot?`<img src="${t(l.headshot)}" alt="" width="150" height="150" />`:a(`paw`,30)}</span>
            <span class="tc-who"><b>${t(l.name||`Roblox player`)}</b>${l.username?`<small>@${t(l.username)}</small>`:``}</span>`:``}
            ${_}
        </header>
        <div class="tc-trainer">
            <span class="tc-lvl"><small>Trainer</small><b>${h.level}</b></span>
            <div class="tc-xp">
                <div class="tc-bar"><i style="width:${g}%"></i></div>
                <small>${h.need?`${i(h.into)} / ${i(h.need)} XP to level ${h.level+1}`:`Top trainer level`}</small>
                ${n.title||n.frame?`<span class="tc-looks">${n.title?`<span class="tc-title">${t(n.title)}</span>`:``}${n.frame?`<small>${t(n.frame)}</small>`:``}</span>`:``}
            </div>
        </div>
        <dl class="tc-nums">${O}</dl>
        ${C?`<section><h4>Team</h4><div class="tc-team">${C}</div></section>`:``}
        <section><h4>Islands</h4><ol class="tc-isles">${x}</ol></section>
        ${S?`<section><h4>By rarity</h4><div class="tc-rars">${S}</div></section>`:``}
        <section>
            <h4>Trophies <small>${i(v.points)} points</small></h4>
            ${y.length?`<ol class="tc-trophies">${y.slice(0,6).map(t=>d(e,t.trophy,t.when||0)).join(``)}</ol>`:`<p class="tc-none">No trophies yet.</p>`}
            <details class="tc-all"><summary>All ${i(v.total)} trophies</summary>
                ${b.map(n=>`<h5>${t(n.category.name)} <small>${n.have}/${n.list.length}</small></h5><ol class="tc-trophies">${n.list.map(t=>d(e,t,t.id in(v.earned||{})?v.earned[t.id]||0:null)).join(``)}</ol>`).join(``)}
            </details>
        </section>
        ${k?`<ul class="tc-extras">${k}</ul>`:``}
        ${f?`<p class="tc-at">From the game ${t(s(f,m))}</p>`:``}
    </div>`}function p(e,t=Date.now()){return e?[`Trainer ${e.trainer?.level||1}`,`${i(e.count)}/${i(e.total)} animals`,`${i(e.trophies?.count)} trophies`,e.playing?`Playing now`:e.lastPlayed?`played ${s(e.lastPlayed,t)}`:``].filter(Boolean).join(` · `):``}export{p as i,r as n,f as r,s as t};