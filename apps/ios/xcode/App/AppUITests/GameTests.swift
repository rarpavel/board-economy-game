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
        press("Українська", within: slow)
        shot("1-age")
        choose("Місяць", "березень")
        choose("Рік", "2000")
        press("Далі")
        shot("2-nick")
        press("Далі")
        press("Так, почати навчальну партію")
        see(text("Мета"), within: slow)
        shot("3-match")

        app.terminate()
        app.launch()
        XCTAssertTrue(
            text("Мета").waitForExistence(timeout: slow) || button("Повернутися").exists || button("Грати").exists,
            "the match or the hub, not the first steps")
        XCTAssertFalse(button("Українська").exists, "the guest is kept after a restart")
        shot("4-restart")
    }

    /// An invite link opens the app at that room.
    func test2InviteLink() throws {
        app.launch()
        app.open(try XCTUnwrap(URL(string: "com.ralevio.rollisle://open/r/ABCDEF")))
        sleep(10)
        shot("5-link")
    }

    /// The server speaks a newer protocol: the client in the app goes on as the site's, with the same player.
    func test3OldAppNewServer() {
        app.launch()
        see(button("Грати"), within: slow)
        startMatchWithBots()
        // The app's own client is refused here, so the match can only come from the site's.
        see(button("Грати").exists ? button("Грати") : button("Меню"), within: slow)
        sleep(15)
        shot("6-moved-to-site")
        XCTAssertFalse(button("Українська").exists, "the same player on the site's client")
        if button("Грати").exists { startMatchWithBots() }
        see(button("Меню"), within: slow)
        shot("7-match-on-site")
    }

    // MARK: - Steps

    private func startMatchWithBots() {
        press("Грати")
        shot("play-sheet")
        press("Почати")
    }

    private func button(_ name: String) -> XCUIElement {
        app.buttons.matching(NSPredicate(format: "label CONTAINS[c] %@", name)).firstMatch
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

    private func choose(_ list: String, _ option: String) {
        let field = app.descendants(matching: .any)
            .matching(NSPredicate(format: "label CONTAINS[c] %@", list)).allElementsBoundByIndex
            .first { [.popUpButton, .button, .comboBox, .other].contains($0.elementType) && $0.isHittable }
        guard let field else { return fail("no list \(list)") }
        field.tap()
        press(option)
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
