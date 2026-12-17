import AppKit
import ApplicationServices
import Foundation
import ScreenCaptureKit

func attribute(_ element: AXUIElement, _ name: String) -> CFTypeRef? {
    var value: CFTypeRef?
    return AXUIElementCopyAttributeValue(element, name as CFString, &value) == .success ? value : nil
}

func node(_ value: CFTypeRef?) -> AXUIElement? {
    guard let value, CFGetTypeID(value) == AXUIElementGetTypeID() else { return nil }
    return (value as! AXUIElement)
}

func text(_ element: AXUIElement, _ name: String) -> String {
    (attribute(element, name) as? String) ?? ""
}

func bounds(_ element: AXUIElement) -> [String: Int]? {
    guard let position = attribute(element, "AXPosition"), CFGetTypeID(position) == AXValueGetTypeID(),
          let size = attribute(element, "AXSize"), CFGetTypeID(size) == AXValueGetTypeID() else { return nil }
    var point = CGPoint.zero
    var dimensions = CGSize.zero
    guard AXValueGetValue(position as! AXValue, .cgPoint, &point),
          AXValueGetValue(size as! AXValue, .cgSize, &dimensions),
          [point.x, point.y, dimensions.width, dimensions.height].allSatisfy({ $0.isFinite && abs($0) < 100_000 }),
          dimensions.width > 0, dimensions.height > 0 else { return nil }
    return ["x": Int(point.x), "y": Int(point.y), "w": Int(dimensions.width), "h": Int(dimensions.height)]
}

struct Control {
    let element: AXUIElement
    let record: [String: Any]
}

let roles = [
    "AXButton": "button", "AXCheckBox": "checkbox", "AXRadioButton": "radiobutton",
    "AXLink": "link", "AXTextField": "edit", "AXTextArea": "textarea", "AXSearchField": "search",
    "AXPopUpButton": "button", "AXMenuButton": "button", "AXMenuItem": "menuitem",
]
let editable = ["edit", "textarea", "search"]

func inspect(_ root: AXUIElement) -> ([Control], String) {
    var pending = [(root, "0", 0)]
    var controls = [Control]()
    var context = [String]()
    var count = 0
    while !pending.isEmpty && count < 400 {
        let (element, path, depth) = pending.removeLast()
        count += 1
        let role = text(element, "AXRole")
        let password = text(element, "AXSubrole") == "AXSecureTextField"
        var label = ["AXTitle", "AXDescription", "AXPlaceholderValue"].lazy
            .map { text(element, $0) }.first { !$0.isEmpty } ?? ""
        if label.isEmpty, let title = node(attribute(element, "AXTitleUIElement")) {
            label = text(title, "AXValue")
        }
        if role == "AXStaticText", context.count < 80 {
            context.append(String(text(element, "AXValue").prefix(240)))
        }
        if let kind = roles[role], let frame = bounds(element), !label.isEmpty || editable.contains(kind) {
            var settable = DarwinBoolean(false)
            let writable = editable.contains(kind) && !password &&
                AXUIElementIsAttributeSettable(element, "AXValue" as CFString, &settable) == .success && settable.boolValue
            var record: [String: Any] = [
                "id": path, "label": String(label.prefix(300)), "type": kind, "bounds": frame,
                "disabled": (attribute(element, "AXEnabled") as? Bool) == false,
                "visible": (attribute(element, "AXHidden") as? Bool) != true,
                "password": password, "readOnly": editable.contains(kind) && !writable,
            ]
            if editable.contains(kind) && !password { record["value"] = text(element, "AXValue") }
            if kind == "checkbox" || kind == "radiobutton" {
                record["checked"] = (attribute(element, "AXValue") as? NSNumber)?.intValue == 1
            }
            controls.append(Control(element: element, record: record))
        }
        if depth < 18, let children = attribute(element, "AXChildren") as? [AXUIElement] {
            for (index, child) in children.prefix(100).enumerated().reversed() {
                pending.append((child, "\(path)/\(index)", depth + 1))
            }
        }
    }
    return (controls, context.joined(separator: "\n"))
}

func failure(_ reason: String) -> [String: Any] { ["ok": false, "error": reason] }

@available(macOS 14, *)
func captureWindow(pid: pid_t, title: String, frame: [String: Int]) async -> [String: Any]? {
    guard CGPreflightScreenCaptureAccess(),
          let content = try? await SCShareableContent.excludingDesktopWindows(true, onScreenWindowsOnly: true) else { return nil }
    let candidates = content.windows.filter { window in
        let rect = window.frame
        return window.owningApplication?.processID == pid && window.title == title &&
            abs(rect.minX - CGFloat(frame["x"] ?? 0)) < 3 && abs(rect.minY - CGFloat(frame["y"] ?? 0)) < 3 &&
            abs(rect.width - CGFloat(frame["w"] ?? 0)) < 3 && abs(rect.height - CGFloat(frame["h"] ?? 0)) < 3
    }
    guard candidates.count == 1, let window = candidates.first,
          NSWorkspace.shared.frontmostApplication?.processIdentifier == pid else { return nil }
    let scale = min(1, 1440 / max(window.frame.width, window.frame.height))
    let config = SCStreamConfiguration()
    config.width = max(1, Int(window.frame.width * scale))
    config.height = max(1, Int(window.frame.height * scale))
    config.showsCursor = false
    guard let cgImage = try? await SCScreenshotManager.captureImage(
        contentFilter: SCContentFilter(desktopIndependentWindow: window), configuration: config),
        let image = NSBitmapImageRep(cgImage: cgImage).representation(using: .jpeg, properties: [.compressionFactor: 0.7]),
        NSWorkspace.shared.frontmostApplication?.processIdentifier == pid else { return nil }
    return ["mimeType": "image/jpeg", "data": image.base64EncodedString(), "width": cgImage.width,
            "height": cgImage.height, "bounds": frame]
}

func main(_ request: [String: Any]) async -> [String: Any] {
    guard AXIsProcessTrusted() else {
        return failure("Enable Sakhi accessibility access in System Settings → Privacy & Security → Accessibility.")
    }
    guard let application = NSWorkspace.shared.frontmostApplication,
          !["com.openai.chat", "com.openai.codex", "com.sakhi.desktop", "com.github.Electron"]
            .contains(application.bundleIdentifier ?? ""),
          !(application.localizedName ?? "").lowercased().hasPrefix("sakhi") else {
        return failure("Bring the app you want to control to the front.")
    }
    let app = AXUIElementCreateApplication(application.processIdentifier)
    AXUIElementSetMessagingTimeout(app, 0.25)
    guard let window = node(attribute(app, "AXFocusedWindow")), let frame = bounds(window) else {
        return failure("The foreground Mac app has no accessible focused window.")
    }
    let pid = String(application.processIdentifier)
    let title = text(window, "AXTitle")
    let anchor = [text(window, "AXIdentifier"), title, String(frame["x"] ?? 0), String(frame["y"] ?? 0),
                  String(frame["w"] ?? 0), String(frame["h"] ?? 0)].joined(separator: "\u{1f}")
    let (controls, context) = inspect(window)
    guard let op = request["op"] as? String else { return failure("Missing accessibility operation.") }
    if op == "snapshot" {
        var snapshot: [String: Any] = ["ok": true, "title": title, "window": pid, "documentId": anchor,
            "viewport": frame, "via": "mac-accessibility", "controls": controls.map(\.record), "text": context]
        if let focused = node(attribute(app, "AXFocusedUIElement")),
           let entry = controls.first(where: { CFEqual($0.element, focused) }) {
            snapshot["focusedControl"] = entry.record
        }
        if request["capture"] as? Bool == true, #available(macOS 14, *),
           !controls.contains(where: { $0.record["password"] as? Bool == true }),
           let image = await captureWindow(pid: application.processIdentifier, title: title, frame: frame),
           let current = node(attribute(app, "AXFocusedWindow")), CFEqual(current, window), bounds(current) == frame {
            snapshot["image"] = image
        }
        return snapshot
    }
    guard request["window"] as? String == pid, request["documentId"] as? String == anchor,
          let current = controls.first(where: { $0.record["id"] as? String == request["id"] as? String }),
          let kind = current.record["type"] as? String,
          kind == request["type"] as? String, current.record["label"] as? String == request["label"] as? String,
          current.record["bounds"] as? [String: Int] == request["bounds"] as? [String: Int],
          current.record["password"] as? Bool == false, current.record["disabled"] as? Bool == false,
          current.record["visible"] as? Bool == true,
          NSWorkspace.shared.frontmostApplication?.processIdentifier == application.processIdentifier,
          let liveWindow = node(attribute(app, "AXFocusedWindow")), CFEqual(liveWindow, window) else {
        return failure("The application or target changed. No input was sent.")
    }
    if op == "click" {
        guard AXUIElementPerformAction(current.element, "AXPress" as CFString) == .success else {
            return failure("The Mac control did not confirm the press. Check the app before trying again.")
        }
        if ["checkbox", "radiobutton"].contains(kind),
           let value = attribute(current.element, "AXValue") as? NSNumber,
           let previous = current.record["checked"] as? Bool {
            let checked = value.intValue == 1
            var updated = current.record
            updated["checked"] = checked
            return ["ok": true, "verified": checked != previous, "after": updated]
        }
        return ["ok": true]
    }
    guard op == "fill", editable.contains(kind), current.record["readOnly"] as? Bool == false,
          let value = request["value"] as? String, let previous = request["previousValue"] as? String,
          text(current.element, "AXValue") == previous else {
        return failure("That Mac field is read-only, unsupported or changed before input.")
    }
    guard AXUIElementSetAttributeValue(current.element, "AXValue" as CFString, value as CFString) == .success else {
        return failure("The Mac field did not confirm the change. Check the app before trying again.")
    }
    let actual = text(current.element, "AXValue")
    var updated = current.record
    updated["value"] = actual
    return ["ok": true, "verified": actual == value, "after": updated]
}

let input = FileHandle.standardInput.readDataToEndOfFile()
let request = (try? JSONSerialization.jsonObject(with: input)) as? [String: Any]
let response: [String: Any]
if let request { response = await main(request) }
else { response = failure("Invalid accessibility request.") }
if let data = try? JSONSerialization.data(withJSONObject: response) {
    FileHandle.standardOutput.write(data)
}
