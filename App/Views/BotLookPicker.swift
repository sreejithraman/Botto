import SwiftUI
import BottoCore

/// A bot's look: Surprise me with keep toggles and this session's rolls, then the catalog's shapes,
/// colours and textures. Setup and the bot's page share it; each decides what a choice does.
struct BotLookPicker: View {
    let profileID: String
    let look: BotLook
    /// Every pick or roll. Setup keeps it unsaved until setup finishes; the bot's page saves it at once.
    let choose: (BotLook) -> Void
    /// Accessibility identifiers start with this, so setup and the bot's page stay distinct.
    var identifier = "avatar"

    @State private var keep = BotLook.Locks()
    @State private var rolls: [BotLook] = []
    @Environment(\.dynamicTypeSize) private var typeSize

    private var largeText: Bool { typeSize.isAccessibilitySize }
    private var texture: BotAvatarTexture { BotAvatarTexture(look) }
    private var entry: BotLook.CatalogEntry? { BotLook.entry(look.shape) }
    private var suited: [String] {
        (entry?.colors ?? []).compactMap { id in BotLook.palette.first { $0.id == id }?.hex }
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 26) {
            surprise
            section("Shape") { shapes }
            section("Color") { colors }
            section("Texture") { textures }
        }
    }

    // MARK: Surprise me

    private var surprise: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text(Self.summary(of: look))
                .bottoFont(.subheadline).foregroundStyle(Color.secondary)
                .accessibilityIdentifier("\(identifier)-summary")
            Button(action: roll) {
                Label("Surprise me", systemImage: "dice")
                    .bottoFont(.headline)
                    .padding(.horizontal, 20).frame(minHeight: 44)
            }
            .buttonStyle(BottoPillButtonStyle())
            .accessibilityHint("Rolls a new random look")
            .accessibilityIdentifier("\(identifier)-surprise")
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 6) { keepLabel; keepToggles }
                VStack(alignment: .leading, spacing: 6) { keepLabel; keepToggles }
            }
            .accessibilityElement(children: .contain)
            let earlier = rolls.filter { !Self.same($0, look) }
            if !earlier.isEmpty {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 8) {
                        ForEach(Array(earlier.enumerated()), id: \.offset) { _, roll in
                            Button {
                                BottoHaptics.shared.play(.selection)
                                choose(roll)
                            } label: {
                                BotAvatar(profile: preview(roll), size: 34, motion: .still)
                                    .padding(6)
                                    .background(BottoTheme.surface, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                            }
                            .buttonStyle(.plain)
                            .accessibilityLabel("Earlier roll: \(Self.summary(of: roll))")
                        }
                    }
                }
                .accessibilityElement(children: .contain)
                .accessibilityLabel("Earlier rolls")
                .accessibilityIdentifier("\(identifier)-rolls")
            }
        }
    }

    private var keepLabel: some View {
        Text("Keep").bottoFont(.footnote).foregroundStyle(.secondary).accessibilityHidden(true)
    }

    @ViewBuilder private var keepToggles: some View {
        keepToggle("Shape", label: "Keep shape", isOn: $keep.shape, id: "shape")
        keepToggle("Color", label: "Keep color", isOn: $keep.color, id: "color")
        keepToggle("Texture", label: "Keep texture", isOn: $keep.texture, id: "texture")
    }

    private func keepToggle(_ title: LocalizedStringKey, label: LocalizedStringKey, isOn: Binding<Bool>, id: String) -> some View {
        Toggle(isOn: isOn) {
            Text(title).bottoFont(.footnote).lineLimit(1)
        }
        .toggleStyle(KeepChipStyle())
        .accessibilityLabel(label)
        .accessibilityIdentifier("\(identifier)-keep-\(id)")
    }

    private func roll() {
        let next = BotLook.roll(current: look, locks: keep)
        rolls.removeAll { Self.same($0, next) }
        if !rolls.contains(where: { Self.same($0, look) }) { rolls.insert(look, at: 0) }
        rolls.insert(next, at: 0)
        rolls = Array(rolls.prefix(8))
        BottoHaptics.shared.play(.avatarSelection)
        choose(next)
    }

    // MARK: Shape, color, texture

    private func section(_ title: LocalizedStringKey, @ViewBuilder content: () -> some View) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(title).bottoFont(.headline).accessibilityAddTraits(.isHeader)
            content()
        }
    }

    private var shapes: some View {
        VStack(alignment: .leading, spacing: 10) {
            if look.shape == "custom", let geometry = look.definition {
                Text("\(geometry.name) · Choose a shape to replace this character.")
                    .bottoFont(.subheadline).foregroundStyle(Color.secondary)
            }
            LazyVGrid(columns: [GridItem(.adaptive(minimum: largeText ? 120 : 68), spacing: 8)], spacing: 8) {
                ForEach(BotLook.catalog, id: \.id) { shape in
                    let selected = look.shape == shape.id
                    Button {
                        if !selected { BottoHaptics.shared.play(.avatarSelection) }
                        choose(look.choosing(shape: shape))
                    } label: {
                        VStack(spacing: 4) {
                            BotAvatar(profile: preview(look.choosing(shape: shape)), size: 44, motion: .still)
                            Text(shape.name).bottoFont(.caption).lineLimit(largeText ? 2 : 1)
                                .minimumScaleFactor(0.8).multilineTextAlignment(.center)
                        }
                        .frame(maxWidth: .infinity, minHeight: 44).padding(.vertical, 8).padding(.horizontal, 2)
                        .background(selected ? BottoTheme.selection : .clear, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                        .contentShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("\(shape.name) shape")
                    .accessibilityAddTraits(selected ? .isSelected : [])
                    .accessibilityIdentifier("\(identifier)-shape-\(shape.id)")
                }
            }
        }
    }

    private var colors: some View {
        let current = look.displayColor
        return VStack(alignment: .leading, spacing: 8) {
            LazyVGrid(columns: [GridItem(.adaptive(minimum: largeText ? 64 : 44), spacing: 4)], spacing: 4) {
                ForEach(BotLook.palette, id: \.id) { swatch in
                    let selected = current == swatch.hex
                    let suits = suited.contains(swatch.hex)
                    Button {
                        if !selected { BottoHaptics.shared.play(.selection) }
                        var next = look.choosing(color: swatch.hex)
                        next.texture = look.texture
                        choose(next)
                    } label: {
                        Circle().fill(swatch.swatch)
                            .overlay { Circle().strokeBorder(Color.secondary.opacity(0.25), lineWidth: 1) }
                            .frame(width: 30, height: 30)
                            .overlay {
                                if selected {
                                    Image(systemName: "checkmark").font(.system(size: 13, weight: .heavy))
                                        .foregroundStyle(Color.botEyes(on: swatch.hex))
                                }
                            }
                            .padding(4)
                            .overlay {
                                // Ringed: the colours that suit this shape. The chosen one is ringed in ink.
                                if selected { Circle().stroke(BottoTheme.ink, lineWidth: 2.5) }
                                else if suits { Circle().stroke(Color.secondary.opacity(0.55), lineWidth: 1.5) }
                            }
                            .frame(width: 44, height: 44)
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel(suits ? "\(swatch.name), suits this shape" : swatch.name)
                    .accessibilityAddTraits(selected ? .isSelected : [])
                    .accessibilityIdentifier("\(identifier)-color-\(swatch.id)")
                }
            }
            if !BotLook.palette.contains(where: { $0.hex == current }) {
                Text("Custom color \(current)").bottoFont(.footnote).foregroundStyle(Color.secondary)
            }
        }
    }

    private var textures: some View {
        LazyVGrid(columns: [GridItem(.adaptive(minimum: largeText ? 120 : 56), spacing: 8)], spacing: 8) {
            ForEach(BotAvatarTexture.allCases, id: \.self) { option in
                let selected = texture == option
                Button {
                    if !selected { BottoHaptics.shared.play(.selection) }
                    choose(look.choosing(texture: option))
                } label: {
                    VStack(spacing: 4) {
                        BotAvatar(profile: preview(look.choosing(texture: option)), size: 40, motion: .still)
                        Text(option.name).bottoFont(.caption).lineLimit(1).minimumScaleFactor(0.8)
                    }
                    .frame(maxWidth: .infinity, minHeight: 44).padding(.vertical, 8)
                    .background(selected ? BottoTheme.selection : .clear, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                    .contentShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
                }
                .buttonStyle(.plain)
                .accessibilityLabel("\(option.name) texture")
                .accessibilityAddTraits(selected ? .isSelected : [])
                .accessibilityIdentifier("\(identifier)-texture-\(option.rawValue)")
            }
        }
    }

    private func preview(_ look: BotLook) -> BotProfile {
        BotProfile(id: profileID, name: "", look: look)
    }

    /// "Mug · Blue · Glass".
    static func summary(of look: BotLook) -> String {
        let shape = BotLook.entry(look.shape)?.name ?? look.definition?.name ?? BotLook.signature.name
        let color = BotLook.palette.first { $0.hex == look.displayColor }?.name ?? String(localized: "Custom color")
        return [shape, color, BotAvatarTexture(look).name].joined(separator: " · ")
    }

    static func same(_ a: BotLook, _ b: BotLook) -> Bool {
        a.shape == b.shape && a.displayColor == b.displayColor && BotAvatarTexture(a) == BotAvatarTexture(b)
            && (a.shape != "custom" || a.definition == b.definition)
    }
}

extension BotLook {
    /// A manual texture pick: the whole look is saved as the person's choice.
    func choosing(texture: BotAvatarTexture) -> BotLook {
        var next = choosing()
        next.texture = texture.rawValue
        return next
    }
}

private struct KeepChipStyle: ToggleStyle {
    func makeBody(configuration: Configuration) -> some View {
        Button { configuration.isOn.toggle() } label: {
            HStack(spacing: 6) {
                Image(systemName: configuration.isOn ? "lock.fill" : "lock.open")
                    .font(.system(size: 12, weight: .semibold)).accessibilityHidden(true)
                configuration.label
            }
            .padding(.horizontal, 10).frame(minHeight: 34)
            .foregroundStyle(configuration.isOn ? BottoTheme.onSelection : BottoTheme.ink)
            .background(configuration.isOn ? BottoTheme.selection : BottoTheme.surface, in: Capsule())
            .overlay { if configuration.isOn { Capsule().strokeBorder(BottoTheme.onSelection.opacity(0.35)) } }
            .frame(minHeight: 44)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityValue(configuration.isOn ? Text("On") : Text("Off"))
        .accessibilityAddTraits(configuration.isOn ? .isSelected : [])
    }
}
