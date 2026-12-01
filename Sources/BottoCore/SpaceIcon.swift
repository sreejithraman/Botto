import Foundation

public struct SpaceIcon: Codable, Equatable, Sendable {
    public enum Origin: String, Codable, Sendable { case auto, chosen }

    public let svg: String
    public let color: String
    public let origin: Origin
    public let prompt: String?

    public nonisolated init(svg: String, color: String, origin: Origin, prompt: String? = nil) {
        self.svg = svg
        self.color = color
        self.origin = origin
        self.prompt = prompt
    }

    public nonisolated func sanitized() -> Self? {
        guard let svg = SpaceIconSVG.sanitize(svg),
              color.utf8.count == 7, color.utf8.first == 35,
              color.utf8.dropFirst().allSatisfy({ (48...57).contains($0) || (65...70).contains($0) || (97...102).contains($0) }),
              (prompt?.utf16.count ?? 0) <= 1000 else { return nil }
        return Self(svg: svg, color: color, origin: origin, prompt: prompt)
    }
}

public struct SpaceGlyph: Decodable, Identifiable, Sendable {
    public let id: String
    public let label: String
    public let svg: String
}

public enum SpaceGlyphs {
    public static let all: [SpaceGlyph] = {
        guard let url = Bundle.module.url(forResource: "SpaceGlyphs", withExtension: "json"),
              let data = try? Data(contentsOf: url) else { return [] }
        return (try? JSONDecoder().decode([SpaceGlyph].self, from: data)) ?? []
    }()
}

/// The W6 SVG subset. The parser works on bounded ASCII and never loads resources.
public enum SpaceIconSVG {
    public enum Kind: String, Sendable { case path, circle, rect, line, polyline }

    public struct Shape: Sendable {
        public let kind: Kind
        public let attributes: [String: String]
    }

    private struct Element {
        let name: String
        let paint: [String: String]
    }

    private nonisolated static let maxBytes = 2048
    private nonisolated static let root = #"<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">"#
    private nonisolated static let rootAttributes = [
        "xmlns": "http://www.w3.org/2000/svg", "viewBox": "0 0 24 24", "fill": "none", "stroke": "currentColor",
        "stroke-width": "2", "stroke-linecap": "round", "stroke-linejoin": "round",
    ]
    private nonisolated static let geometry = [
        "path": ["d"], "circle": ["cx", "cy", "r"], "rect": ["x", "y", "width", "height", "rx", "ry"],
        "line": ["x1", "y1", "x2", "y2"], "polyline": ["points"], "g": [],
    ]
    private nonisolated static let tag = try! NSRegularExpression(
        pattern: #"<(/?)([A-Za-z]+)((?:\s+[A-Za-z][A-Za-z0-9-]*\s*=\s*"[^"]*")*)\s*(/?)>"#
    )
    private nonisolated static let attribute = try! NSRegularExpression(pattern: #"\s+([A-Za-z][A-Za-z0-9-]*)\s*=\s*"([^"]*)""#)
    private nonisolated static let number = #"-?(?:[0-9]+\.?[0-9]*|\.[0-9]+)"#
    private nonisolated static let coordinate = try! NSRegularExpression(pattern: "^\(number)$")
    private nonisolated static let coordinates = try! NSRegularExpression(pattern: number)
    private nonisolated static let pathData = try! NSRegularExpression(pattern: #"^[MmLlHhVvCcSsQqTtAaZz0-9., \t\r\n-]+$"#)

    public nonisolated static func sanitize(_ svg: String) -> String? { decode(svg)?.svg }
    public nonisolated static func parse(_ svg: String) -> [Shape]? { decode(svg)?.shapes }

    private nonisolated static func decode(_ svg: String) -> (svg: String, shapes: [Shape])? {
        guard svg.utf8.count <= maxBytes,
              svg.utf8.allSatisfy({ $0 == 9 || $0 == 10 || $0 == 13 || ((32...126).contains($0) && $0 != 38) })
        else { return nil }
        let source = svg as NSString
        var stack: [Element] = []
        var result = root
        var shapes: [Shape] = []
        var seenRoot = false
        var elements = 0
        var offset = 0
        while offset < source.length {
            if [9, 10, 13, 32].contains(source.character(at: offset)) {
                offset += 1
                continue
            }
            let range = NSRange(location: offset, length: source.length - offset)
            guard let token = tag.firstMatch(in: svg, options: .anchored, range: range) else { return nil }
            offset = NSMaxRange(token.range)
            let closing = token.range(at: 1).length > 0
            let name = source.substring(with: token.range(at: 2))
            let rawAttributes = token.range(at: 3)
            let selfClosing = token.range(at: 4).length > 0
            if closing {
                guard rawAttributes.length == 0, !selfClosing, stack.popLast()?.name == name else { return nil }
                result += "</\(name)>"
                continue
            }
            var attributes: [String: String] = [:]
            var rendered = ""
            for match in attribute.matches(in: svg, range: rawAttributes) {
                let key = source.substring(with: match.range(at: 1))
                let value = source.substring(with: match.range(at: 2)).trimmingCharacters(in: .whitespacesAndNewlines)
                guard attributes.updateValue(value, forKey: key) == nil else { return nil }
                rendered += " \(key)=\"\(value)\""
            }
            if !seenRoot {
                guard name == "svg", !selfClosing, attributes.allSatisfy({ key, value in
                    rootAttributes[key] == (key == "viewBox" ? value.split(whereSeparator: \.isWhitespace).joined(separator: " ") : value)
                }) else { return nil }
                seenRoot = true
                stack.append(Element(name: name, paint: [:]))
                continue
            }
            elements += 1
            guard let parent = stack.last, parent.name == "svg" || parent.name == "g",
                  parent.name != "g" || name != "g", elements <= 12, let allowed = geometry[name],
                  attributes.allSatisfy({ validAttribute($0.key, value: $0.value, allowed: allowed) }),
                  allowed.allSatisfy({ $0 == "rx" || $0 == "ry" || attributes[$0] != nil }) else { return nil }
            let inherited = parent.paint.merging(attributes) { _, own in own }
            if let kind = Kind(rawValue: name) { shapes.append(Shape(kind: kind, attributes: inherited)) }
            result += "<\(name)\(rendered)\(selfClosing ? "/" : "")>"
            if !selfClosing { stack.append(Element(name: name, paint: inherited)) }
        }
        guard !shapes.isEmpty, stack.isEmpty, result.utf8.count <= maxBytes else { return nil }
        return (result, shapes)
    }

    private nonisolated static func validAttribute(_ key: String, value: String, allowed: [String]) -> Bool {
        if key == "fill" { return value == "none" || value == "currentColor" }
        if key == "stroke" { return value == "none" }
        guard allowed.contains(key) else { return false }
        if key == "points" {
            guard value.first != ",", value.last != "," else { return false }
            let tokens = value.split { $0 == " " || $0 == "," }
            return tokens.count >= 4 && tokens.count.isMultiple(of: 2) && tokens.allSatisfy { token in
                let number = String(token)
                let range = NSRange(number.startIndex..., in: number)
                return coordinate.firstMatch(in: number, range: range)?.range == range && boundedCoordinate(number)
            }
        }
        let pattern = key == "d" ? pathData : coordinate
        let range = NSRange(value.startIndex..., in: value)
        guard pattern.firstMatch(in: value, range: range)?.range == range else { return false }
        let text = value as NSString
        return coordinates.matches(in: value, range: range).allSatisfy { match in
            boundedCoordinate(text.substring(with: match.range))
        }
    }

    private nonisolated static func boundedCoordinate(_ token: String) -> Bool {
        guard let coordinate = Double(token) else { return false }
        return abs(coordinate) <= 1024
    }
}
