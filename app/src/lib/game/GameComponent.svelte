<script>
  // «Кругозор» — four puzzles per day. Engines: pairs | groups | input | reveal.
  // State is one blob { open, ps:[{hearts, ok, tries, done, gaveUp}] } handed to onprogress; finish when all 4 are done.
  import {
    HEARTS, WIN_ORBS, itemCount, orbsFor, thresholds, correctCount, freshState, matches, maskHint, norm
  } from './logic.js';
  import { base } from '$app/paths';
  import { tick } from 'svelte';

  let { puzzle, dayIdx, saved = null, onstart, onprogress, onfinish, review = false } = $props();

  const COLORS = ['#f59e0b', '#10b981', '#3b82f6', '#a855f7'];
  const P = puzzle.puzzles;

  let st = $state(
    saved && Array.isArray(saved.ps) && saved.ps.length === P.length
      ? saved
      : { open: null, ps: P.map(() => freshState()) }
  );
  // review (day finished): keep a puzzle open only if it is still being played for fun
  if (review && !(st.open !== null && st.ps[st.open]?.free && !st.ps[st.open].freeEnd)) st.open = null;
  // older saves have no marks/guesses
  for (const s of st.ps) {
    s.marks ??= {};
    s.guesses ??= {};
  }

  let started = !!saved;
  let finished = review;
  let sel = $state(null); // pairs: { side: 'l'|'r', i }
  let flash = $state(null); // { key, kind:'bad'|'good' } short feedback
  let drafts = $state({}); // input text per item
  let confirmGiveUp = $state(false);
  let dup = $state(null); // key of an item whose repeated guess was ignored

  // A puzzle is playable until done. When the hearts run out it silently switches to free mode:
  // the score (s.scored) is frozen, answers are not shown, play goes on with ✓/✗ instead of orbs and hearts.
  const playable = (s) => !s.done || (s.free && !s.freeEnd);
  const showAns = (s) => s.done && !playable(s);

  // reveal: how much of the picture is visible. Level 0 = first look, each miss on the item opens it wider.
  const ZOOM = [2.4, 1.7, 1.25]; // fallback CSS zoom for items without pre-cut frames (it.crops); it.zoom overrides
  const PIX = [10, 20, 40]; // pixel mode: picture width in blocks
  const lvl = (s, i) => (s.ok[i] || showAns(s) ? 3 : Math.min(s.tries[i] || 0, 2));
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

  const scoredOf = (s) => s.scored ?? correctCount(s);
  const orbsOf = (k) => orbsFor(scoredOf(st.ps[k]), itemCount(P[k]));
  /** Correct answers still needed for the next orb in quiz k (0 once all 3 are earned). */
  const toNextOrb = (k) => {
    const c = scoredOf(st.ps[k]);
    const next = thresholds(itemCount(P[k])).find((t) => t > c);
    return next ? next - c : 0;
  };

  /** Orb fill as [filled, parts] for each of the 3 orbs: the next orb shows halves/thirds/fifths of progress. */
  function orbParts(k) {
    const c = scoredOf(st.ps[k]);
    const t = thresholds(itemCount(P[k]));
    let partial = false;
    return t.map((tj, j) => {
      const prev = j ? t[j - 1] : 0;
      if (c >= tj) return [1, 1];
      if (partial) return [0, 1];
      partial = true;
      return [c - prev, tj - prev];
    });
  }

  /** Progress shown next to a correct answer that brought the count to c: the orb being filled, [f, d, done]. */
  function badgeParts(k, c) {
    const t = thresholds(itemCount(P[k]));
    const j = t.findIndex((tj) => tj >= c);
    if (j < 0) return [1, 1, true];
    if (c === t[j]) return [1, 1, true];
    const prev = j ? t[j - 1] : 0;
    return [c - prev, t[j] - prev, false];
  }

  /** SVG wedge from 12 o'clock, clockwise, for fraction fr of a circle of radius r. */
  function wedge(fr, r = 0.8) {
    const a = fr * 2 * Math.PI;
    const x = (r * Math.sin(a)).toFixed(4), y = (-r * Math.cos(a)).toFixed(4);
    return `M0 0 L0 ${-r} A${r} ${r} 0 ${fr > 0.5 ? 1 : 0} 1 ${x} ${y} Z`;
  }
  const spokes = (d) => Array.from({ length: d }, (_, i) => {
    const a = (i / d) * 2 * Math.PI;
    return [(0.8 * Math.sin(a)).toFixed(4), (-0.8 * Math.cos(a)).toFixed(4)];
  });
  const totalOrbs = $derived(st.ps.reduce((s, _, k) => s + orbsOf(k), 0));

  function touch() {
    if (!started) {
      started = true;
      onstart?.();
    }
  }

  function save() {
    if (review) {
      onprogress?.($state.snapshot(st)); // only free play can change state in review
      return;
    }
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
    if (s.free) {
      const n = itemCount(P[k]);
      const all = P[k].engine === 'groups' ? Object.keys(s.ok).length === n : correctCount(s) === n;
      if (all) s.freeEnd = true;
      return;
    }
    if (s.hearts <= 0) {
      s.done = true;
      s.scored = correctCount(s);
      s.free = true;
      return;
    }
    if (Object.values(s.ok).filter((v) => v === true).length === itemCount(P[k])) s.done = true;
    if (P[k].engine === 'groups' && Object.keys(s.ok).length === P[k].cards.length) s.done = true;
  }

  /** Records a correct answer's mark: count after it (for the orb badge) or a free-play tag. */
  function hit(k, key) {
    const s = st.ps[k];
    s.marks[key] = s.free ? { free: true, good: true } : { c: correctCount(s) };
  }

  function miss(k, key) {
    const s = st.ps[k];
    if (s.free) {
      s.marks[key] = { free: true };
    } else {
      s.hearts -= 1;
      s.marks[key] = { lost: HEARTS - s.hearts };
    }
    flash = { key, kind: 'bad' };
    setTimeout(() => (flash = null), 500);
  }

  function open(k) {
    st.open = k;
    sel = null;
    confirmGiveUp = false;
    if (!review) onprogress?.($state.snapshot(st));
  }

  // Switch quiz (or back to the list) and, if the player had scrolled down, bring the day bar back into view.
  let rootEl;
  async function go(k) {
    open(k);
    await tick();
    const top = rootEl?.getBoundingClientRect().top ?? 0;
    if (top < 0) window.scrollTo({ top: window.scrollY + top - 8 });
  }

  // --- pairs ---------------------------------------------------------------
  function pick(k, side, i) {
    const s = st.ps[k];
    if (!playable(s) || s.ok[i]) return;
    touch();
    if (!sel || sel.side === side) {
      sel = { side, i };
      return;
    }
    const li = side === 'l' ? i : sel.i;
    const ri = side === 'r' ? i : sel.i;
    if (('x' + li + '-' + ri) in s.marks) return; // this pair was already tried
    if (li === ri) {
      s.ok[li] = true;
      hit(k, 'p' + li);
      flash = { key: 'p' + li, kind: 'good' };
      setTimeout(() => (flash = null), 400);
    } else {
      miss(k, 'x' + li + '-' + ri);
    }
    sel = null;
    settle(k);
    save();
  }

  // --- groups --------------------------------------------------------------
  function sort(k, ci, g) {
    const s = st.ps[k];
    if (!playable(s) || ci in s.ok) return;
    touch();
    const right = P[k].cards[ci].g === g;
    s.ok[ci] = right;
    if (right) hit(k, 'c' + ci);
    else miss(k, 'c' + ci);
    settle(k);
    save();
  }

  // --- input / reveal ------------------------------------------------------
  function submit(k, i) {
    const s = st.ps[k];
    const key = k + ':' + i;
    const guess = (drafts[key] || '').trim();
    if (!playable(s) || s.ok[i] || !guess) return;
    const tried = s.guesses[i] || [];
    if (tried.some((t) => norm(t.g) === norm(guess))) {
      dup = key;
      setTimeout(() => (dup = null), 1500);
      return;
    }
    touch();
    const it = P[k].items[i];
    if ([it.a, ...(it.alt || [])].some((x) => matches(guess, x))) {
      s.ok[i] = true;
      hit(k, 'i' + i);
    } else {
      s.tries[i] = (s.tries[i] || 0) + 1;
      miss(k, 'i' + i);
      s.guesses[i] = [...tried, { g: guess, ...s.marks['i' + i] }];
      delete s.marks['i' + i];
    }
    drafts[key] = '';
    settle(k);
    save();
  }

  function giveUp(k) {
    if (st.ps[k].free) {
      st.ps[k].freeEnd = true;
      save();
      return;
    }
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
    if (s.free && !s.freeEnd) return 'на интерес';
    if (s.gaveUp) return 'ответы открыты';
    if (s.hearts <= 0) return 'сердца кончились';
    return 'готово';
  };
</script>

{#snippet orb(f, d, size, ring = false)}
  <svg class="orbsvg" class:ring width={size} height={size} viewBox="-1 -1 2 2" aria-hidden="true">
    <circle r="0.8" fill={f >= d ? 'var(--c)' : 'none'} stroke="var(--c)" stroke-width="0.2" />
    {#if f > 0 && f < d}<path d={wedge(f / d)} fill="var(--c)" />{/if}
    {#if d > 1 && f < d}
      {#each spokes(d) as [x, y]}<line x1="0" y1="0" x2={x} y2={y} stroke="var(--c)" stroke-width="0.07" opacity="0.55" />{/each}
    {/if}
  </svg>
{/snippet}

{#snippet orbRow(k, size = 18)}
  <span class="orbs" style="--c:{COLORS[k]}" aria-label="орбов: {orbsOf(k)} из 3">
    {#each orbParts(k) as [f, d]}{@render orb(f, d, size)}{/each}
  </span>
{/snippet}

{#snippet badge(m, k)}
  {#if m?.free}
    <span class="badge free" class:ok={m.good} title="не в зачёт">{m.good ? '✓' : '✗'}</span>
  {:else if m?.lost}
    <span class="badge bad" title="потеряно сердец: {m.lost}">{'💔'.repeat(m.lost)}</span>
  {:else if m?.c}
    {@const [f, d, full] = badgeParts(k, m.c)}
    <span class="badge good" class:won={full} title="{m.c} правильных">{@render orb(f, d, 18)}{#if full}<b>+1</b>{/if}</span>
  {/if}
{/snippet}

{#snippet hearts(k)}
  <span class="hearts" style="--c:{COLORS[k]}">
    {#each [0, 1, 2] as j}<span class:lost={j >= st.ps[k].hearts}>♥</span>{/each}
  </span>
{/snippet}

<div class="kg" bind:this={rootEl}>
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
        <button class="pcard" style="--c:{COLORS[k]}" onclick={() => go(k)}>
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
    <nav class="tabs" aria-label="Викторины дня">
      <button class="tab all" onclick={() => go(null)}>← Все</button>
      {#each P as pj, j}
        <button class="tab" class:on={j === k} style="--c:{COLORS[j]}" title={pj.title} aria-label={pj.title}
          aria-current={j === k ? 'true' : undefined} onclick={() => go(j)}>{@render orbRow(j, 12)}</button>
      {/each}
    </nav>
    <div class="puzzle" style="--c:{COLORS[k]}">
      <div class="phead">
        <div>
          <h2>{p.title}</h2>
          <p class="pprompt">{p.prompt}</p>
        </div>
        <div class="pmeta col">{@render orbRow(k, 22)}{@render hearts(k)}</div>
      </div>
      {#if !s.done && !review && toNextOrb(k)}
        {@const left = toNextOrb(k)}
        <p class="tonext">До следующего орба: ещё {left} {left === 1 ? 'верный ответ' : left < 5 ? 'верных ответа' : 'верных ответов'}</p>
      {/if}

      {#if p.engine === 'pairs'}
        {#if showAns(s)}
          {#each p.lorder.filter((i) => !s.ok[i]) as i}
            <div class="mrow missed"><span>{p.left[i]}</span><span class="arr">→</span><span>{p.right[i]}</span></div>
          {/each}
        {:else}
          <div class="cols" class:shake={flash?.kind === 'bad'}>
            <div class="col">
              {#each p.lorder.filter((i) => !s.ok[i]) as i}
                {@const used = sel?.side === 'r' && ('x' + i + '-' + sel.i) in s.marks}
                <button class="chip" class:sel={sel?.side === 'l' && sel.i === i} class:used disabled={used} onclick={() => pick(k, 'l', i)}>{p.left[i]}</button>
              {/each}
            </div>
            <div class="col">
              {#each p.rorder.filter((i) => !s.ok[i]) as i}
                {@const used = sel?.side === 'l' && ('x' + sel.i + '-' + i) in s.marks}
                <button class="chip" class:sel={sel?.side === 'r' && sel.i === i} class:used disabled={used} onclick={() => pick(k, 'r', i)}>{p.right[i]}</button>
              {/each}
            </div>
          </div>
        {/if}
        {@const byTime = Object.keys(s.marks).filter((x) => x[0] === 'p').map((x) => +x.slice(1))}
        {@const solved = [...byTime, ...p.lorder.filter((i) => s.ok[i] && !byTime.includes(i))]}
        {#if solved.length}
          <div class="matched">
            {#each solved as i}
              <div class="mrow" class:pop={flash?.key === 'p' + i} class:isfree={s.marks['p' + i]?.free}><span>{p.left[i]}</span><span class="arr">→</span><span class="grow">{p.right[i]}</span>{@render badge(s.marks['p' + i], k)}</div>
            {/each}
          </div>
        {/if}
        {@const wrong = Object.keys(s.marks).filter((x) => x[0] === 'x').sort((a, b) => (s.marks[a].lost ?? 99) - (s.marks[b].lost ?? 99))}
        {#if wrong.length}
          <div class="tried">
            {#each wrong as x}
              {@const [li, ri] = x.slice(1).split('-').map(Number)}
              <div class="mrow wrong"><span>{p.left[li]}</span><span class="arr">✗</span><span class="grow">{p.right[ri]}</span>{@render badge(s.marks[x], k)}</div>
            {/each}
          </div>
        {/if}
      {:else if p.engine === 'groups'}
        {#if !showAns(s)}
          <div class="left">
            Осталось:
            {#each p.labels as lab, g}
              {@const n = p.cards.filter((c, ci) => c.g === g && !(ci in s.ok)).length}
              <span class="lcount"><b>{n}</b> {lab}</span>{#if g < p.labels.length - 1}<span class="sep">·</span>{/if}
            {/each}
          </div>
        {/if}
        <div class="cards">
          {#each [...p.cards.keys()].sort((a, b) => (a in s.ok) - (b in s.ok)) as ci (ci)}
            {@const c = p.cards[ci]}
            {@const res = s.ok[ci]}
            <div class="gcard" class:good={res === true} class:bad={res === false} class:shake={flash?.key === 'c' + ci}>
              <span class="gtext">{c.t}</span>
              {#if ci in s.ok || showAns(s)}
                <span class="glabel">{p.labels[c.g]}{#if ci in s.ok}{@render badge(s.marks['c' + ci], k)}{/if}</span>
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
          {#each [...p.items.keys()].sort((a, b) => !!s.ok[a] - !!s.ok[b]) as i (i)}
            {@const it = p.items[i]}
            {@const key = k + ':' + i}
            <div class="irow" class:good={s.ok[i]} class:shake={flash?.key === 'i' + i}>
              {#if p.engine === 'reveal'}
                {#if it.img}
                  {@const L = lvl(s, i)}
                  <div class="rimg" class:open={L === 3}>
                    {#if p.mode === 'pixel'}
                      <canvas use:pixelate={{ src: imgUrl(it.img), blocks: L === 3 ? 0 : PIX[L] }} aria-label="картинка {i + 1}"></canvas>
                    {:else}
                      {#if it.crops && p.mode !== 'full'}
                      <!-- pre-cut frames from the full-res original: sharp at any zoom -->
                      <img src={imgUrl(L === 3 ? it.img : it.img.replace(/\.jpg$/, `_z${L}.jpg`))} alt="картинка {i + 1}"
                        loading="lazy" draggable="false" style:object-position={L === 3 ? '50% 50%' : focusOf(it)} />
                    {:else}
                      <img src={imgUrl(it.img)} alt="картинка {i + 1}" loading="lazy" draggable="false"
                        class:contain={p.mode === 'full'}
                        style:transform-origin={focusOf(it)}
                        style:object-position={L === 3 ? '50% 50%' : focusOf(it)}
                        style:transform={p.mode === 'full' || L === 3 ? 'none' : `scale(${(it.zoom || ZOOM)[L]})`} />
                    {/if}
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
              {#each s.guesses[i] || [] as t}
                <div class="guess"><s>{t.g}</s>{@render badge(t, k)}</div>
              {/each}
              {#if s.ok[i]}
                <div class="ians good">✓ {it.a} {@render badge(s.marks['i' + i], k)}</div>
              {:else if showAns(s)}
                <div class="ians missed">{it.a}</div>
              {:else}
                {#if p.engine === 'reveal' && s.tries[i]}<div class="mask">{maskHint(it.a, s.tries[i])}</div>{/if}
                <form class="iform" onsubmit={(e) => { e.preventDefault(); submit(k, i); }}>
                  <input bind:value={drafts[key]} placeholder="Ваш ответ" autocomplete="off" />
                  <button class="chip small" type="submit">OK</button>
                </form>
                {#if dup === key}<small class="dupmsg">Этот ответ уже пробовали</small>{/if}
              {/if}
            </div>
          {/each}
        </div>
      {/if}

      {#if s.done}
        <div class="result">
          <b>{orbsOf(k)} из 3 орбов.</b>
          {#if s.free && !s.freeEnd}<span class="note">Сердца кончились, счёт записан. Можно доиграть на интерес — дальше не в зачёт.</span>{/if}
          {#if showAns(s) && p.note}<span class="note">{p.note}</span>{/if}
        </div>
      {/if}
      {#if s.free && !s.freeEnd}
        <button class="giveup" onclick={() => giveUp(k)}>Показать ответы</button>
      {:else if !s.done && !review}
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

  .orbs { display: inline-flex; gap: 4px; align-items: center; }
  .orbsvg { display: block; flex: none; }
  .badge { margin-left: auto; display: inline-flex; align-items: center; gap: 3px; font-size: 13px; white-space: nowrap; flex: none; }
  .badge.good.won b { color: var(--c); font-family: var(--mono); }
  .badge.free { color: var(--bad); font-weight: 800; font-size: 16px; }
  .badge.free.ok { color: var(--good); }
  .badge.bad { font-size: 13px; letter-spacing: 1px; }
  .grow { flex: 1; }
  .tried { display: flex; flex-direction: column; gap: 4px; }
  .mrow.isfree { background: color-mix(in srgb, var(--c) 12%, transparent); }
  .mrow.wrong { background: transparent; border-style: dashed; color: var(--muted); padding: 3px 10px; font-size: 14px; }
  .mrow.wrong span:not(.badge) { text-decoration: line-through; text-decoration-color: var(--bad); }
  .mrow.wrong .arr { text-decoration: none !important; color: var(--bad); }
  .chip.used { opacity: 0.35; text-decoration: line-through; cursor: not-allowed; box-shadow: none; }
  .left { font-family: var(--mono); font-size: 14px; color: var(--muted); display: flex; flex-wrap: wrap; gap: 6px; align-items: baseline; }
  .lcount b { color: var(--ink); font-size: 16px; }
  .guess { display: flex; align-items: center; gap: 8px; color: var(--muted); font-size: 14px; }
  .guess s { text-decoration-color: var(--bad); }
  .dupmsg { color: var(--muted); }
  .ians.good { display: flex; align-items: center; gap: 8px; }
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
  /* quiz tabs: stay at the top of the screen while scrolling a long quiz */
  .tabs {
    position: sticky; top: 0; z-index: 5; display: flex; gap: 6px;
    padding: 8px 0; margin-bottom: -6px; background: var(--surface);
  }
  .tab {
    flex: 1; min-width: 0; min-height: 40px; display: flex; align-items: center; justify-content: center;
    padding: 6px 4px; font: inherit; font-size: 14px; color: var(--ink); cursor: pointer;
    background: var(--surface-2); border: var(--border); border-top: 5px solid var(--c);
    box-shadow: 2px 2px 0 currentColor;
  }
  .tab.all { flex: none; padding: 6px 10px; border-top: var(--border); font-weight: 700; }
  .tab.on { background: color-mix(in srgb, var(--c) 35%, var(--surface-2)); box-shadow: none; transform: translate(2px, 2px); }
  @media (max-width: 360px) { .tab .orbs { gap: 2px; } .tab :global(.orbsvg) { width: 10px; height: 10px; } }
  .phead { display: flex; justify-content: space-between; gap: 12px; }
  .phead h2 { margin: 0 0 4px; font-size: 22px; }
  /* long one-word titles ("Достопримечательность по кусочку") must wrap, not push orbs off a phone screen */
  .phead > div:first-child { min-width: 0; }
  .phead h2, .ptitle { overflow-wrap: break-word; hyphens: auto; }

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
  .glabel { font-size: 13px; color: var(--muted); font-family: var(--mono); display: inline-flex; align-items: center; gap: 8px; }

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
  .tonext { margin: 0 0 10px; font-size: 14px; color: var(--muted); }
</style>
