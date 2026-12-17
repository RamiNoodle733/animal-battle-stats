import{n as e,r as t}from"./site.AU8QYs8U.js";var n={newFeatures:`Feature and game updates`,commentReplies:`Comment replies`,weeklyDigest:`Weekly digest`,tournamentUpdates:`Tournament updates`},r=e=>new Date(e).toLocaleString(void 0,{dateStyle:`medium`,timeStyle:`short`}),i=e=>Number(e||0).toLocaleString();function a(a,o){let s=o.private,c=s.emailConfigured&&s.verified&&s.topics.includes(`newFeatures`);a.className=`private-grid`,a.innerHTML=`<section>
        <b>${t(s.email||`No email on file`)}</b>
        ${s.email?`<button class="link-btn" type="button" data-copy>Copy</button>`:``}
        <small>${s.verified?`Verified · `:``}${t(s.status)}${s.unsubscribedAt?` · ${r(s.unsubscribedAt)}`:``}</small>
        <small>${s.topics.length?`Selected topics · ${s.topics.map(e=>n[e]).join(`, `)}`:`No notification topics enabled`}</small>
        ${c?`<details><summary>Write a game update</summary><form>
            <label>Subject<input class="field" required name="subject" maxlength="120" /></label>
            <label>Message<textarea class="field" required name="message" maxlength="3000" rows="6"></textarea></label>
            <small>Only this player will receive it. We add preference and unsubscribe links. One attempt per player per UTC day.</small>
            <button type="submit" class="btn btn-gold btn-sm">Review and send</button>
            <output role="status"></output>
        </form></details>`:``}
    </section>
    <section><b>Account</b>
        <small>ID · ${t(o.id)}</small>
        <small>Linked accounts · ${t(s.linked.join(`, `)||`None`)}${s.needsPublicName?` · Name pending`:``}</small>
        <small>${i(s.xp)} XP · ${i(s.lifetimeXp)} lifetime XP · ${i(s.bp)} BP · Prestige ${i(s.prestige)}</small>
        <small>Best streaks · ${i(s.bestCalls)} correct calls · ${i(s.bestDays)} days</small>
    </section>
    <section><b>${t(s.located?.place||`Location unavailable`)}</b>
        ${s.located?`<small>Approximate · last recorded ${r(s.located.at)}</small>`:``}
        <h3 class="sub-h">Recent events</h3>
        <ol>${s.recent.map(e=>`<li>${t([e.type.replaceAll(`_`,` `),e.page].filter(Boolean).join(` · `))}
            <small>${t([r(e.at),e.place,e.device].filter(Boolean).join(` · `))}</small></li>`).join(``)||`<li>No activity recorded under this name yet.</li>`}</ol>
    </section>`,a.querySelector(`[data-copy]`)?.addEventListener(`click`,async e=>{let t=e.currentTarget;try{await navigator.clipboard.writeText(s.email),t.textContent=`Copied`}catch{t.textContent=`Select the address to copy`}}),a.querySelector(`form`)?.addEventListener(`submit`,async t=>{t.preventDefault();let n=t.currentTarget,r=n.querySelector(`button`);if(r.disabled)return;let i=n.elements.subject.value.trim(),a=n.elements.message.value.trim();if(!i||!a){n.querySelector(`output`).textContent=`Add a subject and a message.`;return}if(!window.confirm(`Send this game update to ${o.username} (${s.email})?\n\n${i}\n\n${a}\n\nPreference and unsubscribe links will be included.`))return;r.disabled=!0;let c=await e(`admin`,{method:`POST`,body:{op:`send-update`,userId:o.id,username:o.username,confirm:!0,subject:i,message:a}});n.querySelector(`output`).textContent=c.ok?`Accepted by the email provider. Delivery unconfirmed.`:c.body.error||`No confirmation. Check delivery before retrying.`,c.ok?n.reset():r.disabled=!1})}export{a as showOwnerDetails};