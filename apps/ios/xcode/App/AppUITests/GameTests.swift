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
        press("Так, почати навчальну партію")
        see(text("Мета"), within: slow)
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
        see(button("Меню"), within: slow)
        shot("7-match")
    }

    // MARK: - Steps

    private func firstSteps() {
        press("Українська", within: slow)
        shot("1-age")
        choose("Місяць", "березень")
        choose("Рік", "2000")
        press("Далі")
        see(text("Як тебе звати"))
        shot("2-nick")
        press("Далі")
    }

    private func startMatchWithBots() {
        // The question about statistics pushes the button off a phone's screen.
        if button("Не зараз").waitForExistence(timeout: 15) { button("Не зараз").tap() }
        press("Грати")
        shot("play")
        press("Почати з ботами")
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
