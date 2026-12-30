import XCTest

/// A player's first evening in the simulator, against a server on this machine (.github/workflows/apps-ios.yml).
/// The names of the tests give their order: each goes on from the guest the one before left in the app.
final class GameTests: XCTestCase {
    private let app = XCUIApplication()
    /// A cold simulator draws its first page slowly.
    private let slow: TimeInterval = 90

    override func setUp() {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(uk)"]
    }

    /// The first steps and the first match with bots, then the same player after the app was closed.
    func test1FirstMatchAndRestart() {
        app.launch()
        firstSteps()
        press("Так, почати навчальну партію", until: text("Мета"))
        press("Кинути")
        see(text("Раунд"))
        sleep(6)
        shot("3-match")

        app.terminate()
        app.launch()
        // The hub knows this guest's match, so it is the same one.
        see(button("Повернутися в партію"), within: slow)
        shot("4-restart")
    }

    /// An invite link opens the app at that room.
    func test2InviteLink() throws {
        app.launch()
        app.open(try XCTUnwrap(URL(string: "com.ralevio.rollisle://open/r/ABCDEF")))
        // The room does not exist, and the guest's own match still runs: the hub says why it did not open.
        see(text("Посилання друга"), within: slow)
        shot("5-link")
        // Only a page that can buzz shows this switch, so the shell's script works.
        press("Налаштування", until: text("Вібрація"))
        shot("5-settings")
    }

    /// «Тема»: light at first also on a dark phone; «as in the system» follows the phone while the game is open, and holds
    /// after a restart.
    func test2ThemeOfTheSystem() {
        phone(dark: true)
        app.launch()
        openSettings()
        XCTAssertFalse(isDark(), "light until the player chooses")
        shot("8-theme-light-on-dark-phone")
        // WebKit names a list by its caption and its choice.
        let theme = app.descendants(matching: .any)
            .matching(NSPredicate(format: "label == %@", "Тема Світла")).firstMatch
        for _ in 0..<8 where !(theme.exists && theme.isHittable) { app.swipeUp(velocity: .slow) }
        see(theme)
        theme.tap()
        let system = app.descendants(matching: .any)
            .matching(NSPredicate(format: "label == %@", "Як у системі"))
        see(system.firstMatch)
        // «Анімації» above shows the same words: the list of the theme is the lowest.
        system.allElementsBoundByIndex.filter(\.isHittable).max { $0.frame.minY < $1.frame.minY }?.tap()
        expect(dark: true, "dark with the phone")
        shot("8-theme-dark")
        phone(dark: false)
        expect(dark: false, "light again with the phone")
        shot("8-theme-light")
        phone(dark: true)
        app.terminate()
        app.launch()
        openSettings()
        expect(dark: true, "still dark after a restart")
        phone(dark: false)
    }

    /// The server speaks a newer protocol: the client in the app goes on as the site's, with the same player.
    /// That server keeps nothing of the first one, so the player starts over, still in the app's own client.
    func test3OldAppNewServer() {
        app.launch()
        firstSteps()
        startMatchWithBots()
        // Refused: the site's client opens on its hub, past the first steps, because it is the same guest.
        sleep(20)
        shot("6-on-the-site")
        XCTAssertFalse(button("Українська").exists, "the same player on the site's client")
        // Only the site's client speaks this server's protocol.
        startMatchWithBots()
        see(text("Раунд"), within: slow)
        shot("7-match")
    }

    // Without a network and without the server (the workflow takes both away): the matches that run on the phone. Three
    // short tests, because the Mac cannot be away from GitHub for long.

    func test4OfflineBots() {
        app.launch()
        openPlay(until: "Грати на цьому пристрої", within: slow)
        shot("9-offline-play")
        // Only a page that knows it has no network leaves the ordinary button out.
        XCTAssertFalse(button("Почати з ботами").exists, "the app knows there is no network")
        press("Грати на цьому пристрої", until: text("Обери роль"))
        pickRole()
        press("Кинути", within: slow)
        see(text("Раунд"))
        sleep(6)
        shot("9-offline-bots")
        done("bots")

        app.terminate()
        app.launch()
        press("Продовжити", until: button("Обмін"), within: slow)
        shot("9-offline-again")
        done("goes on after a restart")
    }

    func test4OfflineChallenges() {
        // The first «Почати» of the list is the challenge of the day, the second the first of the six.
        for (index, name) in ["day", "six"].enumerated() {
            app.terminate()
            app.launch()
            openPlay(until: "Обрати випробування", within: slow)
            let starts = controls.matching(NSPredicate(format: "label == %@", "Почати"))
            press("Обрати випробування", until: starts.firstMatch)
            let start = starts.element(boundBy: index)
            see(start)
            shot("9-offline-challenges")
            bring(start)
            start.tap()
            // Only the goal in the match counts the rounds so; it is one element with the goal's words.
            see(
                app.descendants(matching: .any)
                    .matching(NSPredicate(format: "label CONTAINS %@", "Раунд 1 з")).firstMatch, within: slow)
            shot("9-offline-challenge-\(name)")
            done("challenge: \(name)")
        }
    }

    func test4OfflineTogether() {
        app.launch()
        openPlay(until: "Зібрати гравців", within: slow)
        press("Зібрати гравців", until: button("Почати партію"))
        shot("9-offline-together")
        press("Почати партію", until: text("Передай телефон"))
        for _ in 0..<2 {
            see(button("Це я"))
            sleep(1)
            press("Це я", until: text("Обери роль"))
            pickRole()
        }
        // The one who picked last may be the first to move: then the phone stays with them.
        let next = controls.matching(NSPredicate(format: "label CONTAINS 'Це я' OR label CONTAINS 'Кинути'"))
        see(next.firstMatch)
        shot("9-offline-two-people")
        done("two people on one phone")
    }

    // MARK: - Steps

    /// A line for the log: which part of a long test passed.
    private func done(_ what: String) {
        print("offline ok: \(what)")
    }

    private func pickRole() {
        // The players' chips name the roles already picked.
        let chip = " AND NOT (label BEGINSWITH 'Ти' OR label BEGINSWITH 'Гравець')"
        let roles = ["Будівельник", "Переговник", "Аукціоніст", "Логіст", "Фінансист", "Мандрівник"]
        let card = app.buttons.matching(
            NSPredicate(format: "(" + roles.map { "label CONTAINS '\($0)'" }.joined(separator: " OR ") + ")" + chip)
        ).firstMatch
        see(card)
        card.tap()
    }

    /// The ways to play, scrolled to the button that is looked for.
    private func openPlay(until name: String, within seconds: TimeInterval = 30) {
        see(button("Грати"), within: seconds)
        // The hub's big button and its tab both begin with this name; the tab only stays on the hub.
        for play in controls.matching(NSPredicate(format: "label BEGINSWITH %@", "Грати")).allElementsBoundByIndex {
            play.tap()
            if button(name).waitForExistence(timeout: 5) { break }
        }
        see(button(name))
        bring(button(name))
    }

    /// Scrolled well into view: a button cut by the lower edge counts as hittable, but a press misses it.
    private func bring(_ element: XCUIElement) {
        for _ in 0..<8 where !(element.isHittable && element.frame.maxY < app.frame.maxY - 60) {
            app.swipeUp(velocity: .slow)
        }
    }

    private func firstSteps() {
        press("Українська", until: text("Місяць"), within: slow)
        shot("1-age")
        choose("Місяць", "березень")
        choose("Рік", "2000")
        press("Далі", until: text("Як тебе звати"))
        shot("2-nick")
        press("Далі")
    }

    private func startMatchWithBots() {
        // The question about statistics pushes the button off a phone's screen.
        if button("Не зараз").waitForExistence(timeout: 15) { button("Не зараз").tap() }
        see(button("Грати"))
        shot("play")
        // The hub's big button and its tab both begin with this name; the tab only stays on the hub.
        for play in controls.matching(NSPredicate(format: "label BEGINSWITH %@", "Грати")).allElementsBoundByIndex {
            play.tap()
            if button("Почати з ботами").waitForExistence(timeout: 5) { break }
        }
        press("Почати з ботами")
    }

    private func openSettings() {
        press("Налаштування", until: text("Вібрація"), within: slow)
    }

    /// The Mac switches the phone's theme: apps-ios.yml watches this file. `XCUIDevice.appearance` is ignored on the
    /// simulator's first boot, and once asked it keeps `simctl` from switching too.
    private func phone(dark: Bool) {
        let theme = dark ? "dark" : "light"
        do {
            try theme.write(toFile: "/tmp/rollisle-appearance", atomically: true, encoding: .utf8)
        } catch { return XCTFail("the Mac does not hear: \(error)") }
        for _ in 0..<90 {
            if (try? String(contentsOfFile: "/tmp/rollisle-appearance-now", encoding: .utf8)) == theme { return }
            sleep(1)
        }
        XCTFail("the Mac did not switch the phone")
    }

    private func expect(dark: Bool, _ what: String) {
        for _ in 0..<10 where isDark() != dark { sleep(1) }
        if isDark() != dark { fail(what) }
    }

    /// The page beside the cards: its left edge, half way down.
    private func isDark() -> Bool {
        guard let screen = XCUIScreen.main.screenshot().image.cgImage,
            let point = screen.cropping(to: CGRect(x: 6, y: screen.height / 2, width: 1, height: 1)),
            let context = CGContext(
                data: nil, width: 1, height: 1, bitsPerComponent: 8, bytesPerRow: 4,
                space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)
        else { return false }
        context.draw(point, in: CGRect(x: 0, y: 0, width: 1, height: 1))
        guard let pixel = context.data?.assumingMemoryBound(to: UInt8.self) else { return false }
        return Int(pixel[0]) + Int(pixel[1]) + Int(pixel[2]) < 3 * 100
    }

    /// WebKit gives a pressed or unpressed button (`aria-pressed`) as a switch.
    private var controls: XCUIElementQuery {
        let types: [XCUIElement.ElementType] = [.button, .switch, .toggle, .link, .menuItem]
        return app.descendants(matching: .any)
            .matching(NSPredicate(format: "elementType IN %@", types.map(\.rawValue)))
    }

    private func button(_ name: String) -> XCUIElement {
        controls.matching(NSPredicate(format: "label CONTAINS %@", name)).firstMatch
    }

    private func text(_ part: String) -> XCUIElement {
        app.staticTexts.matching(NSPredicate(format: "label CONTAINS[c] %@", part)).firstMatch
    }

    private func see(_ element: XCUIElement, within seconds: TimeInterval = 30) {
        if element.waitForExistence(timeout: seconds) { return }
        fail("not on the screen: \(element)")
    }

    private func press(_ name: String, within seconds: TimeInterval = 30) {
        see(button(name), within: seconds)
        button(name).tap()
    }

    /// A press can miss on a busy Mac: the page is drawn before it listens, or moves under the finger.
    private func press(_ name: String, until next: XCUIElement, within seconds: TimeInterval = 30) {
        press(name, within: seconds)
        for _ in 0..<5 {
            if next.waitForExistence(timeout: 15) { return }
            if button(name).exists { button(name).tap() }
        }
        see(next, within: slow)
    }

    private func choose(_ list: String, _ option: String) {
        // A list and its caption have the same name.
        let named = app.descendants(matching: .any)
            .matching(NSPredicate(format: "label == %@", list)).allElementsBoundByIndex
            .filter { $0.elementType != .staticText }
        guard let field = named.first(where: { $0.elementType != .other }) ?? named.last else {
            return fail("no list \(list)")
        }
        field.tap()
        let item = app.descendants(matching: .any).matching(NSPredicate(format: "label == %@", option)).firstMatch
        _ = item.waitForExistence(timeout: 5)
        shot("list-\(option)")
        // A long list opens as a menu that scrolls.
        let menu = app.collectionViews.firstMatch
        for _ in 0..<8 where !(item.exists && item.isHittable) && menu.exists { menu.swipeUp(velocity: .slow) }
        see(item)
        item.tap()
    }

    private func fail(_ what: String) {
        shot("failed")
        let tree = XCTAttachment(string: app.debugDescription)
        tree.name = "tree.txt"
        tree.lifetime = .keepAlways
        add(tree)
        XCTFail(what)
    }

    private func shot(_ name: String) {
        let picture = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        picture.name = name
        picture.lifetime = .keepAlways
        add(picture)
    }
}
