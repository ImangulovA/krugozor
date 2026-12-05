// ===========================================================================
// GAME CONFIG — «Кругозор»: four short trivia puzzles a day, 3 orbs and 3 hearts each; 6 orbs of 12 win the day.
// Contract with the platform: ../../../../docs/GAME_CONTRACT.md
// ===========================================================================
import GameComponent from './GameComponent.svelte';
import { DAYS } from './data/days.js';
import { WIN_ORBS } from './logic.js';

export const GAME = {
  id: 'krugozor-ru', // storage + backend namespace; MUST stay stable after launch
  title: 'Кругозор',
  tagline: 'Четыре короткие викторины каждый день. Собери 6 орбов из 12.',
  // Rules shown on the start screen and in the «Как играть» fold during play.
  howToPlay: [
    'Каждый день 4 викторины. Решайте в любом порядке.',
    'В каждой викторине 3 орба: за 2, 5 и 10 верных ответов. В коротких викторинах пороги ниже — сколько осталось до орба, видно в шапке.',
    'У викторины 3 сердца. Ошибка стоит одно сердце, повтор того же неверного ответа — ничего.',
    'Сердца кончились — счёт викторины записан. Доиграть можно на интерес, но уже не в зачёт.',
    'Мелкие опечатки засчитываются, ё и е не различаются.',
    'День взят, если собрано 6 орбов из 12.',
  ],
  anchorDate: [2026, 11, 4], // day 0 = 4 December 2026

  component: GameComponent,

  dayIndexes: () => DAYS.map((_, i) => i),
  loadDay: (idx) => DAYS[idx] || null,

  // Higher = better: orbs collected (0..12).
  scoreOf: (result) => (result && typeof result.orbs === 'number' ? result.orbs : null),

  // Results table (platform/results.js; RANK 'krugozor-ru' in games-accounts: more orbs, then less time).
  scoreLabel: 'Орбы',
  // Orbs per quiz, e.g. «2·3·1·2».
  resultCols: (result) => (Array.isArray(result?.per) ? { Викторины: result.per.join('·') } : null),
  // Fewer than 6 orbs is a lost day, not a give-up: it still ranks by orbs.
  outcomeOf: () => 'solved',

  //   <url> #<day> -- 8/12 орбов[, время]
  //   🟡🟡⚪ 🟢🟢🟢 🔵⚪⚪ 🟣🟣⚪
  shareLine(result, dayIdx, url) {
    const per = result?.per ?? [];
    // one colour per puzzle, as on screen: amber, green, blue, purple
    const FULL = ['🟡', '🟢', '🔵', '🟣'];
    const row = per.map((n, k) => FULL[k % 4].repeat(n) + '⚪'.repeat(3 - n)).join(' ');
    const verdict = (result?.orbs ?? 0) >= WIN_ORBS ? '🏆 ' : '';
    return `${url} #${dayIdx} -- ${verdict}${result?.orbs ?? 0}/12 орбов\n${row}`;
  }
};
