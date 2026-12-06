import ActivityKit
import ExpoModulesCore

// Widget extension-dakı (plugins/ios-widget/MidaLive.swift) ilə eyni ad və sahələr — ActivityKit bunları ad ilə uyğunlaşdırır
@available(iOS 16.1, *)
struct MidaOrderAttributes: ActivityAttributes {
  public struct ContentState: Codable, Hashable {
    var status: String
    var title: String
    var detail: String
    var step: Int
    var etaAt: Double
  }
  var orderId: Int
  var place: String
  var code: String
}

public class MidaLiveModule: Module {
  public func definition() -> ModuleDefinition {
    Name("MidaLive")

    Function("isSupported") { () -> Bool in
      if #available(iOS 16.2, *) {
        return ActivityAuthorizationInfo().areActivitiesEnabled
      }
      return false
    }

    // aktiv sifariş: yoxdursa başlat, varsa yenilə (eyni anda bir kart)
    AsyncFunction("upsert") { (p: [String: Any]) async -> Bool in
      guard #available(iOS 16.2, *) else { return false }
      let orderId = (p["orderId"] as? NSNumber)?.intValue ?? 0
      let state = MidaOrderAttributes.ContentState(
        status: p["status"] as? String ?? "new",
        title: p["title"] as? String ?? "",
        detail: p["detail"] as? String ?? "",
        step: (p["step"] as? NSNumber)?.intValue ?? 0,
        etaAt: (p["etaAt"] as? NSNumber)?.doubleValue ?? 0
      )
      let content = ActivityContent(state: state, staleDate: Date().addingTimeInterval(2 * 3600))
      if let a = Activity<MidaOrderAttributes>.activities.first(where: { $0.attributes.orderId == orderId }) {
        await a.update(content)
        return true
      }
      for a in Activity<MidaOrderAttributes>.activities {
        await a.end(nil, dismissalPolicy: .immediate)
      }
      guard ActivityAuthorizationInfo().areActivitiesEnabled else { return false }
      let attrs = MidaOrderAttributes(orderId: orderId, place: p["place"] as? String ?? "MİDA", code: p["code"] as? String ?? "")
      do {
        _ = try Activity.request(attributes: attrs, content: content, pushType: nil)
        return true
      } catch {
        return false
      }
    }

    // sifariş bitdi: son vəziyyəti göstər və bir az sonra yığ (orderId 0 — hamısı)
    AsyncFunction("end") { (p: [String: Any]) async in
      guard #available(iOS 16.2, *) else { return }
      let orderId = (p["orderId"] as? NSNumber)?.intValue ?? 0
      let state = MidaOrderAttributes.ContentState(
        status: p["status"] as? String ?? "delivered",
        title: p["title"] as? String ?? "",
        detail: p["detail"] as? String ?? "",
        step: 3,
        etaAt: 0
      )
      for a in Activity<MidaOrderAttributes>.activities where orderId == 0 || a.attributes.orderId == orderId {
        await a.end(ActivityContent(state: state, staleDate: nil), dismissalPolicy: .after(Date().addingTimeInterval(10 * 60)))
      }
    }
  }
}
