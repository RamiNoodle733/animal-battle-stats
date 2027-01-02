import{n as e}from"./rolldown-runtime.hePW80VL.js";import{n as t}from"./analytics.MeV8Pe9G.js";import{i as n,n as r,t as i}from"./prize.Dy4kJJTP.js";import{k as a}from"./site.DpLm4qQg.js";import{t as o}from"./animal-search.DAMYfNei.js";import{t as s}from"./ja-board.DaZN-BFE.js";/* empty css                */import{t as c}from"./ja.Bfd3jsS8.js";import{t as l}from"./ar.BT1sUdVd.js";var u=e({open:()=>_,ranking:()=>y,records:()=>x}),d=document.documentElement.lang,f=d===`ar`?l:c,p=(e,t)=>f[e].replace(/\{(\w+)\}/g,(e,n)=>t[n]),m=e=>d===`ar`?`<bdi dir="rtl">`+e+` `+f.miles+`</bdi>`:e+f.miles,h=e=>e.displayName||e.username,g=(e,t)=>a(e&&d===`ja`?t:{},`<bdi>${o(e||f.Player)}</bdi>`);function _(e,t){let n=document.createElement(`dialog`);n.className=`ja-join ja-records`,n.setAttribute(`aria-labelledby`,`ja-record-title`),n.innerHTML=`<h2 id="ja-record-title">${e}</h2>${t}`;let r=document.querySelector(`[data-join-here]`).content.querySelector(`[data-close]`).cloneNode(!0);return n.querySelector(`h2`).after(r),r.addEventListener(`click`,()=>n.close()),n.addEventListener(`click`,e=>{if(e.target!==n)return;let{left:t,top:r,right:i,bottom:a}=n.getBoundingClientRect();(e.clientX<t||e.clientX>i||e.clientY<r||e.clientY>a)&&n.close()}),n.addEventListener(`close`,()=>n.remove(),{once:!0}),document.body.append(n),n.showModal(),n}function v({top:e,place:t}){let r=window.ABS_USER,i=(e,t)=>`<li${e.mine?` aria-current="true"`:``}>
        <span>${n(t,p(`Place {n}`,{n:t}))}</span>${g(e.name,e.mine?r:e)}<b>${m(e.points)}</b></li>`,a=e.some(e=>e.mine)?``:i({name:h(r),points:r.economy.rare.game.points,mine:!0},t);return`<ol class="ja-places">${e.map((e,t)=>i(e,t+1)).join(``)}${a}</ol>`}async function y(){let e=await s();!e||document.querySelector(`.ja-records[open]`)||(_(f[`Today’s ranking`],v(e)),t(d+`_rank_open`))}function b(e){if(!e?.played)return`<p>${f[`Finish today’s seven questions to see your records here.`]}</p>`;let t=(e,t)=>`<div><dt>${f[e]}</dt><dd>${t}</dd></div>`;return`<dl>
        ${t(`Streak`,p(`{n} days`,{n:e.streak}))}
        ${t(`Runs`,p(`{n} runs`,{n:e.played}))}
        ${t(`Personal best`,m(e.top))}
        ${t(`Average`,m(e.average))}
        ${e.rarest?t(`Rarest animal`,o(e.rarest[0])+` `+m(e.rarest[1])):``}
    </dl>`}function x(){if(document.querySelector(`.ja-records[open]`))return;let e=window.ABS_USER,{level:n,prestige:a,xp:o,xpToNext:c,battlePoints:l,economy:u}=e,m=c?Math.min(100,o/c*100):100,y=_(f[`My records`],`
        <div class="ja-level">
            <b ${r(n,a,p)}>${n}</b>
            <div><strong>${g(h(e),e)}</strong>
                <div class="ja-xp"><i style="width:${m}%"></i></div>
                <small>${o}${c?` / `+c:``} XP</small>
            </div>
        </div>
        <p class="ja-bp"><img src="${i.coin.small}" width="26" height="26" alt="">${f.BattlePoints} <b>${l}</b></p>
        <h3>${f[`Never Heard Of It`]}</h3>${b(u?.rare)}
        <a href="/profile">${f[`Profile (English)`]}</a>`);t(d+`_me_open`),s()?.then(e=>{e&&y.open&&y.querySelector(`a`).insertAdjacentHTML(`beforebegin`,`<h3>${f[`Today’s ranking`]}</h3>${v(e)}`)})}export{_ as n,u as t};