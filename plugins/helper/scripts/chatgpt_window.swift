// Prints what you typed in the ChatGPT chats open on screen, as JSON: [{"title": ..., "said": [...], "links": [...]}].
// links: the web links shown in the chat, yours and in the replies.
// Read the way a screen reader reads: no clicks, no screenshots, no AI. Only windows showing a
// ChatGPT chat (with the "Ask ChatGPT" box) count; Codex chats are read from ~/.codex instead.
import AppKit
import ApplicationServices

func attr(_ e: AXUIElement, _ name: String) -> AnyObject? {
  var value: AnyObject?
  return AXUIElementCopyAttributeValue(e, name as CFString, &value) == .success ? value : nil
}
func children(_ e: AXUIElement) -> [AXUIElement] { (attr(e, kAXChildrenAttribute) as? [AXUIElement]) ?? [] }
func classes(_ e: AXUIElement) -> [String] { (attr(e, "AXDOMClassList") as? [String]) ?? [] }

var visited = 0
var links: [String] = []
func texts(_ e: AXUIElement, _ out: inout [String]) {
  visited += 1
  if visited > 40000 { return }
  if (attr(e, kAXRoleAttribute) as? String) == "AXStaticText", let v = attr(e, kAXValueAttribute) as? String { out.append(v) }
  for c in children(e) { texts(c, &out) }
}
// Your messages, in order, and whether this is a ChatGPT chat at all.
func scan(_ e: AXUIElement, _ said: inout [String], _ isChat: inout Bool, _ depth: Int) {
  visited += 1
  if visited > 40000 || depth > 80 { return }
  let role = attr(e, kAXRoleAttribute) as? String ?? ""
  if role == "AXMenu" { return }
  if role == "AXLink", let url = attr(e, "AXURL") as? URL, url.scheme?.hasPrefix("http") == true { links.append(url.absoluteString) }
  if role == "AXTextArea", (attr(e, kAXDescriptionAttribute) as? String ?? "").hasPrefix("Ask ChatGPT") { isChat = true }
  if classes(e).contains("bg-user-message") {
    var parts: [String] = []
    texts(e, &parts)
    let text = parts.joined().trimmingCharacters(in: .whitespacesAndNewlines)
    if !text.isEmpty { said.append(text) }
    return
  }
  for c in children(e) { scan(c, &said, &isChat, depth + 1) }
}

var found: [[String: Any]] = []
for app in NSRunningApplication.runningApplications(withBundleIdentifier: "com.openai.codex") {
  let root = AXUIElementCreateApplication(app.processIdentifier)
  AXUIElementSetMessagingTimeout(root, 3)
  // The app's web content only shows itself to Accessibility once asked to.
  AXUIElementSetAttributeValue(root, "AXManualAccessibility" as CFString, kCFBooleanTrue)
  for window in (attr(root, kAXWindowsAttribute) as? [AXUIElement]) ?? [] {
    let title = (attr(window, kAXTitleAttribute) as? String ?? "").trimmingCharacters(in: .whitespaces)
    var said: [String] = []
    var isChat = false
    visited = 0
    links = []
    scan(window, &said, &isChat, 0)
    if isChat && !said.isEmpty && !title.isEmpty { found.append(["title": title, "said": said, "links": links]) }
  }
}
let data = try! JSONSerialization.data(withJSONObject: found)
print(String(data: data, encoding: .utf8)!)
