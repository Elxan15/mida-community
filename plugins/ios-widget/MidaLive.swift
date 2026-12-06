// MİDA İcma — kilid ekranında və Dynamic Island-da canlı sifariş (Live Activity).
// Tətbiq sifariş aktiv olanda başladır, status dəyişəndə yeniləyir, təhvildə bağlayır.
// DİQQƏT: MidaOrderAttributes tətbiqdəki modulda (modules/mida-live) eyni adla və eyni sahələrlə olmalıdır.
import ActivityKit
import SwiftUI
import WidgetKit

struct MidaOrderAttributes: ActivityAttributes {
    public struct ContentState: Codable, Hashable {
        var status: String      // new, confirm, accepted, on_way, arrived, delivered, cancelled, rejected
        var title: String       // "Hazırlanır", "Yoldadır"…
        var detail: String      // "Kuryer: Elvin · kod 4821"
        var step: Int           // 0…3
        var etaAt: Double       // unix saniyə, 0 = yoxdur
    }
    var orderId: Int
    var place: String
    var code: String
}

private let liveTeal = Color(red: 0.05, green: 0.36, blue: 0.39)
private let liveYellow = Color(red: 0.95, green: 0.71, blue: 0.27)
private let liveDark = Color(red: 0.06, green: 0.13, blue: 0.12)

private func liveIcon(_ s: String) -> String {
    switch s {
    case "on_way": return "bicycle"
    case "arrived": return "mappin.and.ellipse"
    case "delivered": return "checkmark.circle.fill"
    case "cancelled", "rejected": return "xmark.circle.fill"
    case "confirm": return "questionmark.circle.fill"
    case "accepted": return "fork.knife"
    default: return "clock.fill"
    }
}

private struct LiveSteps: View {
    let step: Int
    var body: some View {
        HStack(spacing: 4) {
            ForEach(0..<4, id: \.self) { i in
                Capsule().fill(i <= step ? liveYellow : Color.white.opacity(0.22)).frame(height: 5)
            }
        }
    }
}

private struct LiveEta: View {
    let etaAt: Double
    var body: some View {
        if etaAt > Date().timeIntervalSince1970 {
            Text(timerInterval: Date()...Date(timeIntervalSince1970: etaAt), countsDown: true)
                .monospacedDigit()
                .multilineTextAlignment(.trailing)
        } else {
            Text(" ")
        }
    }
}

struct MidaOrderLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: MidaOrderAttributes.self) { ctx in
            // kilid ekranı
            VStack(alignment: .leading, spacing: 8) {
                HStack(spacing: 10) {
                    ZStack {
                        RoundedRectangle(cornerRadius: 10).fill(liveYellow).frame(width: 36, height: 36)
                        Image(systemName: liveIcon(ctx.state.status)).foregroundColor(liveDark).font(.system(size: 17, weight: .bold))
                    }
                    VStack(alignment: .leading, spacing: 1) {
                        Text(ctx.attributes.place).font(.caption).foregroundColor(.white.opacity(0.75)).lineLimit(1)
                        Text(ctx.state.title).font(.headline).foregroundColor(.white).lineLimit(1)
                    }
                    Spacer()
                    LiveEta(etaAt: ctx.state.etaAt).font(.title3.weight(.heavy)).foregroundColor(liveYellow).frame(maxWidth: 80)
                }
                LiveSteps(step: ctx.state.step)
                HStack {
                    Text(ctx.state.detail).font(.caption).foregroundColor(.white.opacity(0.85)).lineLimit(1)
                    Spacer()
                    Text("Kod \(ctx.attributes.code)").font(.caption.weight(.heavy)).foregroundColor(liveYellow)
                }
            }
            .padding(14)
            .activityBackgroundTint(liveDark)
            .activitySystemActionForegroundColor(.white)
            .widgetURL(URL(string: "midacommunity://order/track/\(ctx.attributes.orderId)"))
        } dynamicIsland: { ctx in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    Image(systemName: liveIcon(ctx.state.status)).foregroundColor(liveYellow).font(.title2)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    LiveEta(etaAt: ctx.state.etaAt).font(.title3.weight(.heavy)).foregroundColor(liveYellow).frame(maxWidth: 70)
                }
                DynamicIslandExpandedRegion(.center) {
                    VStack(spacing: 1) {
                        Text(ctx.state.title).font(.headline).lineLimit(1)
                        Text(ctx.attributes.place).font(.caption).foregroundColor(.secondary).lineLimit(1)
                    }
                }
                DynamicIslandExpandedRegion(.bottom) {
                    VStack(spacing: 6) {
                        LiveSteps(step: ctx.state.step)
                        HStack {
                            Text(ctx.state.detail).font(.caption).lineLimit(1)
                            Spacer()
                            Text("Kod \(ctx.attributes.code)").font(.caption.weight(.heavy)).foregroundColor(liveYellow)
                        }
                    }
                }
            } compactLeading: {
                Image(systemName: liveIcon(ctx.state.status)).foregroundColor(liveYellow)
            } compactTrailing: {
                LiveEta(etaAt: ctx.state.etaAt).foregroundColor(liveYellow).frame(maxWidth: 46)
            } minimal: {
                Image(systemName: liveIcon(ctx.state.status)).foregroundColor(liveYellow)
            }
            .widgetURL(URL(string: "midacommunity://order/track/\(ctx.attributes.orderId)"))
            .keylineTint(liveYellow)
        }
    }
}
