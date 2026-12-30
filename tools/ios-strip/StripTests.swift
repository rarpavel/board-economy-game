import XCTest

/// Throwaway check (З1031): the game added to the Home Screen from Safari and opened from its icon.
final class StripTests: XCTestCase {
    private let safari = XCUIApplication(bundleIdentifier: "com.apple.mobilesafari")
    private let home = XCUIApplication(bundleIdentifier: "com.apple.springboard")
    private let web = XCUIApplication(bundleIdentifier: "com.apple.webapp")

    override func setUp() { continueAfterFailure = false }

    func test0Warm() {
        for _ in 0..<3 { safari.activate(); if safari.wait(for: .runningForeground, timeout: 60) { break } }
        safari.open(URL(string: "http://localhost:4179/")!); sleep(25)
        for x in ["xmark.circle.fill", "Continue", "Close"] { _ = tap([x], in: safari, 3) }
        shot("warm")
    }
    func test2Old() { onboard("Old", 4173); walk("Old", "Грати", "Профіль", "Почати з ботами") }
    func test3Dark() { onboard("Dark", 4175); walk("Dark", "Грати", "Профіль", "Почати з ботами") }

    private func onboard(_ name: String, _ port: Int) { steps(name, port); press("Далі"); sleep(8); shot("\(name)-4-hub") }

    /// The match is given up through the menu, so its results open; then a rematch.
    private func results(_ name: String) {
        let role = web.buttons.matching(NSPredicate(format: "label CONTAINS %@", "Працює сама")).firstMatch
        if role.waitForExistence(timeout: 3), role.isHittable { role.tap() }
        sleep(12); shot("\(name)-8-match")
        // WebKit gives a button with aria-haspopup as «other», which press() leaves out.
        for i in 1...4 {
            guard tap(["Меню"], in: web, 10) else { return fail("no Меню", web) }
            sleep(4); shot("\(name)-9-menu\(i)")
            _ = tap(["Закрити меню"], in: web, 5); sleep(2)
        }
        guard tap(["Меню"], in: web, 10) else { return fail("no Меню", web) }
        sleep(6); shot("\(name)-10-menu"); tree(web, "\(name)-menu")
        pressLast("Здатися"); sleep(3); shot("\(name)-11-confirm")
        pressLast("Здатися"); sleep(4); shot("\(name)-12-results-early")
        sleep(14); shot("\(name)-13-results"); tree(web, "\(name)-results")
        web.swipeUp(); sleep(2); shot("\(name)-14-results-scrolled")
        web.swipeUp(); sleep(2); shot("\(name)-15-results-end")
        press("На головну"); sleep(6); shot("\(name)-16-hub-after")
    }
    private func pressLast(_ name: String) {
        let all = web.buttons.matching(NSPredicate(format: "label == %@", name)).allElementsBoundByIndex.filter { $0.isHittable }
        guard let e = all.last else { return fail("no last \(name)", web) }
        e.tap()
    }

    private func walk(_ name: String, _ play: String, _ profile: String, _ start: String) {
        if tap([profile], in: web, 5) { sleep(4); shot("\(name)-5-profile"); _ = tap([play], in: web, 5); sleep(3); shot("\(name)-6-back") }
        tree(web, "\(name)-hub")
        let all = web.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", play)).allElementsBoundByIndex
        if let big = all.max(by: { $0.frame.width < $1.frame.width }) { big.tap() }
        sleep(3); shot("\(name)-7-sheet"); tree(web, "\(name)-sheet")
        press(start); sleep(5); shot("\(name)-8-role"); results(name)
    }

    private func steps(_ name: String, _ port: Int) {
        open(name, port)
        shot("\(name)-1-language")
        press("Українська"); sleep(3)
        shot("\(name)-2-age")
        choose("Місяць", "березень"); choose("Рік", "2000")
        press("Далі"); sleep(4)
        shot("\(name)-3-nick")
    }

    private func open(_ name: String, _ port: Int) {
        safari.activate()
        safari.open(URL(string: "http://localhost:\(port)/")!)
        sleep(12)
        for skip in ["xmark.circle.fill", "Continue", "Not Now"] where safari.buttons[skip].exists { safari.buttons[skip].tap(); sleep(1) }
        shot("\(name)-0-safari")
        if !tap(["Share", "ShareButton"], in: safari, 5) {
            tree(safari, "\(name)-safari")
            guard tap(["MoreMenuButton", "More", "Page Menu", "PageFormatMenuButton"], in: safari, 5) else { return fail("no menu", safari) }
            sleep(2); shot("\(name)-0-menu")
            guard tap(["Share", "ShareButton"], in: safari, 5) else { return fail("no share", safari) }
        }
        sleep(3); shot("\(name)-0-share")
        let add = named(safari, "Add to Home Screen")
        for i in 0..<6 where !(add.exists && add.isHittable) {
            if i == 1 { _ = tap(["View More", "More"], in: safari, 1) }
            safari.swipeUp(); sleep(1)
        }
        guard add.exists else { return fail("no add to home", safari) }
        add.tap(); sleep(3); shot("\(name)-0-add")
        guard tap(["Add"], in: safari, 10) else { return fail("no Add", safari) }
        sleep(4)
        XCUIDevice.shared.press(.home); sleep(2)
        let icon = home.icons[name].firstMatch
        for _ in 0..<4 where !(icon.exists && icon.isHittable) { home.swipeLeft(); sleep(1) }
        shot("\(name)-0-home")
        guard icon.exists else { return fail("no icon", home) }
        icon.tap(); sleep(22)
    }

    private func named(_ app: XCUIApplication, _ name: String) -> XCUIElement {
        app.descendants(matching: .any).matching(NSPredicate(format: "label == %@ OR identifier == %@", name, name)).firstMatch
    }
    private func tap(_ names: [String], in app: XCUIApplication, _ wait: TimeInterval) -> Bool {
        for n in names { let e = named(app, n); if e.waitForExistence(timeout: wait), e.isHittable { e.tap(); return true } }
        return false
    }
    private func press(_ name: String) {
        let e = web.descendants(matching: .any)
            .matching(NSPredicate(format: "label CONTAINS %@ AND elementType IN %@", name,
                [XCUIElement.ElementType.button, .switch, .toggle].map(\.rawValue))).firstMatch
        guard e.waitForExistence(timeout: 30) else { return fail("no \(name)", web) }
        e.tap()
    }
    private func choose(_ list: String, _ option: String) {
        let all = web.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH %@", list)).allElementsBoundByIndex
            .filter { $0.elementType != .staticText }
        guard let f = all.first(where: { $0.elementType != .other }) ?? all.last else { return fail("no list \(list)", web) }
        f.tap()
        let item = named(web, option)
        _ = item.waitForExistence(timeout: 5)
        for _ in 0..<10 where !(item.exists && item.isHittable) { web.collectionViews.firstMatch.swipeUp(velocity: .slow) }
        guard item.exists else { return fail("no \(option)", web) }
        item.tap(); sleep(1)
    }
    private func fail(_ what: String, _ app: XCUIApplication) { shot("failed"); tree(app, "failed"); XCTFail(what) }
    private func tree(_ app: XCUIApplication, _ name: String) {
        let t = XCTAttachment(string: app.debugDescription); t.name = "\(name)-tree.txt"; t.lifetime = .keepAlways; add(t)
    }
    private func shot(_ name: String) {
        let p = XCTAttachment(screenshot: XCUIScreen.main.screenshot()); p.name = name; p.lifetime = .keepAlways; add(p)
    }
}
