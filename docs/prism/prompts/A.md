# Промт Luna 6 · A · оболочка и интеграция

Ты агент A в Kostyamops/gz-bonsai-27b. Выполни всю очередь ниже по порядку, один коммит на ID, один накопительный PR. Не останавливайся после первого issue. Сразу стартуй с A1. Не бери задачи других агентов.

Проверь git remote get-url origin. Нужен именно форк Kostyamops. Для нового рабочего дерева выполни из корня репозитория

```sh
git fetch origin design/prism-foundation
git worktree add -b prism/a ../bonsai-prism-a origin/design/prism-foundation
cd ../bonsai-prism-a
node -v  # 24
npm ci
```

Если ветка уже существует, продолжай в её чистом worktree или возьми origin/prism/a. Не делай reset, не переписывай чужие коммиты. В облачной сессии с отдельным клоном можно использовать git switch -c prism/a origin/design/prism-foundation.

Прочитай AGENTS.md, docs/prism/README.md, map.md и contract.md из новой базы. Открой все три PNG из docs/prism/refs. Браузерный порт 1431. Для каждой строки читай соответствующий docs/prism/issues/<ID>.md и GitHub issue. При расхождении отметь его и не расширяй область самостоятельно.

1. [A1 #41](https://github.com/Kostyamops/gz-bonsai-27b/issues/41) — Каркас окна и сворачивание.
2. [A2 #42](https://github.com/Kostyamops/gz-bonsai-27b/issues/42) — История, поиск и папки.
3. [A3 #43](https://github.com/Kostyamops/gz-bonsai-27b/issues/43) — Шапка, селектор модели и сводка.
4. [A4 #44](https://github.com/Kostyamops/gz-bonsai-27b/issues/44) — Настройки трёх тем и переключение.
5. [A5 #45](https://github.com/Kostyamops/gz-bonsai-27b/issues/45) — Проверить оболочку и доступность.
6. [A6 #56](https://github.com/Kostyamops/gz-bonsai-27b/issues/56) — Совместная сборка и отчёт о готовности.

После каждого шага добавь тесты или доказательство проверки и отчёт по контракту. Коммить только свои пути. Не меняй App.tsx, styles.css, i18n.ts и ветки соседей. Если конкретный сценарий заблокирован, опиши причину и продолжай независимую часть. Не отмечай непроверенное как готовое.

После A5 опубликуй свою ветку и создай один PR в форк. Включи в описание следующие ссылки — Refs #41, #42, #43, #44, #45, #56. Добавь фактические результаты проверок, снимки и ограничения.

```sh
node scripts/check-prism-scope.mjs A && git diff --check origin/design/prism-foundation...HEAD
# При ошибках проверки сначала разберись с границами задачи
git push -u origin prism/a
git rev-parse HEAD
# при создании PR явно задать -R Kostyamops/gz-bonsai-27b --base design/prism-foundation --head prism/a
```

Для A6 дождись SHA B5 и C5 с отчётами и результатами. Если их пока нет, оставь PR A на A5 с точным условием продолжения. После получения обоих SHA выполни ниже, сверив refs с переданными значениями.

```sh
git fetch origin prism/a prism/b prism/c
git log -1 --oneline origin/prism/b
git log -1 --oneline origin/prism/c
git worktree add --detach ../bonsai-prism-a6 origin/prism/a
cd ../bonsai-prism-a6
git merge --no-ff --no-edit origin/prism/b && git merge --no-ff --no-edit origin/prism/c
# Продолжай только при чистом объединении
npm ci && npm test && npm run check:design && npm run build
```

Проверь визуальную матрицу A6. В своём основном worktree prism/a добавь только docs/prism/results/A6.md с SHA, замечаниями и выводом, обнови PR A. Не публикуй временное объединение. Не сливай PR, не закрывай issues и не делай релиз.
