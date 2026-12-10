import{r as e}from"./site.CPzxq6tz.js";var t=null;function n(){return t||=fetch(`/data/roblox-lite.json`).then(e=>e.ok?e.json():Promise.reject(Error(String(e.status)))).then(e=>({...e,animalBy:new Map(e.animals.map(([e,t,n,r,i,a])=>[e,{slug:e,name:t,rarity:n,biome:r,family:i,thumb:a}])),rarityBy:new Map(e.rarities.map(e=>[e.id,e])),biomeBy:new Map(e.biomes.map(e=>[e.id,e])),familyBy:new Map(e.families.map(e=>[e.id,e])),trophyBy:new Map(e.trophies.map(e=>[e.id,e]))})).catch(e=>{throw t=null,e}),t}var r=e=>Number(e||0).toLocaleString(`en-US`),i=(e,t=18)=>`<img src="/images/ui/icons/${e}.svg" width="${t}" height="${t}" alt="" loading="lazy" decoding="async" />`,a=e=>String(e||``).split(/[\s&]/)[0];function o(e,t=Date.now()){let n=t-new Date(e).getTime();if(!Number.isFinite(n))return``;let r=Math.round(n/6e4);if(r<1)return`just now`;if(r<60)return`${r} min ago`;let i=Math.round(r/60);if(i<36)return`${i} h ago`;let a=Math.round(i/24);return a<60?`${a} days ago`:new Date(e).toLocaleDateString(`en-US`,{month:`short`,year:`numeric`})}function s(e){if(!e)return`–`;let t=Math.floor(e/60),n=(e%60).toFixed(2).padStart(5,`0`);return t?`${t}:${n}`:`${Number(n)}s`}var c=e=>`<span class="tc-stars" aria-label="${e} stars">${`★`.repeat(e)}</span>`;function l(t,n,r,{champion:a=!1}={}){let o=t.animalBy.get(n);if(!o)return``;let s=t.rarityBy.get(o.rarity),[l,u]=r||[];return`<a class="tc-animal${a?` is-champ`:``}" href="/stats/${encodeURIComponent(n)}" style="--rar:${s?.color||`#aab4c4`}" title="${e(o.name)}${l?` · level ${l}, ${u} star${u===1?``:`s`}`:``}">
        ${o.thumb?`<img src="${e(o.thumb)}" alt="${e(o.name)} card" width="360" height="504" loading="lazy" decoding="async" />`:``}
        ${a?`<span class="tc-champ">${i(`crown`,14)}</span>`:``}
        ${l?`<span class="tc-lv"><b>Lv ${l}</b>${c(u)}</span>`:`<span class="tc-lv">${e(o.name)}</span>`}
    </a>`}function u(t,n,r){let a=t.trophyTiers[n.tier]||{},o=n.hidden&&r==null;return`<li class="tc-trophy${r==null?` is-locked`:``}" style="--tier:${a.color||`#ff9646`}">
        <span class="tc-cup">${i(r==null?`lock`:`trophy`,18)}</span>
        <span><b>${e(o?`???`:n.name)}</b><small>${e(o?n.hint||`A secret trophy`:n.desc)}${n.title&&!o?` · Title: ${e(n.title)}`:``}</small></span>
        <em>${e(a.name||n.tier)}${r?`<small>${new Date(r).toLocaleDateString(`en-US`,{month:`short`,day:`numeric`,year:`numeric`})}</small>`:``}</em>
    </li>`}function d(t,n,{who:c=null,at:d=null,own:f=!1,now:p=Date.now()}={}){if(!n)return``;let m=n.trainer||{level:1,into:0,need:0},h=m.need?Math.min(100,Math.round(m.into/m.need*100)):100,g=n.playing?`<span class="tc-status is-on"><i></i>Playing now</span>`:n.lastPlayed?`<span class="tc-status">Last played ${e(o(n.lastPlayed,p))}</span>`:``,_=n.trophies||{earned:{},count:0,total:0,level:1},v=Object.entries(_.earned||{}).map(([e,n])=>({trophy:t.trophyBy.get(e),when:n})).filter(e=>e.trophy).sort((e,n)=>(n.when||0)-(e.when||0)||(t.trophyTiers[n.trophy.tier]?.points||0)-(t.trophyTiers[e.trophy.tier]?.points||0)),y=t.trophyCategories.map(e=>{let n=t.trophies.filter(t=>t.category===e.id&&!t.extra);return{category:e,list:n,have:n.filter(e=>e.id in(_.earned||{})).length}}).filter(e=>e.list.length),b=(n.islands||[]).map(n=>{let r=t.biomeBy.get(n.id),o=n.total?Math.round(n.owned/n.total*100):0,s=[n.seal?`<span title="Seal broken: all 3 Royal Guards beaten">${i(`shield`,14)}</span>`:``,n.boss?`<span title="Boss beaten: ${e(r?.bossTitle||`the island boss`)}">${i(`crown`,14)}</span>`:``,n.crown?`<span class="tc-medal is-${e(n.crown)}" title="Showdown won${n.crown===`won`?``:`, ${n.crown} medal`}${n.best?` · best ${n.best}s`:``}${n.hunter?` · HUNTER mode`:``}">${i(`medal`,14)}</span>`:``,n.legend?`<span class="tc-legend" title="LEGEND tier ${n.legend} rematch won">L${n.legend}</span>`:``].join(``);return`<li style="--isle:${r?.accent||`#00d4ff`}">
            <b>${e(a(r?.name||n.id))}</b>
            <span class="tc-ibar"><i style="width:${o}%"></i></span>
            <small>${n.owned}/${n.total}</small>
            <span class="tc-marks">${s}</span>
        </li>`}).join(``),x=t.rarities.filter(e=>n.rarities?.[e.id]?.[1]).map(t=>{let[r,i]=n.rarities[t.id];return`<span class="tc-rar" style="--rar:${t.color}"><b>${r}</b>/${i} ${e(t.name)}</span>`}).join(``),S=(n.team||[]).map(e=>l(t,e,n.animals?.[e],{champion:e===n.champion})).join(``),C=n.record||{},w=n.cup||{},T=n.race||{},E=n.keepsakes||{},D=[[`Animals`,`${r(n.count)}<small>/${r(n.total)}</small>`,`${r(n.seen)} seen`],[`Trophies`,`${r(_.count)}<small>/${r(_.total)}</small>`,`Trophy level ${_.level}${_.platinum?` · Platinum`:``}`],[`Battles won`,r(C.wins),`${r(C.battles)} fought`],[`Best streak`,r(C.bestStreak),`${r(C.perfects)} PERFECT hits`],[`Weekly Cup`,`${r(w.gold)}<small> gold</small>`,`${r(w.silver)} silver · ${r(w.bronze)} bronze`],[`Sky Trail`,s(T.best),`${r(T.finishes)} finishes`]].map(([e,t,n])=>`<div><dt>${e}</dt><dd>${t}</dd><small>${n}</small></div>`).join(``),O=[n.safari?`${i(`camera`,16)}${r(n.safari)} safari photos`:``,E.titan||E.festival||E.mega?`${i(`star`,16)}${r((E.titan||0)+(E.festival||0)+(E.mega||0))} keepsakes`:``,n.login?.best?`${i(`fire`,16)}${r(n.login.best)}-day login streak`:``,f&&n.coins!=null?`${i(`coin`,16)}${r(n.coins)} Coins · ${r(n.wildTracks)} Wild Tracks`:``,n.joined?`${i(`flag`,16)}Started ${new Date(n.joined).toLocaleDateString(`en-US`,{month:`long`,year:`numeric`})}`:``].filter(Boolean).map(e=>`<li>${e}</li>`).join(``);return`<div class="tc">
        <header class="tc-head">
            ${c?`<span class="tc-avatar">${c.headshot?`<img src="${e(c.headshot)}" alt="" width="150" height="150" />`:i(`paw`,30)}</span>
            <span class="tc-who"><b>${e(c.name||`Roblox player`)}</b>${c.username?`<small>@${e(c.username)}</small>`:``}</span>`:``}
            ${g}
        </header>
        <div class="tc-trainer">
            <span class="tc-lvl"><small>Trainer</small><b>${m.level}</b></span>
            <div class="tc-xp">
                <div class="tc-bar"><i style="width:${h}%"></i></div>
                <small>${m.need?`${r(m.into)} / ${r(m.need)} XP to level ${m.level+1}`:`Top trainer level`}</small>
                ${n.title||n.frame?`<span class="tc-looks">${n.title?`<span class="tc-title">${e(n.title)}</span>`:``}${n.frame?`<small>${e(n.frame)}</small>`:``}</span>`:``}
            </div>
        </div>
        <dl class="tc-nums">${D}</dl>
        ${S?`<section><h4>Team</h4><div class="tc-team">${S}</div></section>`:``}
        <section><h4>Islands</h4><ol class="tc-isles">${b}</ol></section>
        ${x?`<section><h4>By rarity</h4><div class="tc-rars">${x}</div></section>`:``}
        <section>
            <h4>Trophies <small>${r(_.points)} points</small></h4>
            ${v.length?`<ol class="tc-trophies">${v.slice(0,6).map(e=>u(t,e.trophy,e.when||0)).join(``)}</ol>`:`<p class="tc-none">No trophies yet.</p>`}
            <details class="tc-all"><summary>All ${r(_.total)} trophies</summary>
                ${y.map(n=>`<h5>${e(n.category.name)} <small>${n.have}/${n.list.length}</small></h5><ol class="tc-trophies">${n.list.map(e=>u(t,e,e.id in(_.earned||{})?_.earned[e.id]||0:null)).join(``)}</ol>`).join(``)}
            </details>
        </section>
        ${O?`<ul class="tc-extras">${O}</ul>`:``}
        ${d?`<p class="tc-at">From the game ${e(o(d,p))}</p>`:``}
    </div>`}function f(e,t=Date.now()){return e?[`Trainer ${e.trainer?.level||1}`,`${r(e.count)}/${r(e.total)} animals`,`${r(e.trophies?.count)} trophies`,e.playing?`Playing now`:e.lastPlayed?`played ${o(e.lastPlayed,t)}`:``].filter(Boolean).join(` · `):``}export{f as i,n,d as r,o as t};