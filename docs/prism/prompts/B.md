# Промт Luna 6 · B · лента и ответ

Ты агент B в Kostyamops/gz-bonsai-27b. Выполни всю очередь ниже по порядку, один коммит на ID, один накопительный PR. Не останавливайся после первого issue. Сразу стартуй с B1. Не бери задачи других агентов.

Проверь git remote get-url origin. Нужен именно форк Kostyamops. Для нового рабочего дерева выполни из корня репозитория

```sh
git fetch origin design/prism-foundation
git worktree add -b prism/b ../bonsai-prism-b origin/design/prism-foundation
cd ../bonsai-prism-b
node -v  # 24
npm ci
```

Если ветка уже существует, продолжай в её чистом worktree или возьми origin/prism/b. Не делай reset, не переписывай чужие коммиты. В облачной сессии с отдельным клоном можно использовать git switch -c prism/b origin/design/prism-foundation.

Прочитай AGENTS.md, docs/prism/README.md, map.md и contract.md из новой базы. Открой все три PNG из docs/prism/refs. Браузерный порт 1432. Для каждой строки читай соответствующий docs/prism/issues/<ID>.md и GitHub issue. При расхождении отметь его и не расширяй область самостоятельно.

1. [B1 #46](https://github.com/Kostyamops/gz-bonsai-27b/issues/46) — Лента и сообщение пользователя.
2. [B2 #47](https://github.com/Kostyamops/gz-bonsai-27b/issues/47) — Карточка ответа и ритм 04A.
3. [B3 #48](https://github.com/Kostyamops/gz-bonsai-27b/issues/48) — Типографика Markdown и код.
4. [B4 #49](https://github.com/Kostyamops/gz-bonsai-27b/issues/49) — Источники, ошибки и метрики ответа.
5. [B5 #50](https://github.com/Kostyamops/gz-bonsai-27b/issues/50) — Пустой чат и регрессия ленты.

После каждого шага добавь тесты или доказательство проверки и отчёт по контракту. Коммить только свои пути. Не меняй App.tsx, styles.css, i18n.ts и ветки соседей. Если конкретный сценарий заблокирован, опиши причину и продолжай независимую часть. Не отмечай непроверенное как готовое.

После B5 опубликуй свою ветку и создай один PR в форк. Включи в описание следующие ссылки — Refs #46, #47, #48, #49, #50. Добавь фактические результаты проверок, снимки и ограничения.

```sh
node scripts/check-prism-scope.mjs B && git diff --check origin/design/prism-foundation...HEAD
# При ошибках проверки сначала разберись с границами задачи
git push -u origin prism/b
git rev-parse HEAD
# при создании PR явно задать -R Kostyamops/gz-bonsai-27b --base design/prism-foundation --head prism/b
```

Передай A ссылку на PR, SHA B5 и статус проверок в итоговом сообщении. Не жди других веток. Если пришёл дефект A6 по твоей области, добавь отдельное исправление в этот же PR и передай обновлённый SHA. Не сливай PR, не закрывай issues и не делай релиз.
