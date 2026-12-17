import AppKit

final class Fixture: NSObject, NSApplicationDelegate {
    private var window: NSWindow?

    func applicationDidFinishLaunching(_ notification: Notification) {
        let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 360, height: 150),
                              styleMask: [.titled, .closable], backing: .buffered, defer: false)
        self.window = window
        window.title = "Voice automation benchmark form"
        window.center()
        let music = NSButton(checkboxWithTitle: "Music", target: nil, action: nil)
        music.frame = NSRect(x: 24, y: 92, width: 280, height: 25)
        let entry = NSTextField(frame: NSRect(x: 24, y: 46, width: 310, height: 25))
        entry.setAccessibilityLabel("Full name")
        entry.placeholderString = "Full name"
        window.contentView?.addSubview(music)
        window.contentView?.addSubview(entry)
        window.makeKeyAndOrderFront(nil)
        if #available(macOS 14, *) { NSApp.activate() }
        if CommandLine.arguments.count == 2 {
            let path = URL(fileURLWithPath: CommandLine.arguments[1])
            try? String(ProcessInfo.processInfo.processIdentifier).write(to: path, atomically: true, encoding: .utf8)
        }
    }
}

let fixture = Fixture()
let app = NSApplication.shared
app.delegate = fixture
app.setActivationPolicy(.regular)
app.run()
