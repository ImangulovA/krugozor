<script>
  // «Кругозор» — four puzzles per day. Engines: pairs | groups | input | reveal.
  // State is one blob { open, ps:[{hearts, ok, tries, done, gaveUp}] } handed to onprogress; finish when all 4 are done.
  import {
    HEARTS, WIN_ORBS, itemCount, orbsFor, correctCount, freshState, matches, maskHint
  } from './logic.js';
  import { base } from '$app/paths';

  let { puzzle, dayIdx, saved = null, onstart, onprogress, onfinish, review = false } = $props();

  const COLORS = ['#f59e0b', '#10b981', '#3b82f6', '#a855f7'];
  const P = puzzle.puzzles;

  let st = $state(
    saved && Array.isArray(saved.ps) && saved.ps.length === P.length
      ? saved
      : { open: null, ps: P.map(() => freshState()) }
  );
  if (review) st.open = null;

  let started = !!saved;
  let finished = review;
  let sel = $state(null); // pairs: { side: 'l'|'r', i }
  let flash = $state(null); // { key, kind:'bad'|'good' } short feedback
  let drafts = $state({}); // input text per item
  let confirmGiveUp = $state(false);

  // reveal: how much of the picture is visible. Level 0 = first look, each miss on the item opens it wider.
  const ZOOM = [3.2, 2, 1.35];
  const PIX = [10, 20, 40]; // pixel mode: picture width in blocks
  const lvl = (s, i) => (s.ok[i] || s.done ? 3 : Math.min(s.tries[i] || 0, 2));
  const imgUrl = (src) => `${base}/${src}`;
  const focusOf = (it) => (it.focus ? `${it.focus[0] * 100}% ${it.focus[1] * 100}%` : '50% 40%');

  /** Svelte action: draws the image on a canvas at low resolution (blocks wide); blocks = 0 → full picture. */
  function pixelate(node, params) {
    let img;
    function draw({ src, blocks }) {
      img = new Image();
      img.onload = () => {
        const ctx = node.getContext('2d');
        const w = blocks || img.width;
        const h = Math.max(1, Math.round((img.height * w) / img.width));
        node.width = w;
        node.height = h;
        ctx.imageSmoothingEnabled = true;
        ctx.drawImage(img, 0, 0, w, h);
      };
      img.src = src;
    }
    draw(params);
    return { update: draw };
  }

  const orbsOf = (k) => orbsFor(correctCount(st.ps[k]), itemCount(P[k]));
  const totalOrbs = $derived(st.ps.reduce((s, _, k) => s + orbsOf(k), 0));

  function touch() {
    if (!started) {
      started = true;
      onstart?.();
    }
  }

  function save() {
    if (review) return;
    onprogress?.($state.snapshot(st));
    if (!finished && st.ps.every((s) => s.done)) {
      finished = true;
      const per = st.ps.map((_, k) => orbsOf(k));
      const orbs = per.reduce((a, b) => a + b, 0);
      onfinish?.({ orbs, per, won: orbs >= WIN_ORBS, mistakes: st.ps.reduce((a, s) => a + (HEARTS - s.hearts), 0) });
    }
  }

  function settle(k) {
    const s = st.ps[k];
    if (s.hearts <= 0 || Object.values(s.ok).filter((v) => v === true).length === itemCount(P[k])) s.done = true;
    if (P[k].engine === 'groups' && Object.keys(s.ok).length === P[k].cards.length) s.done = true;
  }

  function miss(k, key) {
    const s = st.ps[k];
    s.hearts -= 1;
    flash = { key, kind: 'bad' };
    setTimeout(() => (flash = null), 500);
  }

  function open(k) {
    st.open = k;
    sel = null;
    confirmGiveUp = false;
    if (!review) onprogress?.($state.snapshot(st));
  }

  // --- pairs ---------------------------------------------------------------
  function pick(k, side, i) {
    const s = st.ps[k];
    if (s.done || s.ok[i]) return;
    touch();
    if (!sel || sel.side === side) {
      sel = { side, i };
      return;
    }
    const li = side === 'l' ? i : sel.i;
    const ri = side === 'r' ? i : sel.i;
    if (li === ri) {
      s.ok[li] = true;
      flash = { key: 'p' + li, kind: 'good' };
      setTimeout(() => (flash = null), 400);
    } else {
      miss(k, 'p' + li + '-' + ri);
    }
    sel = null;
    settle(k);
    save();
  }

  // --- groups --------------------------------------------------------------
  function sort(k, ci, g) {
    const s = st.ps[k];
    if (s.done || ci in s.ok) return;
    touch();
    const right = P[k].cards[ci].g === g;
    s.ok[ci] = right;
    if (!right) miss(k, 'c' + ci);
    settle(k);
    save();
  }

  // --- input / reveal ------------------------------------------------------
  function submit(k, i) {
    const s = st.ps[k];
    const key = k + ':' + i;
    const guess = (drafts[key] || '').trim();
    if (s.done || s.ok[i] || !guess) return;
    touch();
    if (matches(guess, P[k].items[i].a)) {
      s.ok[i] = true;
    } else {
      s.tries[i] = (s.tries[i] || 0) + 1;
      miss(k, 'i' + i);
    }
    drafts[key] = '';
    settle(k);
    save();
  }

  function giveUp(k) {
    if (!confirmGiveUp) {
      confirmGiveUp = true;
      return;
    }
    touch();
    st.ps[k].gaveUp = true;
    st.ps[k].done = true;
    confirmGiveUp = false;
    save();
  }

  const statusText = (k) => {
    const s = st.ps[k];
    if (!s.done) return Object.keys(s.ok).length || s.hearts < HEARTS ? 'в процессе' : '';
    if (s.gaveUp) return 'ответы открыты';
    if (s.hearts <= 0) return 'сердца кончились';
    return 'готово';
  };
</script>

{#snippet orbRow(k, size = 18)}
  <span class="orbs" style="--c:{COLORS[k]}; --s:{size}px">
    {#each [0, 1, 2] as j}<span class="orb" class:full={j < orbsOf(k)}></span>{/each}
  </span>
{/snippet}

{#snippet hearts(k)}
  <span class="hearts" style="--c:{COLORS[k]}">
    {#each [0, 1, 2] as j}<span class:lost={j >= st.ps[k].hearts}>♥</span>{/each}
  </span>
{/snippet}

<div class="kg">
  <div class="daybar">
    <div class="dayorbs">
      {#each P as _, k}{@render orbRow(k, 14)}{/each}
    </div>
    <div class="daycount" class:win={totalOrbs >= WIN_ORBS}>
      {#if totalOrbs >= WIN_ORBS}🏆 {totalOrbs}/12 — день взят!{:else}{totalOrbs}/12 · до победы {WIN_ORBS - totalOrbs}{/if}
    </div>
  </div>

  {#if st.open === null}
    <div class="list">
      {#each P as p, k}
        <button class="pcard" style="--c:{COLORS[k]}" onclick={() => open(k)}>
          <div class="ptop">
            <span class="ptitle">{p.title}</span>
            <span class="pmeta">{@render orbRow(k)}{@render hearts(k)}</span>
          </div>
          <div class="pprompt">{p.prompt}</div>
          <div class="pfoot"><span class="sect">{p.section}</span><span class="stat">{statusText(k)}</span></div>
        </button>
      {/each}
    </div>
    {#if review}<p class="hint">Нажмите на викторину, чтобы посмотреть ответы.</p>{/if}
  {:else}
    {@const k = st.open}
    {@const p = P[k]}
    {@const s = st.ps[k]}
    <div class="puzzle" style="--c:{COLORS[k]}">
      <button class="back" onclick={() => open(null)}>← Все викторины</button>
      <div class="phead">
        <div>
          <h2>{p.title}</h2>
          <p class="pprompt">{p.prompt}</p>
        </div>
        <div class="pmeta col">{@render orbRow(k, 22)}{@render hearts(k)}</div>
      </div>

      {#if p.engine === 'pairs'}
        {@const solved = p.lorder.filter((i) => s.ok[i])}
        {#if solved.length}
          <div class="matched">
            {#each solved as i}
              <div class="mrow" class:pop={flash?.key === 'p' + i}><span>{p.left[i]}</span><span class="arr">→</span><span>{p.right[i]}</span></div>
            {/each}
          </div>
        {/if}
        {#if s.done}
          {#each p.lorder.filter((i) => !s.ok[i]) as i}
            <div class="mrow missed"><span>{p.left[i]}</span><span class="arr">→</span><span>{p.right[i]}</span></div>
          {/each}
        {:else}
          <div class="cols" class:shake={flash?.kind === 'bad'}>
            <div class="col">
              {#each p.lorder.filter((i) => !s.ok[i]) as i}
                <button class="chip" class:sel={sel?.side === 'l' && sel.i === i} onclick={() => pick(k, 'l', i)}>{p.left[i]}</button>
              {/each}
            </div>
            <div class="col">
              {#each p.rorder.filter((i) => !s.ok[i]) as i}
                <button class="chip" class:sel={sel?.side === 'r' && sel.i === i} onclick={() => pick(k, 'r', i)}>{p.right[i]}</button>
              {/each}
            </div>
          </div>
        {/if}
      {:else if p.engine === 'groups'}
        <div class="cards">
          {#each p.cards as c, ci}
            {@const res = s.ok[ci]}
            <div class="gcard" class:good={res === true} class:bad={res === false} class:shake={flash?.key === 'c' + ci}>
              <span class="gtext">{c.t}</span>
              {#if ci in s.ok || s.done}
                <span class="glabel">{p.labels[c.g]}</span>
              {:else}
                <span class="gbtns">
                  {#each p.labels as lab, g}<button class="chip small" onclick={() => sort(k, ci, g)}>{lab}</button>{/each}
                </span>
              {/if}
            </div>
          {/each}
        </div>
      {:else}
        <div class="inputs">
          {#each p.items as it, i}
            {@const key = k + ':' + i}
            <div class="irow" class:good={s.ok[i]} class:shake={flash?.key === 'i' + i}>
              {#if p.engine === 'reveal'}
                {#if it.img}
                  {@const L = lvl(s, i)}
                  <div class="rimg" class:open={L === 3}>
                    {#if p.mode === 'pixel'}
                      <canvas use:pixelate={{ src: imgUrl(it.img), blocks: L === 3 ? 0 : PIX[L] }} aria-label="картинка {i + 1}"></canvas>
                    {:else}
                      <img src={imgUrl(it.img)} alt="картинка {i + 1}" loading="lazy" draggable="false"
                        class:contain={p.mode === 'full'}
                        style:transform-origin={focusOf(it)}
                        style:object-position={L === 3 ? '50% 50%' : focusOf(it)}
                        style:transform={p.mode === 'full' || L === 3 ? 'none' : `scale(${ZOOM[L]})`} />
                    {/if}
                  </div>
                  {#if L === 3 && it.credit}
                    <small class="credit">{#if it.link}<a href={it.link} target="_blank" rel="noopener">{it.credit}</a>{:else}{it.credit}{/if}</small>
                  {/if}
                {:else}
                  <div class="imgph" aria-hidden="true"><span>🖼</span><small>картинки пока нет</small></div>
                {/if}
              {/if}
              <div class="iq">{it.q}</div>
              {#if s.ok[i]}
                <div class="ians good">✓ {it.a}</div>
              {:else if s.done}
                <div class="ians missed">{it.a}</div>
              {:else}
                {#if p.engine === 'reveal' && s.tries[i]}<div class="mask">{maskHint(it.a, s.tries[i])}</div>{/if}
                <form class="iform" onsubmit={(e) => { e.preventDefault(); submit(k, i); }}>
                  <input bind:value={drafts[key]} placeholder="Ваш ответ" autocomplete="off" />
                  <button class="chip small" type="submit">OK</button>
                </form>
              {/if}
            </div>
          {/each}
        </div>
      {/if}

      {#if s.done}
        <div class="result">
          <b>{orbsOf(k)} из 3 орбов.</b>
          {#if p.note}<span class="note">{p.note}</span>{/if}
        </div>
      {:else if !review}
        <button class="giveup" onclick={() => giveUp(k)}>{confirmGiveUp ? 'Точно? Нажмите ещё раз' : 'Сдаться и показать ответы'}</button>
      {/if}
    </div>
  {/if}
</div>

<style>
  .kg { display: flex; flex-direction: column; gap: 14px; }
  .daybar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; }
  .dayorbs { display: flex; gap: 10px; }
  .daycount { font-family: var(--mono); font-size: 14px; color: var(--muted); }
  .daycount.win { color: var(--ink); font-weight: 700; }

  .orbs { display: inline-flex; gap: 4px; }
  .orb { width: var(--s); height: var(--s); border-radius: 50%; border: 2px solid var(--c); display: inline-block; }
  .orb.full { background: var(--c); }
  .hearts { color: var(--c); letter-spacing: 2px; font-size: 16px; }
  .hearts .lost { opacity: 0.2; }

  .list { display: flex; flex-direction: column; gap: 12px; }
  .pcard {
    text-align: left; font: inherit; color: var(--ink); background: var(--surface-2);
    border: var(--border); border-top: 6px solid var(--c); box-shadow: var(--shadow);
    padding: 12px 14px; cursor: pointer; display: flex; flex-direction: column; gap: 6px;
  }
  .pcard:hover { transform: translate(-1px, -1px); }
  .ptop { display: flex; justify-content: space-between; gap: 10px; align-items: center; flex-wrap: wrap; }
  .ptitle { font-weight: 800; font-size: 18px; }
  .pmeta { display: inline-flex; gap: 10px; align-items: center; }
  .pmeta.col { flex-direction: column; align-items: flex-end; gap: 4px; }
  .pprompt { margin: 0; color: var(--ink); font-size: 15px; line-height: 1.4; }
  .pfoot { display: flex; justify-content: space-between; font-size: 12px; color: var(--muted); font-family: var(--mono); }

  .puzzle { border-top: 6px solid var(--c); padding-top: 10px; display: flex; flex-direction: column; gap: 12px; }
  .back { align-self: flex-start; background: none; border: none; color: var(--muted); font: inherit; cursor: pointer; padding: 0; }
  .phead { display: flex; justify-content: space-between; gap: 12px; }
  .phead h2 { margin: 0 0 4px; font-size: 22px; }

  .chip {
    font: inherit; font-size: 15px; color: var(--ink); background: var(--surface-2); border: var(--border);
    padding: 8px 10px; cursor: pointer; text-align: left; box-shadow: 2px 2px 0 currentColor;
  }
  .chip.small { padding: 4px 8px; font-size: 13px; }
  .chip.sel { background: var(--c); color: #111; }
  .cols { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
  .col { display: flex; flex-direction: column; gap: 8px; }
  .matched { display: flex; flex-direction: column; gap: 6px; }
  .mrow { display: flex; gap: 8px; align-items: center; padding: 6px 10px; border: var(--border); background: color-mix(in srgb, var(--c) 30%, transparent); }
  .mrow.missed { background: transparent; border-style: dashed; color: var(--muted); }
  .mrow .arr { color: var(--muted); }
  .pop { animation: pop 0.3s; }

  .cards { display: flex; flex-direction: column; gap: 8px; }
  .gcard { display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; padding: 8px 10px; border: var(--border); }
  .gcard.good { background: color-mix(in srgb, var(--good) 25%, transparent); }
  .gcard.bad { background: color-mix(in srgb, var(--bad) 20%, transparent); }
  .gtext { font-weight: 600; }
  .gbtns { display: inline-flex; gap: 6px; flex-wrap: wrap; }
  .glabel { font-size: 13px; color: var(--muted); font-family: var(--mono); }

  .inputs { display: flex; flex-direction: column; gap: 10px; }
  .irow { border: var(--border); padding: 10px; display: flex; flex-direction: column; gap: 6px; }
  .irow.good { background: color-mix(in srgb, var(--good) 20%, transparent); }
  .iq { font-weight: 600; }
  .iform { display: flex; gap: 6px; }
  .iform input { flex: 1; min-width: 0; font: inherit; padding: 6px 8px; border: var(--border); background: var(--surface); color: var(--ink); }
  .ians.good { color: var(--good); font-weight: 700; }
  .ians.missed { color: var(--muted); font-style: italic; }
  .mask { font-family: var(--mono); letter-spacing: 1px; color: var(--muted); }
  .imgph {
    height: 120px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px;
    background: repeating-linear-gradient(45deg, var(--surface-2), var(--surface-2) 10px, color-mix(in srgb, var(--c) 15%, transparent) 10px, color-mix(in srgb, var(--c) 15%, transparent) 20px);
    border: 2px dashed var(--c); color: var(--muted); text-align: center; padding: 0 8px;
  }
  .imgph span { font-size: 28px; }
  .rimg { height: 220px; overflow: hidden; border: var(--border); background: #fff; position: relative; }
  .rimg img, .rimg canvas { width: 100%; height: 100%; display: block; object-fit: cover; transition: transform 0.5s ease; user-select: none; }
  .rimg canvas { object-fit: contain; image-rendering: pixelated; background: var(--surface-2); }
  .rimg img.contain, .rimg.open img { object-fit: contain; }
  .credit { font-size: 11px; color: var(--muted); }
  .credit a { color: inherit; }

  .result { padding: 10px; border: var(--border); background: color-mix(in srgb, var(--c) 15%, transparent); display: flex; flex-direction: column; gap: 4px; }
  .note { color: var(--muted); font-size: 14px; }
  .giveup { align-self: flex-start; background: none; border: none; color: var(--muted); text-decoration: underline; font: inherit; font-size: 14px; cursor: pointer; padding: 0; }
  .hint { color: var(--muted); font-size: 14px; margin: 0; }

  .shake { animation: shake 0.4s; }
  @keyframes shake { 25% { transform: translateX(-4px); } 75% { transform: translateX(4px); } }
  @keyframes pop { 50% { transform: scale(1.03); } }
  @media (max-width: 520px) { .cols { gap: 6px; } .chip { font-size: 14px; padding: 6px 8px; } }
</style>
