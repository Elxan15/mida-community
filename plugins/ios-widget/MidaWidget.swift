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
    @Environment(\.widgetFamily) var family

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

    @ViewBuilder
    var body: some View {
        switch family {
        case .accessoryCircular:
            ZStack {
                AccessoryWidgetBackground()
                Image(systemName: icon).font(.title3)
            }
            .containerBackground(for: .widget) { Color.clear }
            .widgetURL(URL(string: "midacommunity://problems"))
        case .accessoryRectangular:
            VStack(alignment: .leading, spacing: 1) {
                Text(entry.title).font(.caption2).fontWeight(.bold).lineLimit(1)
                Text(entry.status).font(.headline).lineLimit(1).minimumScaleFactor(0.7)
                if !entry.detail.isEmpty {
                    Text(entry.detail).font(.caption2).lineLimit(1)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .containerBackground(for: .widget) { Color.clear }
            .widgetURL(URL(string: "midacommunity://problems"))
        case .accessoryInline:
            Text(entry.status)
                .containerBackground(for: .widget) { Color.clear }
                .widgetURL(URL(string: "midacommunity://problems"))
        default:
            mainView
        }
    }

    private var mainView: some View {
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
        .supportedFamilies([.systemSmall, .systemMedium, .accessoryCircular, .accessoryRectangular, .accessoryInline])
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
    /// "pro", "estate", "partner", "me"
    let kind: String
    let big: String
    let label: String
    let line1: String
    let line2: String
    let ok: Bool
}

private func num(_ v: Any?) -> Int { (v as? Int) ?? Int((v as? Double) ?? 0) }
private func dbl(_ v: Any?) -> Double { (v as? Double) ?? Double((v as? Int) ?? 0) }

struct RoleProvider: AppIntentTimelineProvider {
    let kind: String

    func placeholder(in context: Context) -> RoleEntry {
        RoleEntry(date: Date(), kind: kind, big: "3", label: kind == "pro" ? "yeni sorğu" : kind == "partner" ? "kartla gəlib" : kind == "me" ? "oxunmamış söhbət" : "aktiv elan",
                  line1: "", line2: "", ok: true)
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
            return RoleEntry(date: Date(), kind: kind, big: "—", label: "Kodu daxil edin",
                             line1: "Basıb saxlayın → Widgeti redaktə et", line2: "Kod: Profil → Widget", ok: false)
        }
        do {
            let data = try await callRpc("widget_personal2", ["p_token": code, "p_kind": kind])
            let o = (try JSONSerialization.jsonObject(with: data) as? [String: Any]) ?? [:]
            if o["error"] != nil {
                return RoleEntry(date: Date(), kind: kind, big: "—", label: "Kod yanlışdır",
                                 line1: "Tətbiqdən kodu yenidən köçürün", line2: "", ok: false)
            }
            if kind == "pro" {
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
                return RoleEntry(date: Date(), kind: kind, big: "\(open)",
                                 label: "yeni sorğu" + (today > 0 ? " · bu gün \(today)" : ""), line1: l1, line2: l2, ok: true)
            } else if kind == "partner" {
                if !((o["has"] as? Bool) ?? false) {
                    return RoleEntry(date: Date(), kind: kind, big: "—", label: "Məkanınız yoxdur",
                                     line1: "Partnyorluq üçün müraciət edin", line2: "", ok: false)
                }
                let name = (o["name"] as? String) ?? ""
                let l1 = "Bu ay: \(num(o["scans_month"])) gəliş · \(Int(dbl(o["sum_month"]))) ₼\n👁 \(num(o["views_today"])) baxış · ☎ \(num(o["calls_week"])) (7 gün)"
                var l2 = ""
                let nr = num(o["new_reviews"])
                if nr > 0 {
                    l2 = "💬 \(nr) rəy cavab gözləyir"
                } else if let f = o["flash"] as? String, !f.isEmpty {
                    l2 = "⚡ " + f
                } else if dbl(o["rating"]) > 0 {
                    l2 = String(format: "★ %.1f · %ld rəy", dbl(o["rating"]), num(o["reviews"]))
                }
                let no = num(o["new_orders"])
                if no > 0 { l2 = "🛍 \(no) aktiv sifariş" }
                return RoleEntry(date: Date(), kind: kind, big: "\(num(o["scans_today"]))",
                                 label: "kartla gəlib · bu gün" + (name.isEmpty ? "" : "\n" + name), line1: l1, line2: l2, ok: true)
            } else if kind == "me" {
                let chats = num(o["chats"]); let notif = num(o["notif"])
                let ro = num(o["req_open"]); let of = num(o["offers"])
                let l1 = ro > 0 ? "Sorğularım: \(ro)" + (of > 0 ? " · təklif \(of)" : "") : ""
                var l2 = "⭐ \(num(o["points"])) bonus"
                if let job = o["job"] as? [String: Any] {
                    l2 = "🛠 \((job["at"] as? String) ?? "") · \((job["t"] as? String) ?? "")"
                }
                if let ord = o["order"] as? [String: Any] {
                    let st = (ord["st"] as? String) ?? ""
                    let stT = st == "new" ? "Partnyor baxır" : st == "confirm" ? "Təsdiqləyin" : st == "accepted" ? "Hazırlanır" : st == "on_way" ? "Yoldadır" : st == "arrived" ? "Kuryer çatdı" : st
                    let eta = num(ord["eta"])
                    return RoleEntry(date: Date(), kind: kind, big: st == "on_way" || st == "arrived" ? "🛵" : "🛍",
                                     label: stT + " · " + ((ord["place"] as? String) ?? ""),
                                     line1: (eta > 0 && st != "new" ? "~\(eta) dəq" : ""), line2: "Təhvil kodu: " + ((ord["code"] as? String) ?? ""), ok: true)
                }
                return RoleEntry(date: Date(), kind: kind, big: "\(chats)",
                                 label: "oxunmamış söhbət" + (notif > 0 ? " · 🔔 \(notif)" : ""), line1: l1, line2: l2, ok: true)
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
                return RoleEntry(date: Date(), kind: kind, big: big, label: label, line1: l1, line2: l2, ok: true)
            }
        } catch {
            return RoleEntry(date: Date(), kind: kind, big: "—", label: "Oflayn", line1: "Bir azdan yenilənəcək", line2: "", ok: false)
        }
    }
}

struct RoleWidgetView: View {
    var entry: RoleEntry
    @Environment(\.widgetFamily) var family

    private var bg: Color {
        switch entry.kind {
        case "pro": return Color(red: 0.42, green: 0.25, blue: 0.63)
        case "partner": return Color(red: 0.76, green: 0.42, blue: 0.11)
        case "me": return Color(red: 0.05, green: 0.36, blue: 0.39)
        default: return Color(red: 0.16, green: 0.42, blue: 0.75)
        }
    }

    private var icon: String {
        switch entry.kind {
        case "pro": return "wrench.and.screwdriver.fill"
        case "partner": return "storefront.fill"
        case "me": return "person.crop.circle.fill"
        default: return "house.fill"
        }
    }

    private var title: String {
        switch entry.kind {
        case "pro": return "Sifarişlər"
        case "partner": return "Partnyor · bu gün"
        case "me": return "Mənim"
        default: return "Elanlarım"
        }
    }

    private var link: URL? {
        switch entry.kind {
        case "pro": return URL(string: "midacommunity://services/panel")
        case "partner": return URL(string: "midacommunity://partner")
        case "me": return URL(string: "midacommunity://chats")
        default: return URL(string: "midacommunity://emlak")
        }
    }

    @ViewBuilder
    var body: some View {
        switch family {
        case .accessoryCircular:
            ZStack {
                AccessoryWidgetBackground()
                VStack(spacing: 0) {
                    Image(systemName: icon).font(.caption2)
                    Text(entry.big).font(.system(size: 16, weight: .heavy)).minimumScaleFactor(0.5).lineLimit(1)
                }
            }
            .containerBackground(for: .widget) { Color.clear }
            .widgetURL(link)
        case .accessoryRectangular:
            VStack(alignment: .leading, spacing: 1) {
                HStack(spacing: 4) {
                    Image(systemName: icon).font(.caption2)
                    Text(title).font(.caption2).fontWeight(.bold).lineLimit(1)
                }
                Text(entry.big + " " + entry.label).font(.headline).lineLimit(1).minimumScaleFactor(0.6)
                if !entry.line2.isEmpty {
                    Text(entry.line2).font(.caption2).lineLimit(1)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .containerBackground(for: .widget) { Color.clear }
            .widgetURL(link)
        default:
            mainView
        }
    }

    private var mainView: some View {
        VStack(alignment: .leading, spacing: 3) {
            HStack(spacing: 5) {
                Image(systemName: icon)
                    .font(.caption)
                Text(title)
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
        .widgetURL(link)
    }
}

struct MidaProWidget: Widget {
    let kind: String = "MidaProWidget"

    var body: some WidgetConfiguration {
        AppIntentConfiguration(kind: kind, intent: RoleCodeIntent.self, provider: RoleProvider(kind: "pro")) { entry in
            RoleWidgetView(entry: entry)
        }
        .configurationDisplayName("MİDA · Xidmət göstərən")
        .description("Yeni sorğular, növbəti iş, reytinq")
        .supportedFamilies([.systemSmall, .systemMedium, .accessoryCircular, .accessoryRectangular])
    }
}

struct MidaEstateWidget: Widget {
    let kind: String = "MidaEstateWidget"

    var body: some WidgetConfiguration {
        AppIntentConfiguration(kind: kind, intent: RoleCodeIntent.self, provider: RoleProvider(kind: "estate")) { entry in
            RoleWidgetView(entry: entry)
        }
        .configurationDisplayName("MİDA · Əmlakçı")
        .description("Aktiv elanlar, baxışlar, VIP")
        .supportedFamilies([.systemSmall, .systemMedium])
    }
}

struct MidaPartnerWidget: Widget {
    let kind: String = "MidaPartnerWidget"

    var body: some WidgetConfiguration {
        AppIntentConfiguration(kind: kind, intent: RoleCodeIntent.self, provider: RoleProvider(kind: "partner")) { entry in
            RoleWidgetView(entry: entry)
        }
        .configurationDisplayName("MİDA · Partnyor")
        .description("Sakin kartı ilə gələnlər, baxış, zəng, rəylər")
        .supportedFamilies([.systemSmall, .systemMedium, .accessoryCircular, .accessoryRectangular])
    }
}

struct MidaMeWidget: Widget {
    let kind: String = "MidaMeWidget"

    var body: some WidgetConfiguration {
        AppIntentConfiguration(kind: kind, intent: RoleCodeIntent.self, provider: RoleProvider(kind: "me")) { entry in
            RoleWidgetView(entry: entry)
        }
        .configurationDisplayName("MİDA · Mənim")
        .description("Oxunmamış söhbətlər, sorğularım, bonus")
        .supportedFamilies([.systemSmall, .systemMedium, .accessoryCircular, .accessoryRectangular])
    }
}

// MARK: - Elanlar (bina seçimi ilə, açıq məlumat)

struct NewsEntry: TimelineEntry {
    let date: Date
    let title: String
    let lines: [String]
    let poll: String
    let pollId: Int
}

struct NewsProvider: AppIntentTimelineProvider {
    func placeholder(in context: Context) -> NewsEntry {
        NewsEntry(date: Date(), title: "Elanlar", lines: ["Su kəsintisi · 2 saat", "Bina yığıncağı"], poll: "", pollId: 0)
    }

    func snapshot(for configuration: SelectBuildingIntent, in context: Context) async -> NewsEntry {
        await load(configuration)
    }

    func timeline(for configuration: SelectBuildingIntent, in context: Context) async -> Timeline<NewsEntry> {
        let e = await load(configuration)
        return Timeline(entries: [e], policy: .after(Date().addingTimeInterval(30 * 60)))
    }

    private func load(_ configuration: SelectBuildingIntent) async -> NewsEntry {
        var body: [String: Any] = ["p_lang": "az"]
        if let a = configuration.building?.areaId { body["p_area"] = a } else { body["p_area"] = NSNull() }
        do {
            let data = try await callRpc("widget_news", body)
            let o = (try JSONSerialization.jsonObject(with: data) as? [String: Any]) ?? [:]
            let ann = (o["ann"] as? [[String: Any]]) ?? []
            let lines = ann.map { (x: [String: Any]) -> String in
                let t = (x["t"] as? String) ?? ""
                let ago = (x["ago"] as? String) ?? ""
                return ago.isEmpty ? t : t + " · " + ago
            }
            var poll = ""
            var pollId = 0
            if let p = o["poll"] as? [String: Any] {
                poll = (p["q"] as? String) ?? ""
                pollId = num(p["id"])
            } else if num(o["posts"]) > 0 {
                poll = "💬 \(num(o["posts"])) yeni paylaşım · 24 saat"
            }
            return NewsEntry(date: Date(), title: "Elanlar", lines: lines, poll: poll, pollId: pollId)
        } catch {
            return NewsEntry(date: Date(), title: "Elanlar", lines: [], poll: "Oflayn", pollId: 0)
        }
    }
}

struct NewsWidgetView: View {
    var entry: NewsEntry
    @Environment(\.widgetFamily) var family

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack(spacing: 5) {
                Image(systemName: "megaphone.fill").font(.caption)
                Text(entry.title).font(.caption).fontWeight(.bold)
            }
            .foregroundColor(Color(red: 0.95, green: 0.71, blue: 0.27))
            if entry.lines.isEmpty {
                Spacer(minLength: 0)
                Text("Yeni elan yoxdur").font(.headline).foregroundColor(.white)
            } else {
                ForEach(Array(entry.lines.prefix(family == .systemSmall ? 2 : 3).enumerated()), id: \.offset) { i, line in
                    Text((i == 0 ? "" : "• ") + line)
                        .font(i == 0 ? Font.subheadline : Font.caption)
                        .fontWeight(i == 0 ? Font.Weight.heavy : Font.Weight.regular)
                        .foregroundColor(.white)
                        .lineLimit(i == 0 ? 2 : 1)
                }
            }
            Spacer(minLength: 0)
            if !entry.poll.isEmpty {
                Text(entry.pollId > 0 ? "🗳 " + entry.poll : entry.poll)
                    .font(.caption2).fontWeight(.bold)
                    .foregroundColor(Color(red: 1.0, green: 0.91, blue: 0.66))
                    .lineLimit(2)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .containerBackground(for: .widget) { Color(red: 0.06, green: 0.13, blue: 0.12) }
        .widgetURL(URL(string: entry.pollId > 0 ? "midacommunity://poll/\(entry.pollId)" : "midacommunity://elanlar"))
    }
}

struct MidaNewsWidget: Widget {
    let kind: String = "MidaNewsWidget"

    var body: some WidgetConfiguration {
        AppIntentConfiguration(kind: kind, intent: SelectBuildingIntent.self, provider: NewsProvider()) { entry in
            NewsWidgetView(entry: entry)
        }
        .configurationDisplayName("MİDA · Elanlar")
        .description("Son elanlar və aktiv sorğu")
        .supportedFamilies([.systemSmall, .systemMedium])
    }
}

// MARK: - Tez keçidlər (internet lazım deyil)

struct QuickEntry: TimelineEntry {
    let date: Date
}

struct QuickProvider: TimelineProvider {
    func placeholder(in context: Context) -> QuickEntry { QuickEntry(date: Date()) }
    func getSnapshot(in context: Context, completion: @escaping (QuickEntry) -> Void) { completion(QuickEntry(date: Date())) }
    func getTimeline(in context: Context, completion: @escaping (Timeline<QuickEntry>) -> Void) {
        completion(Timeline(entries: [QuickEntry(date: Date())], policy: .never))
    }
}

struct QuickTile: View {
    let icon: String
    let text: String
    let url: String
    let color: Color

    var body: some View {
        Link(destination: URL(string: url)!) {
            VStack(spacing: 4) {
                Image(systemName: icon)
                    .font(.system(size: 18, weight: .bold))
                    .foregroundColor(.white)
                    .frame(width: 40, height: 40)
                    .background(color)
                    .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                Text(text)
                    .font(.system(size: 10, weight: .bold))
                    .foregroundColor(Color(red: 0.06, green: 0.13, blue: 0.12))
                    .lineLimit(1)
                    .minimumScaleFactor(0.7)
            }
            .frame(maxWidth: .infinity)
        }
    }
}

struct QuickWidgetView: View {
    var entry: QuickEntry
    @Environment(\.widgetFamily) var family

    @ViewBuilder
    var body: some View {
        if family == .systemSmall {
            VStack(alignment: .leading, spacing: 6) {
                Image(systemName: "hammer.fill")
                    .font(.title2)
                    .foregroundColor(Color(red: 0.06, green: 0.13, blue: 0.12))
                Spacer(minLength: 0)
                Text("Xidmət al")
                    .font(.headline).fontWeight(.heavy)
                    .foregroundColor(Color(red: 0.06, green: 0.13, blue: 0.12))
                Text("Usta, həkim, müəllim")
                    .font(.caption2)
                    .foregroundColor(Color(red: 0.06, green: 0.13, blue: 0.12).opacity(0.75))
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
            .containerBackground(for: .widget) { Color(red: 0.95, green: 0.71, blue: 0.27) }
            .widgetURL(URL(string: "midacommunity://services/new"))
        } else {
            HStack(spacing: 4) {
                QuickTile(icon: "hammer.fill", text: "Xidmət al", url: "midacommunity://services/new", color: Color(red: 0.95, green: 0.62, blue: 0.10))
                QuickTile(icon: "exclamationmark.triangle.fill", text: "Problem", url: "midacommunity://problems/new", color: Color(red: 0.78, green: 0.22, blue: 0.18))
                QuickTile(icon: "book.closed.fill", text: "Kitabça", url: "midacommunity://phonebook", color: Color(red: 0.16, green: 0.42, blue: 0.75))
                QuickTile(icon: "person.text.rectangle.fill", text: "Sakin kartı", url: "midacommunity://card", color: Color(red: 0.05, green: 0.36, blue: 0.39))
                QuickTile(icon: "sparkles", text: "Asistan", url: "midacommunity://ai", color: Color(red: 0.42, green: 0.25, blue: 0.63))
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .containerBackground(for: .widget) { Color(red: 0.96, green: 0.95, blue: 0.93) }
        }
    }
}

struct MidaQuickWidget: Widget {
    let kind: String = "MidaQuickWidget"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: QuickProvider()) { entry in
            QuickWidgetView(entry: entry)
        }
        .configurationDisplayName("MİDA · Tez keçidlər")
        .description("Xidmət al, problem bildir, kitabça, sakin kartı, asistan")
        .supportedFamilies([.systemSmall, .systemMedium])
    }
}

@main
struct MidaWidgetBundle: WidgetBundle {
    var body: some Widget {
        MidaStatusWidget()
        MidaQuickWidget()
        MidaNewsWidget()
        MidaMeWidget()
        MidaProWidget()
        MidaPartnerWidget()
        MidaEstateWidget()
        MidaOrderLiveActivity()
    }
}
