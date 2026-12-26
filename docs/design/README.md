# Bonsai · план редизайна dev-design

База — [dev на момент развилки](https://github.com/Kostyamops/gz-bonsai-27b/commit/a8418669bc511f5f2e6cb8153638cbfa6db57671). Здесь зафиксированы решения и задания. Реализация выполняется отдельными PR в dev-design. Код проекта на момент планирования остаётся прежним.

**Для передачи другой модели** откройте [инструкцию и готовый запрос](handoff.md), подставьте один ID и ссылку GitHub. Брать только задачи, зависимости которых уже включены в ветку. Локальные копии ниже фиксируют исходный объём. Состояние исполнения и обсуждения смотрите в GitHub.

[Правила дизайна и палитра](rules.md) · [Компоненты и владельцы](components.md) · [Сдача и тесты](handoff.md)

## Решения

- Видимое имя Bonsai. Собственный знак дерева. Раскладка, плотность и характер тёмной темы по образцу Codex на Mac. Ровно Белая, Зелёная, Тёмная.
- Общие примитивы первыми. D06 вводит автоматический контроль до переноса экранов. D22 убирает переходные стили. Владелец каждого переноса может уменьшить только свои записи baseline.
- Первая очередь D01, D07 и D08 независимы. Далее D02 → D03 → D04 → D05 → D06. После объединения с брендингом — D09. Затем идти по зависимостям таблицы. D23 завершает проверку, решение о слиянии остаётся владельцу.
- На этапе аудита просмотрены browser preview, старт, меню и каталог в трёх темах суммарно. Обнаружены лишний flex у панели поиска, пустые интеграции при available=false и расхождения названий. Нативная сверка нового дизайна ещё впереди. Модельный каталог остаётся за пределами визуальных изменений.

## Задачи

| Спецификация | GitHub | Сначала |
|---|---|---|
| [D01 · Задать единые токены и три темы без вспышки при старте](issues/D01.md) | [#18](https://github.com/Kostyamops/gz-bonsai-27b/issues/18) | — |
| [D02 · Создать единственные Button, IconButton и Icon](issues/D02.md) | [#19](https://github.com/Kostyamops/gz-bonsai-27b/issues/19) | D01 |
| [D03 · Унифицировать поля, выбор, флажки и переключатели](issues/D03.md) | [#20](https://github.com/Kostyamops/gz-bonsai-27b/issues/20) | D01, D02 |
| [D04 · Собрать меню, всплывающие панели и диалоги с общим фокусом](issues/D04.md) | [#21](https://github.com/Kostyamops/gz-bonsai-27b/issues/21) | D02, D03 |
| [D05 · Создать общие строки, секции, состояния и прогресс](issues/D05.md) | [#22](https://github.com/Kostyamops/gz-bonsai-27b/issues/22) | D02, D03, D04 |
| [D06 · Добавить проверку повторного использования UI и стенд состояний](issues/D06.md) | [#23](https://github.com/Kostyamops/gz-bonsai-27b/issues/23) | D01, D02, D03, D04, D05 |
| [D07 · Переименовать приложение в Bonsai с сохранением данных форка](issues/D07.md) | [#24](https://github.com/Kostyamops/gz-bonsai-27b/issues/24) | — |
| [D08 · Создать знак дерева Bonsai и согласовать иконки платформ](issues/D08.md) | [#25](https://github.com/Kostyamops/gz-bonsai-27b/issues/25) | — |
| [D09 · Собрать оболочку окна, маршруты и свёрнутую панель](issues/D09.md) | [#26](https://github.com/Kostyamops/gz-bonsai-27b/issues/26) | D06, D07, D08 |
| [D10 · Исправить историю, поиск, папки и действия чатов](issues/D10.md) | [#27](https://github.com/Kostyamops/gz-bonsai-27b/issues/27) | D09 |
| [D11 · Упростить шапку чата и переключатель моделей](issues/D11.md) | [#28](https://github.com/Kostyamops/gz-bonsai-27b/issues/28) | D09 |
| [D12 · Оформить первый запуск и пустые состояния чата](issues/D12.md) | [#29](https://github.com/Kostyamops/gz-bonsai-27b/issues/29) | D09, D11 |
| [D13 · Привести сообщения, Markdown и статистику к одной колонке чтения](issues/D13.md) | [#30](https://github.com/Kostyamops/gz-bonsai-27b/issues/30) | D09 |
| [D14 · Собрать единое поле ввода с вложениями и инструментами](issues/D14.md) | [#31](https://github.com/Kostyamops/gz-bonsai-27b/issues/31) | D09, D12, D13 |
| [D15 · Собрать настройки, выбор оформления и языка](issues/D15.md) | [#32](https://github.com/Kostyamops/gz-bonsai-27b/issues/32) | D09 |
| [D16 · Перестроить каталог и управление загрузкой моделей](issues/D16.md) | [#33](https://github.com/Kostyamops/gz-bonsai-27b/issues/33) | D09, D11, D12 |
| [D17 · Оформить внешние профили, ручные пути и контекст](issues/D17.md) | [#34](https://github.com/Kostyamops/gz-bonsai-27b/issues/34) | D15, D16 |
| [D18 · Разнести приватность, локальный API, диагностику и About](issues/D18.md) | [#35](https://github.com/Kostyamops/gz-bonsai-27b/issues/35) | D15, D16 |
| [D19 · Унифицировать формы интеграций и недоступное состояние preview](issues/D19.md) | [#36](https://github.com/Kostyamops/gz-bonsai-27b/issues/36) | D09, D15 |
| [D20 · Привести результаты инструментов и ИТМО к общей структуре](issues/D20.md) | [#37](https://github.com/Kostyamops/gz-bonsai-27b/issues/37) | D13, D14, D19 |
| [D21 · Унифицировать черновики и явное подтверждение внешней записи](issues/D21.md) | [#38](https://github.com/Kostyamops/gz-bonsai-27b/issues/38) | D04, D19, D20 |
| [D22 · Удалить остатки старого оформления и закрыть исключения](issues/D22.md) | [#39](https://github.com/Kostyamops/gz-bonsai-27b/issues/39) | D10, D11, D12, D13, D14, D15, D16, D17, D18, D19, D20, D21 |
| [D23 · Провести регрессию дизайна и оформить отчёт для слияния в dev](issues/D23.md) | [#40](https://github.com/Kostyamops/gz-bonsai-27b/issues/40) | D22 |
