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
            if let first = mine.first {
                let emoji = (first["emoji"] as? String) ?? "⚠️"
                let text = (first["text"] as? String) ?? "Problem"
                let n = (first["n"] as? Int) ?? 0
                var detail = n > 1 ? "\(n) qonşu bildirib" : ""
                if mine.count > 1 { detail += detail.isEmpty ? "+\(mine.count - 1) problem" : " · +\(mine.count - 1)" }
                return MidaEntry(date: Date(), title: b.name, status: "\(emoji) \(text)", detail: detail, level: 2)
            }
            return MidaEntry(date: Date(), title: b.name, status: "Problem yoxdur", detail: "", level: 1)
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
        case 2: return Color(red: 0.78, green: 0.22, blue: 0.18)
        case 1: return Color(red: 0.12, green: 0.48, blue: 0.31)
        default: return Color(red: 0.05, green: 0.36, blue: 0.39)
        }
    }

    private var icon: String {
        switch entry.level {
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

@main
struct MidaWidgetBundle: WidgetBundle {
    var body: some Widget {
        MidaStatusWidget()
    }
}
