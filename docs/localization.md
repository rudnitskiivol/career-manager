# Локализация

Игра переводится на 21 язык — набор EA SPORTS FC 26 в Steam. Источник всех
текстов — русский каталог; остальные языки пишут переводчики, каждый в своей
папке, не мешая друг другу. Архитектура и решения — `docs/plan.md`, итерация 39.

## Языки

| Код | Язык | Код | Язык |
|---|---|---|---|
| `ru` | Русский (источник) | `ko` | 한국어 |
| `en` | English | `pl` | Polski |
| `fr` | Français | `pt-BR` | Português – Brasil |
| `it` | Italiano | `pt-PT` | Português – Portugal |
| `de` | Deutsch | `zh-Hans` | 简体中文 |
| `es` | Español – España | `zh-Hant` | 繁體中文 |
| `es-419` | Español – Latinoamérica | `tr` | Türkçe |
| `ar` | العربية (справа налево) | `cs` | Čeština |
| `nl` | Nederlands | `da` | Dansk |
| `ja` | 日本語 | `nb` | Norsk |
| | | `sv` | Svenska |

Код языка — имя папки, регистр важен (`pt-BR`, `zh-Hant`, `es-419`).

## Раскладка файлов

```
src/ui/i18n/locales/
  ru/            ← источник, правится только разработчиками
    common.json
    hub.json
    letters.json
    …
  de/            ← папка переводчика: те же имена файлов, те же ключи
    common.json
    …
```

- Один файл — одно пространство (экран или область): `menu`, `hub`, `squad`,
  `transfers`, `letters` (письма), `errors` (ошибки сейвов и пакетов лиг),
  `data` (названия встроенного мира) и т. д. В каждом не больше ~150 ключей:
  файл можно переписать целиком за раз.
- Файл — плоский JSON-объект «ключ → сообщение», UTF-8 **без BOM**, отступ
  2 пробела. Порядок ключей — как в русском файле.
- В коде ключ пишется как `пространство.ключ`: `hub.next.title` — это ключ
  `next.title` в `hub.json`. Точки внутри ключа — часть имени.
- Перевод может быть неполным: недостающие сообщения игра берёт из английского,
  потом из русского. Ничего не падает и без папки языка вовсе.
- Английский — исключение: он запасной для всех языков и обязан быть полным.
  Новая строка появляется сразу в `ru/` и `en/`, иначе упадёт `npm run check`.

## Как добавить или обновить язык

1. Создайте папку `src/ui/i18n/locales/<код>/` (если её нет) и скопируйте
   туда файлы из `ru/`.
2. Переведите значения. Ключи, плейсхолдеры `{…}` и имена форм
   множественного числа не переводятся.
3. Приведите формы множественного числа к категориям своего языка (см. ниже).
4. Проверьте себя:

   ```bash
   npm run i18n:check -- <код>                   # полная проверка, код выхода ≠ 0 при ошибках
   npm run i18n:check -- <код> --allow-missing   # промежуточная: пропуски не считаются ошибкой
   npm run i18n:check                            # все языки, у которых есть папка
   ```

5. Посмотрите в игре: `npm run dev`, «Настройки» → «Язык». Выбор сохраняется.
6. `npm run check` гоняет ту же проверку в тестах: битый JSON, лишние ключи,
   чужие плейсхолдеры и неверные формы ломают сборку; недостающие ключи — нет.

Что проверяет `i18n:check`:

| Ошибка | Что значит |
|---|---|
| `json` | файл не разбирается как JSON (или с BOM) |
| `missing-file`, `missing` | нет файла или ключа, который есть в `ru` |
| `extra-file`, `extra` | файла или ключа нет в `ru` — опечатка или устаревший ключ |
| `type` | строка вместо объекта форм или наоборот |
| `empty` | пустой перевод |
| `placeholders` | набор `{…}` не совпадает с русским |
| `plural` | категории форм не совпадают с правилами языка |

## Формат сообщения

**Плейсхолдеры** — `{имя}`. Подставляются как есть, их можно переставлять,
но нельзя переименовывать, переводить, удалять или добавлять новые:

```json
"note": "{club} · сезон {season} · {trust}"
```

Числа в плейсхолдерах форматируются по языку (разделитель разрядов), деньги,
даты и месяцы приходят уже готовыми строками (`Intl`). Ведущий пробел в
сообщении, которое приклеивается к другому (`" · терпения на …"`, `" Ответить
нужно до {date}."`), сохраняйте, если в вашем языке между предложениями
нужен пробел; в китайском и японском его можно убрать.

**Множественное число** — объект с категориями CLDR. Нужны **ровно** те
категории, что требует язык (`Intl.PluralRules(язык).resolvedOptions().pluralCategories`):

| Языки | Категории |
|---|---|
| ja, ko, zh-Hans, zh-Hant | `other` |
| en, de, nl, sv, da, nb, tr | `one`, `other` |
| fr, it, es, es-419, pt-BR, pt-PT | `one`, `many`, `other` (`many` — для миллионов: «1 000 000 de …») |
| ru, pl, cs | `one`, `few`, `many`, `other` |
| ar | `zero`, `one`, `two`, `few`, `many`, `other` |

Точный список для своего языка выдаёт `npm run i18n:check` в тексте ошибки
`plural` — верьте ему, а не таблице.

Форма выбирается по параметру `{count}`. Форма может не называть число, если в
языке так принято (арабское «يومان» — «два дня» одним словом), но остальные
плейсхолдеры должны быть в каждой форме:

```json
"injury": {
  "one": "травма, {count} день",
  "few": "травма, {count} дня",
  "many": "травма, {count} дней",
  "other": "травма, {count} дня"
}
```

**HTML в строках нет.** Где в тексте стоит элемент интерфейса (флаг нации),
он приходит плейсхолдером: `"Бренд: игрок нации {nation} в составе"`.

**Порядковые числительные.** Место в таблице («3-е», 3rd) собирают ключи
`shell.ordinal.one|two|few|other`: форму выбирают порядковые правила языка
(`Intl.PluralRules`, `type: 'ordinal'`), в английском — 1st, 2nd, 3rd, 4th. Если
у языка форма одна, напишите её во всех четырёх. В остальных строках («{place}-е
место») сформулируйте без суффикса, если он зависит от числа («place {place}»,
«{place}. Platz»).

## Длина и тон

- Кнопки, вкладки, заголовки колонок и бейджи узкие: держите перевод не
  длиннее русского, а лучше короче. Сокращения колонок (`И`, `В`, `Н`, `П`,
  `О`, `Мин.`, `Поз.`) — общепринятые в футбольной статистике вашего языка
  (en: `P W D L Pts`, `Min`, `Pos`).
- Тон — как в карьерном режиме EA SPORTS FC вашего языка: короткие деловые
  фразы, обращение к игроку — как в вашей локализации FC (de — «du»,
  nl — «je», es — «tú»; если не уверены — короткие безличные формы).
- Термины — по глоссарию ниже и по официальной локализации FC; не
  придумывайте свои, если у FC есть устоявшийся.
- Названия встроенного мира (`data.json`) — страны и дивизионы — переводите
  как обычные названия; это вымышленный мир, но страны названы реальными.
- Имена людей и названия клубов в каталоге не встречаются и не переводятся.

## Что не переводится

- Ключи и имена файлов.
- Плейсхолдеры `{…}` и имена категорий `one`/`few`/`many`/…
- Технические имена в ошибках пакетов лиг: `league.json`, `squads/`,
  `shortName`, `overall`, поля JSON и пути — это имена в файлах, которые
  пишет автор пакета.
- `OVR`, `POT` — если в вашей локализации FC они тоже не переводятся.

## Глоссарий

| Русский (источник) | English | Пояснение |
|---|---|---|
| сила (OVR) | overall (OVR) | общий рейтинг игрока |
| потенциал (POT) | potential (POT) | потолок роста |
| атрибуты: скорость, удар, пас, дриблинг, отбор, физика, вратарь | pace, shooting, passing, dribbling, defending, physical, goalkeeping | |
| форма | form | текущая форма по оценкам за матчи |
| готовность | fitness | физическая свежесть, % |
| мораль | morale | настроение игрока |
| сыгранность | chemistry (с клубом) | вживание игрока в клуб, % |
| адаптивность | adaptability | скорость вживания, звёзды |
| совет (директоров) | board | ставит задачи, увольняет |
| доверие совета | board confidence | |
| задача сезона / задачи совета | season objective / board objectives | |
| трансферное окно | transfer window | |
| дедлайн | deadline day | последний день окна |
| трансферный бюджет | transfer budget | |
| ведомость (зарплатная) | wage budget | недельный фонд зарплат |
| подъёмные | signing-on bonus | |
| отступные | release clause | |
| процент от перепродажи | sell-on clause | |
| предконтракт | pre-contract | с 1 января с игроком, у которого истекает контракт |
| свободный агент | free agent | |
| аренда | loan | |
| шортлист | shortlist | |
| переговоры | negotiations | |
| роль: ключевой, основной, ротация, резерв, перспективный | role: crucial, important, rotation, sporadic, prospect | как в FC |
| академия | youth academy | |
| скаут (молодёжный / рынка) | scout (youth / global transfer network) | |
| миссия скаута | scouting mission | |
| план развития | development plan | |
| переучивание | position training (retraining) | |
| формация, схема | formation | 4-3-3 и т. п. не переводятся |
| автосостав | auto-pick | |
| слот (в составе) | slot | позиция в формации |
| тур | matchday (round) | |
| быстрая симуляция | quick sim | |
| выйти на матч | play match | |
| межсезонье | off-season | |
| повышение / вылет / плей-офф | promotion / relegation / play-offs | |
| еврокубок, этап лиги, стыки | continental cup, league phase, knockout play-offs | |
| кубок страны, кубок лиги | domestic cup, league cup | |
| коэффициенты стран | country coefficients | |
| пресс-конференция | press conference | |
| Центр | Central | главный экран карьеры |
| разделы: Уведомления, Состав, Трансферы, Академия, Офис | Notifications, Squad, Transfers, Academy, Office | |
| Игроки, Управление командой, Трансферный центр | Squad Hub, Team Management, Transfer Hub | как в FC |
| остановки | interruptions | настройка, на чём встаёт время |
| торг | haggling | по входящему предложению |

## English summary

Translators: the source catalog is Russian (`src/ui/i18n/locales/ru/*.json`).
Create `src/ui/i18n/locales/<code>/` with the same file names and keys, and
translate the values only. Locale codes: `en fr it de es es-419 ar nl ja ko pl
pt-BR pt-PT zh-Hans zh-Hant tr cs da nb sv` (folder names are case-sensitive).

- Each file is a flat JSON object `"key": "message"`, UTF-8 without BOM.
- Keep every `{placeholder}` exactly as in Russian (you may reorder them).
  Never translate keys or placeholder names. No HTML.
- Plurals are objects keyed by CLDR categories, chosen by `{count}`. Provide
  exactly the categories your language needs (`npm run i18n:check` tells you
  which). A form may omit `{count}` (e.g. Arabic dual), but must keep all other
  placeholders.
- Keep UI labels short — buttons, tabs, column headers and badges are tight.
  Use the terminology and tone of EA SPORTS FC's official localization in your
  language; see the glossary above for the game's core terms.
- Missing keys fall back to English, then Russian, so partial work never crashes
  the game, but your deliverable should pass the full check.
- Verify with `npm run i18n:check -- <code>` (non-zero exit on errors; add
  `--allow-missing` while in progress) and look at the game with `npm run dev`
  → Settings → Language.
