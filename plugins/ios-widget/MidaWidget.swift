// MİDA İcma — iPhone ana ekran widgeti: seçilmiş binada problem varmı?
// Bina widgetin öz ayarlarından seçilir (basıb saxla → Widgeti redaktə et).
import AppIntents
import SwiftUI
import WidgetKit

private let apiBase = "https://badlevhydnbrtzjwwjao.supabase.co/rest/v1/rpc/"
private let apiKey = "sb_publishable_5lf1SoK6PwNuLH1GcGC72g_G3kKxDuL"

private func callRpc(_ name: String, _ body: [String: Any]) async throws -> Data {
    guard let url = URL(string: apiBase + name) else { throw URLError(.badURL) }
    var req = URLRequest(url: url)
    req.httpMethod = "POST"
    req.timeoutInterval = 15
    req.setValue(apiKey, forHTTPHeaderField: "apikey")
    req.setValue("application/json", forHTTPHeaderField: "Content-Type")
    req.httpBody = try JSONSerialization.data(withJSONObject: body)
    let (data, _) = try await URLSession.shared.data(for: req)
    return data
}

// MARK: - Bina seçimi

struct BuildingEntity: AppEntity {
    let id: Int
    let name: String
    let areaId: Int?

    static var typeDisplayRepresentation: TypeDisplayRepresentation = "Bina"
    static var defaultQuery = BuildingQuery()

    var displayRepresentation: DisplayRepresentation {
        DisplayRepresentation(title: "\(name)")
    }
}

private func loadBuildings() async throws -> [BuildingEntity] {
    let data = try await callRpc("widget_buildings", [:])
    guard let arr = try JSONSerialization.jsonObject(with: data) as? [[String: Any]] else { return [] }
    var out: [BuildingEntity] = []
    for o in arr {
        guard let id = o["id"] as? Int, let name = o["name"] as? String else { continue }
        out.append(BuildingEntity(id: id, name: name, areaId: o["area_id"] as? Int))
    }
    return out
}

struct BuildingQuery: EntityQuery {
    func entities(for identifiers: [Int]) async throws -> [BuildingEntity] {
        let all = try await loadBuildings()
        return all.filter { identifiers.contains($0.id) }
    }

    func suggestedEntities() async throws -> [BuildingEntity] {
        try await loadBuildings()
    }
}

struct SelectBuildingIntent: WidgetConfigurationIntent {
    static var title: LocalizedStringResource = "Bina seçin"
    static var description = IntentDescription("Widget hansı binanın vəziyyətini göstərsin")

    @Parameter(title: "Bina")
    var building: BuildingEntity?

    init() {}
}

// MARK: - Məlumat

struct MidaEntry: TimelineEntry {
    let date: Date
    let title: String
    let status: String
    let detail: String
    /// 0 — seçilməyib/oflayn, 1 — problem yoxdur, 2 — problem var
    let level: Int
}

struct MidaProvider: AppIntentTimelineProvider {
    func placeholder(in context: Context) -> MidaEntry {
        MidaEntry(date: Date(), title: "MİDA İcma", status: "Problem yoxdur", detail: "", level: 1)
    }

    func snapshot(for configuration: SelectBuildingIntent, in context: Context) async -> MidaEntry {
        await load(configuration)
    }

    func timeline(for configuration: SelectBuildingIntent, in context: Context) async -> Timeline<MidaEntry> {
        let entry = await load(configuration)
        return Timeline(entries: [entry], policy: .after(Date().addingTimeInterval(30 * 60)))
    }

    private func load(_ configuration: SelectBuildingIntent) async -> MidaEntry {
        guard let b = configuration.building else {
            return MidaEntry(date: Date(), title: "MİDA İcma", status: "Binanızı seçin",
                             detail: "Basıb saxlayın → Widgeti redaktə et", level: 0)
        }
        var body: [String: Any] = ["p_building": b.id, "p_lang": "az"]
        if let a = b.areaId { body["p_area"] = a } else { body["p_area"] = NSNull() }
        do {
            let data = try await callRpc("widget_feed", body)
            let o = (try JSONSerialization.jsonObject(with: data) as? [String: Any]) ?? [:]
            let mine = (o["mine"] as? [[String: Any]]) ?? []
            let area = (o["area"] as? [[String: Any]]) ?? []
            // ərazidə başqa binalarda nə var: "📶 İnternet yoxdur · 3 bina"
            var areaLine = ""
            if let a = area.first {
                let e = (a["emoji"] as? String) ?? "⚠️"
                let t = (a["text"] as? String) ?? ""
                let nb = (a["b"] as? Int) ?? 0
                areaLine = "Ərazidə: \(e) \(t)" + (nb > 0 ? " · \(nb) bina" : "")
            }
            if let first = mine.first {
                let emoji = (first["emoji"] as? String) ?? "⚠️"
                let text = (first["text"] as? String) ?? "Problem"
                let n = (first["n"] as? Int) ?? 0
                let signal = (first["signal"] as? Bool) ?? false
                let up = (first["up"] as? Int) ?? 0
                var detail = up > 0 ? "🟡 \(up) qonşu «gəldi» deyir" : (signal ? "\(n) qonşu bildirib · təsdiq gözləyir" : (n > 1 ? "\(n) qonşu bildirib" : ""))
                if mine.count > 1 { detail += detail.isEmpty ? "+\(mine.count - 1) problem" : " · +\(mine.count - 1)" }
                return MidaEntry(date: Date(), title: b.name, status: "\(emoji) \(text)", detail: detail, level: (signal || up > 0) ? 3 : 2)
            }
            return MidaEntry(date: Date(), title: b.name, status: "Problem yoxdur", detail: areaLine, level: 1)
        } catch {
            return MidaEntry(date: Date(), title: b.name, status: "Oflayn", detail: "Bir azdan yenilənəcək", level: 0)
        }
    }
}

// MARK: - Görünüş

struct MidaWidgetView: View {
    var entry: MidaEntry

    private var bg: Color {
        switch entry.level {
        case 3: return Color(red: 0.85, green: 0.45, blue: 0.10)
        case 2: return Color(red: 0.78, green: 0.22, blue: 0.18)
        case 1: return Color(red: 0.12, green: 0.48, blue: 0.31)
        default: return Color(red: 0.05, green: 0.36, blue: 0.39)
        }
    }

    private var icon: String {
        switch entry.level {
        case 3: return "exclamationmark.circle.fill"
        case 2: return "exclamationmark.triangle.fill"
        case 1: return "checkmark.circle.fill"
        default: return "building.2.fill"
        }
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(entry.title)
                .font(.caption)
                .fontWeight(.bold)
                .foregroundColor(Color.white.opacity(0.9))
                .lineLimit(1)
            Spacer(minLength: 0)
            Image(systemName: icon)
                .font(.title2)
                .foregroundColor(Color.white)
            Text(entry.status)
                .font(.headline)
                .fontWeight(.heavy)
                .foregroundColor(Color.white)
                .lineLimit(2)
                .minimumScaleFactor(0.7)
            if !entry.detail.isEmpty {
                Text(entry.detail)
                    .font(.caption2)
                    .foregroundColor(Color.white.opacity(0.85))
                    .lineLimit(2)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .containerBackground(for: .widget) { bg }
        .widgetURL(URL(string: "midacommunity://problems"))
    }
}

struct MidaStatusWidget: Widget {
    let kind: String = "MidaStatusWidget"

    var body: some WidgetConfiguration {
        AppIntentConfiguration(kind: kind, intent: SelectBuildingIntent.self, provider: MidaProvider()) { entry in
            MidaWidgetView(entry: entry)
        }
        .configurationDisplayName("MİDA İcma")
        .description("Binanızda problem varmı — su, işıq, qaz")
        .supportedFamilies([.systemSmall, .systemMedium])
    }
}

// MARK: - Rol widgetləri (xidmət göstərən / əmlakçı) — tətbiqdəki 8 simvollu kodla

struct RoleCodeIntent: WidgetConfigurationIntent {
    static var title: LocalizedStringResource = "Widget kodu"
    static var description = IntentDescription("Kodu tətbiqdə Profil → Widget bölməsindən götürün")

    @Parameter(title: "Kod")
    var code: String?

    init() {}
}

struct RoleEntry: TimelineEntry {
    let date: Date
    let pro: Bool
    let big: String
    let label: String
    let line1: String
    let line2: String
    let ok: Bool
}

private func num(_ v: Any?) -> Int { (v as? Int) ?? Int((v as? Double) ?? 0) }

struct RoleProvider: AppIntentTimelineProvider {
    let pro: Bool

    func placeholder(in context: Context) -> RoleEntry {
        RoleEntry(date: Date(), pro: pro, big: "3", label: pro ? "yeni sorğu" : "aktiv elan", line1: "", line2: "", ok: true)
    }

    func snapshot(for configuration: RoleCodeIntent, in context: Context) async -> RoleEntry {
        await load(configuration)
    }

    func timeline(for configuration: RoleCodeIntent, in context: Context) async -> Timeline<RoleEntry> {
        let e = await load(configuration)
        return Timeline(entries: [e], policy: .after(Date().addingTimeInterval(30 * 60)))
    }

    private func load(_ c: RoleCodeIntent) async -> RoleEntry {
        let code = (c.code ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        if code.count < 6 {
            return RoleEntry(date: Date(), pro: pro, big: "—", label: "Kodu daxil edin",
                             line1: "Basıb saxlayın → Widgeti redaktə et", line2: "Kod: Profil → Widget", ok: false)
        }
        do {
            let data = try await callRpc("widget_personal", ["p_token": code, "p_kind": pro ? "pro" : "estate"])
            let o = (try JSONSerialization.jsonObject(with: data) as? [String: Any]) ?? [:]
            if o["error"] != nil {
                return RoleEntry(date: Date(), pro: pro, big: "—", label: "Kod yanlışdır",
                                 line1: "Tətbiqdən kodu yenidən köçürün", line2: "", ok: false)
            }
            if pro {
                let open = num(o["open"]); let today = num(o["today"])
                var l1 = ""
                if let la = o["latest"] as? [[String: Any]] {
                    l1 = la.prefix(2).map { (x: [String: Any]) -> String in
                        let t = (x["t"] as? String) ?? ""
                        let b = (x["b"] as? String) ?? ""
                        return "• " + t + (b.isEmpty ? "" : " · " + b)
                    }.joined(separator: "\n")
                }
                var l2 = ""
                if let nx = o["next"] as? [String: Any] {
                    l2 = "Növbəti: \((nx["at"] as? String) ?? "") · \((nx["t"] as? String) ?? "")"
                } else if let r = o["rating"] as? Double, r > 0 {
                    l2 = String(format: "★ %.1f · %ld rəy", r, num(o["reviews"]))
                }
                return RoleEntry(date: Date(), pro: true, big: "\(open)",
                                 label: "yeni sorğu" + (today > 0 ? " · bu gün \(today)" : ""), line1: l1, line2: l2, ok: true)
            } else {
                let act = num(o["active"])
                let noMax = (o["max"] == nil) || (o["max"] is NSNull)
                let big = noMax ? "\(act)" : "\(act)/\(num(o["max"]))"
                var label = "aktiv elan"
                if let pk = o["package"] as? String { label += " · " + pk }
                var l1 = "👁 \(num(o["views"])) baxış"
                if o["vip"] != nil && !(o["vip"] is NSNull) { l1 += " · VIP \(num(o["vip_used"]))/\(num(o["vip"]))" }
                var l2 = ""
                if let last = o["last"] as? [String: Any], let t = last["t"] as? String, !t.isEmpty {
                    let cl = (last["closed"] as? String) ?? ""
                    let clt = cl == "sold" ? " — Satıldı" : cl == "rented" ? " — Kirayə verildi" : ""
                    l2 = "Son: " + t + clt
                }
                return RoleEntry(date: Date(), pro: false, big: big, label: label, line1: l1, line2: l2, ok: true)
            }
        } catch {
            return RoleEntry(date: Date(), pro: pro, big: "—", label: "Oflayn", line1: "Bir azdan yenilənəcək", line2: "", ok: false)
        }
    }
}

struct RoleWidgetView: View {
    var entry: RoleEntry
    @Environment(\.widgetFamily) var family

    private var bg: Color {
        entry.pro ? Color(red: 0.42, green: 0.25, blue: 0.63) : Color(red: 0.16, green: 0.42, blue: 0.75)
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 3) {
            HStack(spacing: 5) {
                Image(systemName: entry.pro ? "wrench.and.screwdriver.fill" : "house.fill")
                    .font(.caption)
                Text(entry.pro ? "Sifarişlər" : "Elanlarım")
                    .font(.caption).fontWeight(.bold).lineLimit(1)
            }
            .foregroundColor(Color.white.opacity(0.9))
            Spacer(minLength: 0)
            Text(entry.big)
                .font(.system(size: entry.ok ? 34 : 24, weight: .heavy))
                .foregroundColor(.white)
                .minimumScaleFactor(0.6).lineLimit(1)
            Text(entry.label)
                .font(.caption).fontWeight(.semibold)
                .foregroundColor(Color.white.opacity(0.92)).lineLimit(2)
            if family != .systemSmall || !entry.ok {
                if !entry.line1.isEmpty {
                    Text(entry.line1).font(.caption2).foregroundColor(Color.white.opacity(0.85)).lineLimit(2)
                }
                if !entry.line2.isEmpty {
                    Text(entry.line2).font(.caption2).fontWeight(.bold).foregroundColor(Color.white).lineLimit(1)
                }
            } else if !entry.line2.isEmpty {
                Text(entry.line2).font(.caption2).foregroundColor(Color.white.opacity(0.85)).lineLimit(1)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .containerBackground(for: .widget) { bg }
        .widgetURL(URL(string: entry.pro ? "midacommunity://services/panel" : "midacommunity://emlak"))
    }
}

struct MidaProWidget: Widget {
    let kind: String = "MidaProWidget"

    var body: some WidgetConfiguration {
        AppIntentConfiguration(kind: kind, intent: RoleCodeIntent.self, provider: RoleProvider(pro: true)) { entry in
            RoleWidgetView(entry: entry)
        }
        .configurationDisplayName("MİDA · Xidmət göstərən")
        .description("Yeni sorğular, növbəti iş, reytinq")
        .supportedFamilies([.systemSmall, .systemMedium])
    }
}

struct MidaEstateWidget: Widget {
    let kind: String = "MidaEstateWidget"

    var body: some WidgetConfiguration {
        AppIntentConfiguration(kind: kind, intent: RoleCodeIntent.self, provider: RoleProvider(pro: false)) { entry in
            RoleWidgetView(entry: entry)
        }
        .configurationDisplayName("MİDA · Əmlakçı")
        .description("Aktiv elanlar, baxışlar, VIP")
        .supportedFamilies([.systemSmall, .systemMedium])
    }
}

@main
struct MidaWidgetBundle: WidgetBundle {
    var body: some Widget {
        MidaStatusWidget()
        MidaProWidget()
        MidaEstateWidget()
    }
}
