# Кругозор (krugozor-ru) — прототип

Русская ежедневная тривиа-игра по мотивам Daily Orbs. Каждый день 4 викторины; в каждой 3 орба и 3 сердца, ошибка снимает сердце. День взят при 6 орбах из 12.
Построено на платформе `daily_github_game` (`docs/GAME_CONTRACT.md`).

## Движки (`app/src/lib/game/GameComponent.svelte`)
- `pairs` — сопоставить левый столбец с правым;
- `groups` — разложить 12 карточек по двум группам;
- `input` — ввести ответ (нестрогое сравнение: регистр, ё/е, пунктуация, 1–2 опечатки; принимается любая часть ответа вида «гром → ром»);
- `reveal` — угадать картинку по фрагменту. Режимы (`mode`): `zoom` — вырезка открывается шире после каждой ошибки, `pixel` — пикселизация уменьшается, `full` — картинка целиком (силуэты). После ошибок появляется маска букв, после ответа — полная картинка и подпись об источнике. Картинки в `app/static/img/`, качает их `~/daily-orbs-ru/scripts/fetch_images.py`.

Орбы: за 2, 5 и 10 правильных ответов (в группах из 12 — тоже 10), как в Daily Orbs (`logic.js: thresholds`).

## Контент
Источник — папка `~/daily-orbs-ru` (вне репозитория): `puzzles/pool.json` (пул) и `schedule.py` (расписание по правилам ротации).
```
cd ~/daily-orbs-ru && python schedule.py --start 2026-12-04      # пишет puzzles/schedule.json
cp ~/daily-orbs-ru/puzzles/{pool,schedule}.json content/
python scripts/gen_days.py                                       # пишет app/src/lib/game/data/days.js
```

## Сборка на этой машине
Google Drive не поддерживает ссылки на папки, поэтому `node_modules` на Drive не кладём. Сборка идёт в локальной копии:
```powershell
$work = "$env:USERPROFILE\.cache\daily-games\work\krugozor-app"
robocopy "G:\My Drive\personal_projects\krugozor\app" $work /E /XD node_modules .svelte-kit build
$env:PATH = "C:\Program Files\nodejs;$env:PATH"; cd $work; npm install; npm run build; npm run preview
```
В CI (GitHub Actions) всё собирается обычным образом.
