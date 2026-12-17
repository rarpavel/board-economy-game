# Rollisle

Онлайн економічна настільна гра. Назву Rollisle обрано 15.12.2026; `board-economy-game` лишається назвою репозиторію.

Стан на 17.12.2026: специфікацію завершено (v9, нормативна), налаштовано AI-driven SDLC. Код не починали.

**Почни звідси: [docs/product/spec.md](docs/product/spec.md)** (spec v9). Правила роботи для агентів: [AGENTS.md](AGENTS.md).

[docs/spec.md](docs/spec.md) і [docs/stages/](docs/stages/) це історичні документи від 15.12.2026 (v1). Їх замінила spec v9; при розбіжності чинна v9.

## Мета

Зробити онлайн-гру з базовою механікою, як у «Монополії» (кубики, купівля ділянок, оренда, банкрутство), але під власною назвою і з власним оформленням.

- Тематичні скіни. Під кожен скін продумуються свої чекпоінти на карті. Початкові приклади: «Володар перснів», «Гаррі Поттер».
- Гарні анімації.
- Десктопний і мобільний застосунки.

## Що вирішив Pasha (13.12.2026)

- Ринок аналізуємо глобально, без прив'язки до однієї країни.
- Гра онлайн.
- Гра має приносити дохід: продаж скінів або інший варіант. Модель обираємо пізніше.

## Висновки дослідження

Повний звіт: [docs/market-legal-research.md](docs/market-legal-research.md). Це аналітичний огляд, а не юридична консультація.

- **Механіка.** Сама механіка авторським правом не захищена. Business Tour і Rento роками працюють на ній.
- **Бренд.** Не можна брати назву Monopoly, корінь «opoly», фрази на кшталт «Go to Jail» і впізнаваний вигляд дошки Hasbro.
- **Франшизи.** Ліцензії на «Володаря перснів» і «Гаррі Поттера» на старті практично недосяжні, а без ліцензії гру видалять зі сторів.
- **Ніша.** Сучасна онлайн-партія з друзями, де тема змінює і вигляд, і правила. Найближчі конкуренти: Business Tour, Rento, Richup.io.

## Документи

| Файл | Що всередині |
| --- | --- |
| [docs/product/spec.md](docs/product/spec.md) | Специфікація v9, головний документ (нормативна) |
| [docs/product/](docs/product/) | Супутні документи v9: edge-cases, колода подій, engine-draft, мета-гра, нейтральний скін, UX spec v2, тексти, вимоги до моушену |
| [docs/architecture.md](docs/architecture.md) | Карта архітектури пакетів |
| [docs/specs/](docs/specs/) | Специфікації фіч для агентів |
| [tools/reference-engine/](tools/reference-engine/) | Еталонне ядро на Python (R9-2) для golden replays |
| [docs/spec.md](docs/spec.md) | Зведена специфікація v1 (15.12.2026), історична |
| [docs/stages/01-mechanics.md](docs/stages/01-mechanics.md) | Механіка, GDD v1 ([оригінал](https://claude.ai/artifact/D73qbFz8hwwETev6uGGhbr)) |
| [docs/stages/02-online-meta.md](docs/stages/02-online-meta.md) | Онлайн і мета-гра ([оригінал](https://claude.ai/artifact/3cTJju35wtvJn2M13JbLcw)) |
| [docs/stages/03-ux.md](docs/stages/03-ux.md) | UX-флоу і wireframes ([оригінал](https://claude.ai/artifact/4198A1PCgX76LdVXaArMZg)) |
| [docs/stages/04-visual-brief.md](docs/stages/04-visual-brief.md) | Візуальний бриф і промпти ([оригінал](https://claude.ai/artifact/Tssfwaho6UrSBZb4QKXJvx)) |
| [docs/stages/05-architecture.md](docs/stages/05-architecture.md) | Технічна архітектура, ADR ([оригінал](https://claude.ai/artifact/BE4J9hT4JXLw2qCWSDzcRp)) |
| [docs/stages/06-ukraine-skin.md](docs/stages/06-ukraine-skin.md) | Український скін і його легальність ([оригінал](https://claude.ai/artifact/Ut5WHV8FHs2SwJLVHdjuR2)) |
| [docs/market-legal-research.md](docs/market-legal-research.md) | Ринок і юридичні ризики, 13.12.2026 ([оригінал](https://claude.ai/artifact/5r9h5N4dWaSvUHVh87Hw27)) |

Файли в `docs/stages/` є копіями від 15.12.2026. Пізніші правки оригіналів сюди автоматично не потрапляють. Якщо копія розходиться зі специфікацією, чинна специфікація.
