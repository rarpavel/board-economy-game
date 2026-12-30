import XCTest

/// On this branch only, not for main. A walk over the game on a virtual iPhone, with real touches: in Safari, and from
/// the Home Screen icon. Pictures, the trees of the screens and a log go to /tmp/a5 on the Mac.
final class AuditTests: XCTestCase {
    private let safari = XCUIApplication(bundleIdentifier: "com.apple.mobilesafari")
    private let home = XCUIApplication(bundleIdentifier: "com.apple.springboard")
    private let web = XCUIApplication(bundleIdentifier: "com.apple.webapp")
    private var cur = XCUIApplication(bundleIdentifier: "com.apple.mobilesafari")
    private let dir = "/tmp/a5"
    private let email = "a5iphone@example.com"
    private static var asked = 0

    override func setUp() { continueAfterFailure = true }

    // MARK: the walks

    /// Safari: the first steps, every control of Settings, the fields that bring the keyboard, the letter.
    func test1Safari() {
        cur = safari
        openSafari("http://localhost:4174/")
        firstSteps("safari")
        closeCards("safari")
        look("safari-5-hub")
        settings("safari")
        back()
        look("safari-hub-after-settings")
        roomCode("safari")
        letter("safari")
        turned("safari")
    }

    /// Safari: a friend's link, a short match with the friend, the results.
    func test2Link() {
        cur = safari
        let code = ask("room")
        guard code.count == 6 else { note("no room from the friend: \(code)"); return }
        openSafari("http://localhost:4175/r/\(code)")
        firstSteps("link")
        let there = text(code).waitForExistence(timeout: 40)
        note("LINK: the room \(code) is on the phone: \(there); the friend sees \(ask("members")) people")
        look("link-5-room")
        _ = ask("start")
        sleep(3)
        look("link-6-role")
        _ = ask("play 400")
        play(120, "link")
        look("link-7-match")
        if tap(["Меню"], in: cur, 10) {
            sleep(2); look("link-8-menu")
            _ = tap(["Закрити", "Назад"], in: cur, 3)
        } else { note("LINK: no «Меню» in the match") }
        play(40, "link-b")
        _ = ask("giveup")
        sleep(25)
        look("link-9-results")
        cur.swipeUp(); sleep(2); look("link-9-results-scrolled")
        cur.swipeUp(); sleep(2); shot("link-9-results-end")
        press("На головну"); sleep(6)
        look("link-10-hub-after")
    }

    /// Safari: a new device signs in with the letter of the player of test1.
    func test3SignIn() {
        cur = safari
        openSafari("http://localhost:4176/")
        guard control("Вже маєш акаунт").waitForExistence(timeout: 90) else { note("SIGN-IN: no way in on the first screen"); look("signin-none"); return }
        look("signin-1-first")
        press("Вже маєш акаунт"); sleep(3)
        look("signin-2-form")
        typeLetter("signin")
        sleep(8)
        look("signin-5-after")
        note("SIGN-IN: asked for the age again: \(text("Місяць").exists); the hub: \(control("Грати").exists)")
        press("Профіль"); sleep(4)
        look("signin-6-profile")
    }

    func test4IconLight() { icon("P4177", 4177, "icon-light") }
    func test5IconDark() { icon("P4178", 4178, "icon-dark") }
    /// The phone itself is dark here (the workflow switches it), the game's theme is as a new player has it.
    func test6IconDarkPhone() { icon("P4179", 4179, "icon-dark-phone") }

    private func icon(_ name: String, _ port: Int, _ tag: String) {
        web.terminate()
        cur = safari
        guard addToHome(name, port, tag) else { return }
        cur = web
        firstSteps(tag)
        closeCards(tag)
        look("\(tag)-5-hub")
        if press("Профіль", 10) { sleep(4); look("\(tag)-6-profile"); cur.swipeUp(); sleep(2); shot("\(tag)-6-profile-scrolled") }
        if press("Друзі", 10) { sleep(3); look("\(tag)-6-friends") }
        if press("Ліга", 10) { sleep(3); look("\(tag)-6-league") }
        if press("Скіни", 10) { sleep(4); look("\(tag)-6-skins") }
        if press("Налаштування", 10) {
            sleep(3); look("\(tag)-7-settings")
            cur.swipeUp(); sleep(1); shot("\(tag)-7-settings-2")
            cur.swipeUp(); sleep(1); cur.swipeUp(); sleep(1); shot("\(tag)-7-settings-end")
            back()
        }
        sleep(2)
        playSheet(tag)
        guard press("Почати з ботами", 15) else { return }
        sleep(5); shot("\(tag)-9-role")
        pickRole()
        sleep(12); look("\(tag)-10-match")
        play(45, tag)
        shot("\(tag)-10-match-later")
        // The turn's own time ends while the menu is open: «Іде „Запас“» comes over it.
        guard tap(["Меню"], in: cur, 10) else { note("\(tag): no «Меню»"); look("\(tag)-no-menu"); return }
        for i in 1...10 { sleep(5); shot("\(tag)-11-menu-\(i * 5)s") }
        tree("\(tag)-11-menu")
        pressLast("Здатися"); sleep(3); shot("\(tag)-12-give-up-asked")
        pressLast("Здатися"); sleep(4); shot("\(tag)-13-results-early")
        sleep(14); look("\(tag)-13-results")
        cur.swipeUp(); sleep(2); shot("\(tag)-13-results-scrolled")
        cur.swipeUp(); sleep(2); shot("\(tag)-13-results-end")
        press("На головну"); sleep(6)
        look("\(tag)-14-hub-after")
        // Closed and opened again from its icon: the same player, no first steps.
        XCUIDevice.shared.press(.home); sleep(2)
        web.terminate(); sleep(2)
        let again = home.icons[name].firstMatch
        if again.waitForExistence(timeout: 10) {
            again.tap()
            for s in [1, 3, 8] { sleep(UInt32(s == 1 ? 1 : s == 3 ? 2 : 5)); shot("\(tag)-15-reopened-\(s)s") }
            tree("\(tag)-15-reopened")
            note("\(tag): opened again: the first steps are back: \(control("Українська").exists); the hub: \(control("Грати").exists)")
        } else { note("\(tag): the icon is gone") }
    }

    // MARK: parts of a walk

    private func firstSteps(_ tag: String) {
        guard control("Українська").waitForExistence(timeout: 90) else { note("\(tag): no language step"); look("\(tag)-no-language"); return }
        sleep(2)
        look("\(tag)-1-language")
        press("Українська")
        _ = text("Місяць").waitForExistence(timeout: 30)
        sleep(1)
        look("\(tag)-2-age")
        choose("Місяць", "березень", tag)
        choose("Рік", "2000", tag)
        sleep(1)
        look("\(tag)-2-age-filled")
        press("Далі")
        _ = text("Як тебе звати").waitForExistence(timeout: 30)
        sleep(1)
        look("\(tag)-3-name")
        let field = cur.textFields.firstMatch
        if field.waitForExistence(timeout: 5) {
            field.tap(); sleep(2)
            keyboard("\(tag)-name", field, next: "Далі")
        } else { note("\(tag): no field for the name") }
        if !press("Далі", 10) { hideKeyboard(); press("Далі", 10) }
        sleep(8)
        look("\(tag)-4-after-first-steps")
        if text("Як тебе звати").exists {
            note("\(tag): still on the name step after «Далі»; the keyboard is hidden and it is pressed again")
            hideKeyboard(); press("Далі", 10); sleep(8)
            look("\(tag)-4-after-first-steps-again")
        }
    }

    /// The cards that the hub lays over itself for a new player, one at a time; each is pictured before it is closed.
    private func closeCards(_ tag: String) {
        for (i, name) in ["Не зараз", "Закрити"].enumerated() {
            let b = control(name)
            if b.waitForExistence(timeout: 3), b.isHittable { shot("\(tag)-card-\(i)"); b.tap(); note("\(tag): closed a card with «\(name)»"); sleep(2) }
        }
    }

    private func playSheet(_ tag: String) {
        let all = cur.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH %@ AND elementType IN %@", "Грати",
            [XCUIElement.ElementType.button, .switch, .toggle, .link].map(\.rawValue))).allElementsBoundByIndex
        if let big = all.max(by: { $0.frame.width < $1.frame.width }) { big.tap() } else { note("\(tag): no «Грати»") }
        sleep(3); look("\(tag)-8-play-sheet")
        cur.swipeUp(); sleep(2); shot("\(tag)-8-play-sheet-end")
        cur.swipeDown(); sleep(1)
    }

    private func settings(_ tag: String) {
        guard press("Налаштування", 20) else { return }
        _ = text("Вібрація").waitForExistence(timeout: 30)
        sleep(1)
        look("\(tag)-6-settings")
        list(tag, "Анімації", "Як у системі", "Швидкі"); list(tag, "Анімації", "Швидкі", "Як у системі")
        list(tag, "Рівень ботів", "Авто: під твою гру", "Середній"); list(tag, "Рівень ботів", "Середній", "Авто: під твою гру")
        list(tag, "Тема", "Світла", "Темна"); look("\(tag)-6-settings-dark"); list(tag, "Тема", "Темна", "Світла")
        for _ in 0..<5 { cur.swipeDown() }
        sleep(1)
        list(tag, "Мова", "Українська", "English"); look("\(tag)-6-settings-english"); list(tag, "Language", "English", "Українська")
        for _ in 0..<5 { cur.swipeDown() }
        sleep(1)

        let switches = min(cur.switches.count, 12)
        note("\(tag): \(switches) switches in Settings")
        for i in 0..<switches {
            let s = cur.switches.element(boundBy: i)
            guard s.exists else { continue }
            bring(s)
            let name = s.label
            let before = "\(s.value ?? "nil")"
            touchRow(s)
            sleep(1)
            let after = "\(s.value ?? "nil")"
            note("SWITCH «\(name)» frame \(s.frame): \(before) → \(after)\(before == after ? "  DID NOT CHANGE" : "")")
            if before != after { touchRow(s); sleep(1); note("SWITCH «\(name)» again: \("\(s.value ?? "nil")")") }
            else { shot("\(tag)-switch-\(i)-same") }
        }
        for _ in 0..<5 { cur.swipeDown() }
        sleep(1)
        let sliders = min(cur.sliders.count, 4)
        note("\(tag): \(sliders) sliders in Settings")
        for i in 0..<sliders {
            let s = cur.sliders.element(boundBy: i)
            guard s.exists else { continue }
            bring(s)
            let before = "\(s.value ?? "nil")"
            let at = Double(before.filter { "0123456789".contains($0) }).map { min(0.97, max(0.03, $0 / 100)) } ?? 0.5
            let from = s.coordinate(withNormalizedOffset: CGVector(dx: at, dy: 0.5))
            let to = s.coordinate(withNormalizedOffset: CGVector(dx: at > 0.6 ? 0.2 : 0.9, dy: 0.5))
            from.press(forDuration: 0.3, thenDragTo: to)
            sleep(1)
            let after = "\(s.value ?? "nil")"
            note("SLIDER «\(s.label)» frame \(s.frame): \(before) → dragged → \(after)\(before == after ? "  DID NOT CHANGE" : "")")
            shot("\(tag)-slider-\(i)")
        }
        for name in ["Музика і море: тихіше", "Ефекти: гучніше", "Розмір тексту +", "Розмір тексту −"] {
            let b = control(name)
            if b.exists { bring(b); b.tap(); sleep(1); note("BUTTON «\(name)» pressed") } else { note("BUTTON «\(name)» is not there") }
        }
        look("\(tag)-6-settings-after-sliders")
        for name in ["Увімк", "Вимк", "Авто"] {
            let r = named(cur, name)
            if r.exists { bring(r); r.tap(); sleep(1); note("CHOICE «\(name)»: selected \(r.isSelected), value \("\(r.value ?? "nil")")") } else { note("CHOICE «\(name)» is not there") }
        }
        shot("\(tag)-6-settings-choices")
        for _ in 0..<6 { cur.swipeUp() }
        sleep(1); look("\(tag)-6-settings-end")
        for _ in 0..<6 { cur.swipeDown() }
        sleep(1)
    }

    /// The game's own list: WebKit names it by its caption and its choice.
    private func list(_ tag: String, _ name: String, _ from: String, _ to: String) {
        let box = cur.descendants(matching: .any).matching(NSPredicate(format: "label == %@", "\(name) \(from)")).firstMatch
        for _ in 0..<8 where !(box.exists && box.isHittable && box.frame.maxY < cur.frame.maxY - 150) { cur.swipeUp(velocity: .slow) }
        guard box.exists else { note("LIST «\(name)»: no «\(name) \(from)» on the screen"); look("\(tag)-list-\(name)-missing"); return }
        box.tap(); sleep(1)
        shot("\(tag)-list-\(name)-open")
        let option = cur.descendants(matching: .any).matching(NSPredicate(format: "label == %@", to)).firstMatch
        guard option.waitForExistence(timeout: 5) else { note("LIST «\(name)»: DID NOT OPEN, no «\(to)»"); tree("\(tag)-list-\(name)-closed"); return }
        option.tap(); sleep(2)
        let now = cur.descendants(matching: .any).matching(NSPredicate(format: "label == %@", "\(name) \(to)")).firstMatch
        let english = cur.descendants(matching: .any).matching(NSPredicate(format: "label == %@", "Language \(to)")).firstMatch
        let changed = now.waitForExistence(timeout: 5) || english.exists
        note("LIST «\(name)»: «\(from)» → touched «\(to)» → \(changed ? "changed" : "DID NOT CHANGE")")
        shot("\(tag)-list-\(name)-\(to)")
    }

    private func roomCode(_ tag: String) {
        guard press("Ввести код", 15) else { return }
        sleep(3)
        look("\(tag)-7-code")
        let field = cur.textFields.firstMatch
        guard field.waitForExistence(timeout: 5) else { note("\(tag): no field for the code"); return }
        bring(field)
        field.tap(); sleep(2)
        keyboard("\(tag)-code", field, next: "Зайти")
        field.typeText("ZZZZZZ"); sleep(1)
        shot("\(tag)-7-code-typed")
        let go = control("Зайти")
        note("\(tag): «Зайти» with the keyboard up: there \(go.exists), can be touched \(go.exists && go.isHittable)")
        if go.exists && go.isHittable { go.tap() } else { hideKeyboard(); press("Зайти", 5) }
        sleep(4)
        look("\(tag)-7-code-wrong")
        hideKeyboard()
        _ = tap(["Закрити"], in: cur, 3)
        sleep(1)
    }

    /// Profile → «Зберегти прогрес»: the address, the code from the stand, the name in the profile.
    private func letter(_ tag: String) {
        guard press("Профіль", 15) else { return }
        sleep(4)
        look("\(tag)-8-profile")
        if press("Змінити нік", 10) {
            sleep(2)
            let f = cur.textFields.firstMatch
            if f.waitForExistence(timeout: 5) { f.tap(); sleep(2); keyboard("\(tag)-nick-edit", f, next: "Зберегти") }
            hideKeyboard()
            _ = tap(["Скасувати"], in: cur, 3)
        }
        let save = control("Зберегти прогрес")
        for _ in 0..<10 where !(save.exists && save.isHittable && save.frame.maxY < cur.frame.maxY - 150) { cur.swipeUp() }
        guard save.exists else { note("\(tag): no «Зберегти прогрес» in the profile"); look("\(tag)-8-no-save"); return }
        save.tap(); sleep(3)
        look("\(tag)-9-letter")
        typeLetter(tag)
        sleep(6)
        look("\(tag)-9-letter-done")
        note("\(tag): the profile names the address: \(text(email).exists); «Вхід прив'язано»: \(text("прив").exists)")
        back()
    }

    private func typeLetter(_ tag: String) {
        let address = cur.textFields.firstMatch
        guard address.waitForExistence(timeout: 10) else { note("\(tag): no field for the address"); return }
        address.tap(); sleep(2)
        keyboard("\(tag)-email", address, next: "Надіслати код")
        address.typeText(email); sleep(1)
        shot("\(tag)-email-typed")
        let send = control("Надіслати код")
        note("\(tag): «Надіслати код» with the keyboard up: there \(send.exists), can be touched \(free(send))")
        if free(send) { send.tap() } else { hideKeyboard(); press("Надіслати код", 5) }
        _ = control("Підтвердити").waitForExistence(timeout: 20)
        sleep(1)
        look("\(tag)-letter-code")
        let code = ask("code \(email)")
        note("\(tag): the code from the stand: \(code.count) digits")
        let field = cur.textFields.firstMatch
        guard field.waitForExistence(timeout: 5) else { note("\(tag): no field for the code of the letter"); return }
        field.tap(); sleep(2)
        keyboard("\(tag)-letter-code", field, next: "Підтвердити")
        field.typeText(code); sleep(1)
        let ok = control("Підтвердити")
        note("\(tag): «Підтвердити» with the keyboard up: there \(ok.exists), can be touched \(free(ok))")
        if free(ok) { ok.tap() } else { hideKeyboard(); press("Підтвердити", 5) }
    }

    private func turned(_ tag: String) {
        XCUIDevice.shared.orientation = .landscapeLeft
        sleep(4); look("\(tag)-turned-hub")
        playSheet("\(tag)-turned")
        _ = tap(["Закрити"], in: cur, 3)
        XCUIDevice.shared.orientation = .portrait
        sleep(3); shot("\(tag)-upright-again")
    }

    private func play(_ seconds: TimeInterval, _ tag: String) {
        let end = Date().addingTimeInterval(seconds)
        var moves = 0
        var shots = 0
        let names = ["Кинути на дубль", "Купити за", "Кинути", "Завершити хід", "Пас", "Сплатити"]
        while Date() < end {
            var did = false
            for n in names {
                let b = control(n)
                if b.exists && b.isHittable && b.isEnabled { b.tap(); moves += 1; did = true; break }
            }
            if !did { did = pickRole() }
            if did && moves % 5 == 1 && shots < 5 { shots += 1; shot("\(tag)-move-\(moves)") }
            sleep(1)
        }
        note("\(tag): \(moves) presses in \(Int(seconds)) s of play")
    }

    @discardableResult
    private func pickRole() -> Bool {
        let chip = " AND NOT (label BEGINSWITH 'Ти' OR label BEGINSWITH 'Гравець')"
        let roles = ["Будівельник", "Переговник", "Аукціоніст", "Логіст", "Фінансист", "Мандрівник"]
        let card = cur.buttons.matching(
            NSPredicate(format: "(" + roles.map { "label CONTAINS '\($0)'" }.joined(separator: " OR ") + ")" + chip)
        ).firstMatch
        if card.exists && card.isHittable { card.tap(); return true }
        return false
    }

    // MARK: Safari and the Home Screen

    private func openSafari(_ address: String) {
        safari.terminate(); sleep(2)
        for _ in 0..<3 { safari.activate(); if safari.wait(for: .runningForeground, timeout: 60) { break } }
        sleep(5)
        guard let url = URL(string: address) else { return }
        safari.open(url)
        sleep(12)
        for skip in ["xmark.circle.fill", "Continue", "Not Now", "Close"] where safari.buttons[skip].exists { safari.buttons[skip].tap(); sleep(1) }
        note("Safari at \(address)")
    }

    private func addToHome(_ name: String, _ port: Int, _ tag: String) -> Bool {
        openSafari("http://localhost:\(port)/")
        shot("\(tag)-0-safari")
        if !tap(["Share", "ShareButton"], in: safari, 5) {
            tree("\(tag)-0-safari")
            guard tap(["MoreMenuButton", "More", "Page Menu", "PageFormatMenuButton"], in: safari, 5) else { note("\(tag): no menu in Safari"); return false }
            sleep(2); shot("\(tag)-0-menu")
            guard tap(["Share", "ShareButton"], in: safari, 5) else { note("\(tag): no «Share» in Safari"); return false }
        }
        sleep(3); shot("\(tag)-0-share")
        let add = named(safari, "Add to Home Screen")
        for i in 0..<6 where !(add.exists && add.isHittable) {
            if i == 1 { _ = tap(["View More", "More"], in: safari, 1) }
            safari.swipeUp(); sleep(1)
        }
        guard add.exists else { note("\(tag): no «Add to Home Screen»"); tree("\(tag)-0-share"); return false }
        add.tap(); sleep(3); shot("\(tag)-0-add")
        guard tap(["Add"], in: safari, 10) else { note("\(tag): no «Add»"); return false }
        sleep(4)
        XCUIDevice.shared.press(.home); sleep(2)
        let icon = home.icons[name].firstMatch
        for _ in 0..<4 where !(icon.exists && icon.isHittable) { home.swipeLeft(); sleep(1) }
        shot("\(tag)-0-home")
        guard icon.exists else { note("\(tag): no icon «\(name)» on the Home Screen"); tree("\(tag)-0-home"); return false }
        icon.tap()
        for s in [1, 3, 8] { sleep(UInt32(s == 1 ? 1 : s == 3 ? 2 : 5)); shot("\(tag)-0-opening-\(s)s") }
        sleep(14)
        return true
    }

    // MARK: touches

    private func named(_ app: XCUIApplication, _ name: String) -> XCUIElement {
        app.descendants(matching: .any).matching(NSPredicate(format: "label == %@ OR identifier == %@", name, name)).firstMatch
    }

    private func tap(_ names: [String], in app: XCUIApplication, _ wait: TimeInterval) -> Bool {
        for n in names { let e = named(app, n); if e.waitForExistence(timeout: wait), e.isHittable { e.tap(); return true } }
        return false
    }

    /// WebKit gives a pressed or unpressed button (`aria-pressed`) as a switch.
    private func control(_ name: String) -> XCUIElement {
        cur.descendants(matching: .any)
            .matching(NSPredicate(format: "label CONTAINS %@ AND elementType IN %@", name,
                [XCUIElement.ElementType.button, .switch, .toggle, .link, .menuItem].map(\.rawValue))).firstMatch
    }

    private func text(_ part: String) -> XCUIElement {
        cur.staticTexts.matching(NSPredicate(format: "label CONTAINS[c] %@", part)).firstMatch
    }

    @discardableResult
    private func press(_ name: String, _ wait: TimeInterval = 30) -> Bool {
        let e = control(name)
        guard e.waitForExistence(timeout: wait) else { note("NOT ON THE SCREEN: «\(name)»"); shot("missing"); return false }
        if !e.isHittable { note("«\(name)» is there but cannot be touched, frame \(e.frame)"); shot("untouchable"); return false }
        let k = cur.keyboards.firstMatch
        if k.exists, k.frame.minY < e.frame.midY {
            note("«\(name)» \(e.frame) is UNDER THE KEYBOARD \(k.frame)"); shot("under-keyboard"); return false
        }
        e.tap()
        note("pressed «\(name)»")
        return true
    }

    private func pressLast(_ name: String) {
        let all = cur.buttons.matching(NSPredicate(format: "label == %@", name)).allElementsBoundByIndex.filter { $0.isHittable }
        guard let e = all.last else { note("NOT ON THE SCREEN: the last «\(name)»"); shot("missing"); return }
        e.tap()
    }

    /// The game's way back from a screen.
    private func back() {
        if !tap(["Назад"], in: cur, 5) { note("no «Назад» on this screen"); shot("no-back") }
        sleep(2)
    }

    private func bring(_ e: XCUIElement) {
        for _ in 0..<8 where e.exists && e.frame.midY > cur.frame.maxY - 170 { cur.swipeUp(velocity: .slow) }
        for _ in 0..<8 where e.exists && e.frame.midY < 130 { cur.swipeDown(velocity: .slow) }
    }

    /// A switch is drawn at the right end of its row; the element WebKit names may be a hidden one.
    private func touchRow(_ e: XCUIElement) {
        let f = e.frame
        if f.height < 1 || f.midY < 60 || f.midY > cur.frame.maxY - 60 { if e.isHittable { e.tap() }; return }
        let x = f.width > 30 ? f.midX : cur.frame.maxX - 48
        cur.coordinate(withNormalizedOffset: CGVector(dx: 0, dy: 0)).withOffset(CGVector(dx: x, dy: f.midY)).tap()
    }

    private func choose(_ list: String, _ option: String, _ tag: String) {
        let all = cur.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH %@", list)).allElementsBoundByIndex
            .filter { $0.elementType != .staticText }
        guard let f = all.first(where: { $0.elementType != .other }) ?? all.last else { note("\(tag): NO LIST «\(list)»"); look("\(tag)-no-list"); return }
        f.tap()
        let item = named(cur, option)
        _ = item.waitForExistence(timeout: 5)
        shot("\(tag)-list-\(list)-open")
        let menu = cur.collectionViews.firstMatch
        for _ in 0..<10 where !(item.exists && item.isHittable) && menu.exists { menu.swipeUp(velocity: .slow) }
        guard item.exists else { note("\(tag): THE LIST «\(list)» has no «\(option)» after the touch"); look("\(tag)-list-\(list)-failed"); return }
        item.tap(); sleep(1)
        note("\(tag): the list «\(list)» → «\(option)»; value now \("\(f.value ?? "nil")")")
    }

    private func keyboard(_ tag: String, _ field: XCUIElement, next: String?) {
        let k = cur.keyboards.firstMatch
        let shown = k.waitForExistence(timeout: 4)
        var line = "KEYBOARD at \(tag): shown \(shown)"
        if shown { line += ", its frame \(k.frame)" }
        let top = shown ? k.frame.minY : cur.frame.maxY
        line += ", the field \(field.frame) \(field.frame.maxY <= top ? "above" : "COVERED BY") the keyboard"
        if let next = next {
            let b = control(next)
            line += b.exists ? ", «\(next)» \(b.frame) \(b.frame.maxY <= top ? "above" : "COVERED BY") the keyboard" : ", «\(next)» is not there"
        }
        note(line)
        shot("keyboard-\(tag)")
    }

    /// There, and not under the keyboard: XCUITest calls a covered button touchable.
    private func free(_ e: XCUIElement) -> Bool {
        guard e.exists, e.isHittable else { return false }
        let k = cur.keyboards.firstMatch
        return !(k.exists && k.frame.minY < e.frame.midY)
    }

    private func hideKeyboard() {
        guard cur.keyboards.firstMatch.exists else { return }
        if !tap(["Done", "Готово"], in: cur, 2) { cur.typeText("\n") }
        sleep(1)
    }

    // MARK: what is kept

    private func note(_ line: String) {
        print("A5 \(line)")
        let stamp = ISO8601DateFormatter().string(from: Date()).suffix(9)
        let data = ("\(stamp) \(line)\n").data(using: .utf8) ?? Data()
        let path = dir + "/ios.log"
        if let h = FileHandle(forWritingAtPath: path) { h.seekToEndOfFile(); h.write(data); h.closeFile() }
        else { _ = FileManager.default.createFile(atPath: path, contents: data) }
    }

    private func stamp() -> String { String(format: "%06d", Int(Date().timeIntervalSince1970) % 1_000_000) }

    private func shot(_ name: String) {
        let screen = XCUIScreen.main.screenshot()
        let file = "\(dir)/shots/\(stamp())-\(name).png"
        if !FileManager.default.createFile(atPath: file, contents: screen.pngRepresentation) {
            let p = XCTAttachment(screenshot: screen); p.name = name; p.lifetime = .keepAlways; add(p)
        }
    }

    private func tree(_ name: String) {
        let text = cur.debugDescription
        if !FileManager.default.createFile(atPath: "\(dir)/trees/\(stamp())-\(name).txt", contents: text.data(using: .utf8)) {
            let t = XCTAttachment(string: text); t.name = "\(name)-tree.txt"; t.lifetime = .keepAlways; add(t)
        }
    }

    private func look(_ name: String) { shot(name); tree(name) }

    /// A question to the helper on the Mac (audit-friend.ts): the friend's browser and the stand.
    private func ask(_ what: String, _ wait: TimeInterval = 120) -> String {
        Self.asked += 1
        let base = "\(dir)/cmd/\(stamp())-\(Self.asked)"
        _ = FileManager.default.createFile(atPath: base + ".cmd", contents: what.data(using: .utf8))
        let end = Date().addingTimeInterval(wait)
        while Date() < end {
            if let out = try? String(contentsOfFile: base + ".out", encoding: .utf8) {
                let answer = out.trimmingCharacters(in: .whitespacesAndNewlines)
                note("asked the Mac «\(what.prefix(12))»: \(what.hasPrefix("code") ? "\(answer.count) chars" : answer)")
                return answer
            }
            Thread.sleep(forTimeInterval: 0.5)
        }
        note("NO ANSWER from the Mac to «\(what)»")
        return ""
    }
}
