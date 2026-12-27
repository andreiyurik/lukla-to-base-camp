# Lukla to Base Camp: The Breath of Everest

2D-выживание на Canvas и ES-модулях, без зависимостей.

- Играть онлайн: https://andreiyurik.github.io/lukla-to-base-camp/
- Играть без сети: скачать и открыть `dist/lukla-to-base-camp.html` в браузере.
- Разработка: `npm start`, затем http://localhost:8060
- Тесты правил и прохождений: `npm test`
- Собрать один файл: `npm run build`

Баланс, зоны, цены, загадки и тексты лежат в `src/config.js`. Логика в `src/*.js` не знает о браузере, отрисовка в `src/render/`.

Вступление: Space или касание листает кадры, Esc пропускает. Дневник отца открывается в паузе.
Музыка целиком синтезируется в `src/Music.js`, звуки в `src/Audio.js`. Сюжетные тексты: `PROLOGUE`, `PAGES`, `LEGENDS`, `PORTER_TALK` в `src/config.js`.
