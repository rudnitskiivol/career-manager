# Карьерный режим EA FC как образец интерфейса

Цель игры — чтобы игрок карьерного режима EA FC 26 сел за нашу игру и ничего не
учил: нужный элемент лежит там же, называется так же и нажимается той же кнопкой.
Этот документ — словарь «как в FC → как у нас». Он сверяется перед любой правкой
экрана; расхождение с ним — ошибка интерфейса, а не вопрос вкуса.

Заимствуются **устройство и соглашения** (разделы, расположение, термины, кнопки,
цветовые пороги рейтингов). Не заимствуются логотипы, шрифты, картинки, звуки и
фирменные цвета EA — всё рисуется своё.

## Источники

Пометки у пунктов:

- **[видео]** — увидено на кадрах FC 26 в YouTube-разборах (декабрь 2026):
  «EA FC 26 Career Mode Startup Guide | Beginner's Walkthrough of Every Screen»
  (Spoony Pizzas, `youtube.com/watch?v=BIsOnM3dn4U`, главы с таймкодами — по
  экрану на главу), «My Official FC 26 Career Mode Walkthrough» (CaniSports,
  `2po72ZCGV5A`), «I asked AI for the BEST Simulation Tactics in FC 26»
  (`VkYwae2xN3Q`), настройки симуляции (`4tCB2KQoxkg`).
- **[EA]** — EA, «Pitch Notes: FC 26 Career Mode Deep Dive» (1 августа 2025).
- **[память]** — по памяти о FC 24–25, на кадрах FC 26 не подтверждено.

Свои скриншоты FC 26 кладутся в `reference-local/fc26/` (каталог в
`.gitignore`: чужие изображения в репозиторий не попадают).

## Общий вид [видео]

- **Тёмный размытый фон** (стадион в расфокусе, тёмно-бирюзовый; тема меняется
  в «Customise» — у другого игрока фиолетовая). Поверх — полупрозрачные тёмные
  панели со скруглением, без рамок; у выбранной — светящаяся бирюзовая обводка.
- **Много воздуха.** На экране 3–4 крупных элемента, а не десятки. Мелкого
  текста мало; цифры крупные.
- **Шрифты**: широкий жирный гротеск капслоком для дат и фамилий
  («TUESDAY, JUL 01», «MOODY»), обычный гротеск для остального. Имя игрока —
  мелко сверху, ФАМИЛИЯ — крупно капслоком с флагом слева.
- **Кнопки действия** — «пилюли» с градиентом (фиолетово-синий) и значком
  кнопки геймпада слева: «Enter Team Strategy», «Edit Tactic», «Advance».
- **Полоса подсказок** внизу слева на каждом экране: «(X) Select (O) Back
  (☰) Tutorials …»; справа внизу — счётчики уведомлений.
- Справа вверху всегда **эмблема клуба, короткое имя** («So'ton») и полоска
  надёжности поста (зелёные сегменты).

## Каркас и навигация [видео]

- Шапка: логотип режима, заголовок уровня («Home»), разделитель, затем
  **вкладки разделов, переключаются L1/R1**: Central · Notifications · Squad ·
  Transfers · Academy · Office · Customise. Над вкладками — значки L1 R1.
- **Внутри раздела — горизонтальная карусель больших карточек** (3 видно,
  четвёртая выглядывает справа), выбор стрелками; под выбранной карточкой —
  одна кнопка-пилюля «Enter …» (Enter Team Strategy, Enter Scouts, Enter
  Standings, Enter Tournament). Не сетка плиток.
- Карточка раздела — заголовок, бирюзовая подпись-статус и **живое
  содержимое** (мини-поле с расстановкой, три лучших юниора, звёзды скаута,
  кусок таблицы), а не только иконка.
- Экран второго уровня: шапка «Раздел (серым) · Экран (белым) | подвкладки
  L1/R1» — например «Squad · Team Management | Squad · Tactics · Assignments»,
  «Office · Finances | Overview · Transactions · Budget», «Transfers · Transfer
  Hub | Shortlist · Sent Offers · Received Offers · Transfer Listed».
- [EA] «Назад» на любом разделе первого уровня ведёт в Central.

| Раздел FC | Карточки (по кадрам) | Наши экраны |
|---|---|---|
| **Central** | дата и следующее событие, «Advance», задачи; справа карусель: новости, таблица | хаб |
| **Notifications** | Inbox, Player Chat | почта (разговоры игроков — у нас письма) |
| **Squad** | Tactical Vision, Team Management, Team Sheets, Squad Hub, развитие | состав, тактика, тренировки, планы развития |
| **Transfers** | Scout Report, Scouts, Search Players, Transfer Hub, история | трансферы, скауты, свободные агенты |
| **Academy** | Youth Tournament, Youth Squad, Youth Scouts | академия |
| **Office** | Objectives, Standings, Calendar, Finances, My Career | совет, таблица, календарь, финансы, итоги сезона |
| **Customise** | оформление | настройки темы (у нас — в паузе) |

## Central [видео]

- Слева: крупная дата («MONDAY, SEP 01»), под ней «Next Fixture in 12 days».
- Блок события: при матче — логотип турнира, дата и время, две эмблемы и
  **названия клубов с местом в таблице** («BURNLEY 13TH / LIVERPOOL 20TH»);
  вне матчей — значок и название события («PRE-SEASON TOURNAMENT INVITE»).
- Кнопка-пилюля **«Advance»** — единственная кнопка времени.
- Ниже — **список задач** строками со значком: «Select Tactical Vision»,
  «Meet Your Squad», «New Email From Assistant Manager», травма игрока с лицом;
  внизу счётчик «5 Tasks».
- Справа — карусель карточек с точками-страницами: пост новостей (фото,
  источник, лайки), кусок таблицы вокруг своего клуба (6 строк) с «See More».

## Состав

- **Team Management** [видео]: слева сверху поле с игроками — лицо, OVR,
  фамилия, крошечные значки энергии и морали, «+1» прироста; под полем сетка
  запасных с позицией и OVR. Справа панель игрока: лицо, «73 | ST», ФАМИЛИЯ с
  флагом; «Player Info» двумя колонками — Energy, Sharpness, Morale, Foot,
  Acceleration Type, Role, Focus, Height | Age, Pace, Shooting, Passing,
  Dribbling, Defending, Physical, Skill Moves; ниже PlayStyles. Подсказки:
  Back, Edit Active Tactic, Suggested Subs, Quick Subs.
- **Squad Hub** [видео]: слева список — No., Pos, лицо, Name, значки аренды/
  трансфера, **OVR цветом**, **Role** словом (Crucial, Important, Rotation,
  Sporadic, Prospect), Form — стрелка, Morale — смайлик. Справа карточка
  выбранного: OVR | позиция, ФАМИЛИЯ, Age, Height & Weight, Pref. Foot;
  Player Status (Status, Squad Role, Form, Availability); Match Impact
  (Energy, Sharpness, Morale); значки Player/Team Performance, Play Time,
  Contract. Ещё правее — фигура игрока в полный рост. Сверху справа — счётчики
  ATT · MID · DEF · GK и всего игроков в кружке.
- **Действия над игроком** — раскрывающееся меню прямо под строкой, тремя
  группами: Transfer (Add to Transfer List, Add to Loan List, Block Offers),
  Squad (Development Plan, Team Sheets, Team Management, Change Kit Number),
  Contract (Contract Negotiation, Delegate Renewal, Release Player). Кнопок в
  каждой строке нет.
- **Tactics** [видео]: карусель тактик стрелками ◄ ►, по центру поле, на нём
  у каждого игрока плашка: фамилия, роль («Box-to-Box»), фокус («Balanced»),
  позиция; под полем три крупных значения — Formation, Build-Up Style,
  Defensive Approach; кнопка «Edit Tactic». Роли и тактическое видение — новая
  механика, в итерации 40 не делаем (только вид экрана тактики).

## Трансферы [видео]

- **Search Players**: сначала экран фильтров — **сетка карточек-фильтров**
  (Player Name, Position/Role, Nationality, Transfer Status, Age MIN/MAX,
  Country, League, Team), затем «Submit Search».
- **Результаты / Global Transfer Network**: подвкладки All · Att · Mid · Def ·
  Gk; слева — две колонки карточек игроков (лицо, имя мелко, ФАМИЛИЯ, флаг,
  Age, позиция); справа — панель выбранного: «? | ST LW CAM» при неизвестном
  рейтинге, Potential словом («Peak»), Age, рост, нога; Summary — **атрибуты
  диапазонами цветом** («73 - 83»), справа статус скаутинга с полосой
  «Report Completion 30%»; Release Clause.
- **Transfer Hub**: Shortlist · Sent Offers · Received Offers · Transfer
  Listed; список (Status, POS, Name, Age, OVR «?», эмблема клуба) + панель
  игрока + фигура; «Report Status: Scouting in progress… 20%, ETA 7 days».
- **Scouts**: карточка скаута — Judgement и Experience звёздами, флаг области,
  кольцо «Players Found» с разбивкой GK/DEF/MID/ATT.

## Академия [видео]

- Карточки: Youth Tournament (эмблемы «SOU VS WRE», стадия), Youth Squad
  («Highest Potential» — лицо, позиция, «Pot: 76-94», OVR в кружке), Youth
  Scouts (звёзды, «N/A», «No Players Found»).

## Office [видео]

- **Objectives**: статус надёжности («Safe» со значком), «0/2 Short Term»;
  внутри — заголовок задачи, список целей с датами, параметры значками.
- **Standings**: таблица Pos · Club (эмблема) · Pts; [EA] выбор команды
  стрелками, смена турнира, кнопка «матчи и результаты».
- **Calendar**: **месячная сетка 7×6**, в дне — значок события; слева панель:
  выбранная дата, турнир, эмблема клуба, «Transfer Window Opened · 51 Days Until
  Window Closes»; L1/R1 — месяцы; «Sim To Date».
- **Finances**: подвкладки Overview · Transactions · Budget; слева три плитки
  Profit / Earnings / Expenses (красное и зелёное, стрелки), справа кольцевая
  диаграмма; внизу Club Worth и Projection.

## Матч

- [видео] Настройка «Sim Match — experience the match from a top-down
  perspective»: симуляция показывается **видом сверху на 2D-поле**. Рядом
  настройки Quick Sim (мгновенный результат) и Tactical View.
- [память] Экран симуляции: табло с эмблемами, счётом и часами сверху, поле
  сверху с позицией мяча и давлением, лента событий значками, короткая
  статистика, скорость; замены и тактика — через паузу экраном Team
  Management. Послематч: факты матча, оценки, игрок матча.

## Рейтинги и цвета [видео]

- OVR и атрибуты окрашены по порогам: высокие — зелёные (80+), средние —
  жёлто-зелёные и жёлтые (70-е), низкие — оранжевые (60-е) и красные (ниже).
  Точные пороги сверить по кадрам перед реализацией функции.
- Неизвестные рейтинги — «?» и «??», атрибуты — диапазон «73 - 83» цветом
  нижней границы.

## Прочее

- [видео] Настройки: подвкладки сверху (Quick Settings · Match · Game Type
  Settings · …), список строк «название — ◄ ЗНАЧЕНИЕ ►», справа панель
  описания выбранной строки.
- [видео] Неожиданное событие — полноэкранная карточка: значок, заголовок
  капслоком («LEAVE OF ABSENCE»), текст, карточка игрока, «Take Immediate
  Action»; шаги точками.
- [EA] Плитка сохранения: игровая дата, следующий матч, дата изменения.
- [память] Выбор клуба: лига, затем клубы крупными эмблемами со звёздами.
