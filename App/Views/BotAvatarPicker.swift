import SwiftUI
import BottoCore

struct BotAvatarPicker: View {
    let profileID: String
    let current: BotLook
    @Binding var selection: BotLook?
    @Environment(\.dynamicTypeSize) private var typeSize

    private var look: BotLook { selection ?? current }
    private var columns: [GridItem] { [GridItem(.adaptive(minimum: typeSize.isAccessibilitySize ? 140 : 76), spacing: 12)] }

    var body: some View {
        VStack(alignment: .leading, spacing: 20) {
            VStack(alignment: .leading, spacing: 10) {
                Text("Shape").font(.subheadline.weight(.semibold))
                if look.shape == "custom", let geometry = look.definition {
                    Text("\(geometry.name) · Choose a shape below to replace this character.")
                        .font(.subheadline).foregroundStyle(.secondary)
                }
                LazyVGrid(columns: columns, spacing: 12) {
                    ForEach(BotLook.catalog, id: \.id) { shape in
                        let selected = look.shape == shape.id
                        Button {
                            selection = look.choosing(shape: shape)
                            if !selected { BottoHaptics.shared.play(.avatarSelection) }
                        } label: {
                            VStack(spacing: 6) {
                                BotAvatar(profile: BotProfile(id: profileID, name: "", look: BotLook(shape: shape.id, definition: shape.definition, color: look.displayColor)), size: 44, motion: .still)
                                Text(shape.name).font(.caption).multilineTextAlignment(.center)
                            }
                            .frame(maxWidth: .infinity).padding(8)
                            .background(selected ? BottoTheme.selection : .clear, in: RoundedRectangle(cornerRadius: 14))
                            .overlay(alignment: .topTrailing) { if selected { selectionMark } }
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel("\(shape.name) shape")
                        .accessibilityAddTraits(selected ? .isSelected : [])
                        .accessibilityIdentifier("avatar-shape-\(shape.id)")
                    }
                }
            }
            VStack(alignment: .leading, spacing: 10) {
                Text("Color").font(.subheadline.weight(.semibold))
                LazyVGrid(columns: columns, spacing: 12) {
                    ForEach(BotLook.palette, id: \.id) { color in
                        let selected = look.displayColor == color.hex
                        Button {
                            selection = look.choosing(color: color.hex)
                            if !selected { BottoHaptics.shared.play(.selection) }
                        } label: {
                            VStack(spacing: 6) {
                                Circle().fill(color.swatch).frame(width: 30, height: 30)
                                Text(color.name).font(.caption).multilineTextAlignment(.center)
                            }
                            .frame(maxWidth: .infinity).padding(8)
                            .background(selected ? BottoTheme.selection : .clear, in: RoundedRectangle(cornerRadius: 14))
                            .overlay(alignment: .topTrailing) { if selected { selectionMark } }
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel("\(color.name) color")
                        .accessibilityAddTraits(selected ? .isSelected : [])
                        .accessibilityIdentifier("avatar-color-\(color.id)")
                    }
                }
            }
        }
    }

    private var selectionMark: some View {
        Image(systemName: "checkmark.circle.fill").foregroundStyle(BottoTheme.onSelection)
            .background(BottoTheme.paper, in: Circle()).accessibilityHidden(true)
    }
}
