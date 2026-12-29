import UIKit

/// La barra in basso di iOS, sopra la pagina: su iOS 26 è quella sospesa e trasparente.
/// La pagina resta la fonte di tutto (voci, scelta, numero dei preferiti, quando nasconderla): vedi bridge.js.
final class TabBar: UITabBar, UITabBarDelegate {
    static let height: CGFloat = 49 // sopra il margine di sicurezza dello schermo
    private static let symbols = [("location", "location.fill"), ("map", "map.fill"), ("square.grid.2x2", "square.grid.2x2.fill"), ("heart", "heart.fill")]
    var onTap: (Int) -> Void = { _ in }

    init(in host: UIView) {
        super.init(frame: .zero)
        delegate = self
        alpha = 0 // la mostra la pagina quando è pronta
        isUserInteractionEnabled = false
        translatesAutoresizingMaskIntoConstraints = false
        host.addSubview(self)
        NSLayoutConstraint.activate([
            leadingAnchor.constraint(equalTo: host.leadingAnchor),
            trailingAnchor.constraint(equalTo: host.trailingAnchor),
            bottomAnchor.constraint(equalTo: host.bottomAnchor),
            topAnchor.constraint(equalTo: host.safeAreaLayoutGuide.bottomAnchor, constant: -Self.height),
        ])
    }

    required init?(coder: NSCoder) { nil }

    /// false se la pagina manda qualcosa di inatteso: in quel caso tiene la sua barra.
    func update(_ body: [String: Any]) -> Bool {
        guard let titles = body["titles"] as? [String], titles.count == Self.symbols.count,
              let selected = body["selected"] as? Int, titles.indices.contains(selected) else { return false }
        if (items ?? []).map({ $0.title ?? "" }) != titles {
            items = zip(titles, Self.symbols).enumerated().map { index, item in
                let tab = UITabBarItem(title: item.0, image: UIImage(systemName: item.1.0), selectedImage: UIImage(systemName: item.1.1))
                tab.tag = index
                return tab
            }
        }
        if selectedItem?.tag != selected { selectedItem = items?[selected] }
        let count = body["badge"] as? String ?? ""
        items?.last?.badgeValue = count.isEmpty ? nil : count

        let dark = body["dark"] as? Bool ?? false
        overrideUserInterfaceStyle = dark ? .dark : .light // il tema si può scegliere anche nell'app
        let color = (dark ? nil : body["color"] as? String).flatMap(UIColor.init(hex:)) ?? .label
        tintColor = color
        items?.last?.badgeColor = dark ? .systemGray : color

        let hidden = body["hidden"] as? Bool ?? false
        isUserInteractionEnabled = !hidden
        accessibilityElementsHidden = hidden
        UIView.animate(withDuration: 0.18, delay: 0, options: .beginFromCurrentState) { self.alpha = hidden ? 0 : 1 }
        return true
    }

    func tabBar(_ tabBar: UITabBar, didSelect item: UITabBarItem) { onTap(item.tag) }
}

private extension UIColor {
    /// "#1b2a6b"
    convenience init?(hex: String) {
        guard hex.count == 7, hex.hasPrefix("#"), let value = Int(hex.dropFirst(), radix: 16) else { return nil }
        self.init(red: CGFloat(value >> 16 & 255) / 255, green: CGFloat(value >> 8 & 255) / 255, blue: CGFloat(value & 255) / 255, alpha: 1)
    }
}
