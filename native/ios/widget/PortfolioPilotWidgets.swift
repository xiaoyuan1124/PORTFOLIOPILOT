import Foundation
import SwiftUI
import WidgetKit

// Contract v1 is intentionally read-only. The containing App must explicitly
// opt in before it publishes any personal portfolio data to this App Group.
// The widget never reads WebView localStorage or invents market prices.
private enum SharedSnapshot {
    static let appGroup = "group.com.sy1124.portfoliopilot"
    static let key = "portfolio-widget-snapshot-v1"
    static let consentKey = "portfolio-widget-enabled-v1"

    struct WatchItem: Codable, Identifiable {
        let symbol: String
        let name: String
        let close: Double
        let changePct: Double?
        let date: String
        var id: String { symbol }
    }

    struct MarketItem: Codable {
        let date: String
        let close: Double
        let values: [Double]
        let contract: String?
        let kind: String
        var valid: Bool {
            close.isFinite && close > 0 && values.count <= 60 &&
            values.allSatisfy { $0.isFinite && $0 > 0 } &&
            (kind == "daily" || kind == "intraday") && date.count == 10
        }
    }

    struct MarketSummary: Codable {
        let taiex: MarketItem?
        let txDay: MarketItem?
        let txNight: MarketItem?
        var valid: Bool {
            (taiex?.valid ?? true) && (txDay?.valid ?? true) && txNight == nil
        }
    }

    struct Snapshot: Codable {
        let version: Int
        let enabled: Bool
        let isDemo: Bool
        let generatedAt: String
        let totalTwd: Double
        let gainPct: Double?
        let quoteDate: String?
        let watchlist: [WatchItem]
        let market: MarketSummary?
    }

    static func load() -> Snapshot? {
        guard
            let defaults = UserDefaults(suiteName: appGroup),
            defaults.bool(forKey: consentKey),
            let value = defaults.string(forKey: key),
            let bytes = value.data(using: .utf8),
            let snapshot = try? JSONDecoder().decode(Snapshot.self, from: bytes),
            snapshot.version == 1,
            snapshot.enabled,
            !snapshot.isDemo,
            snapshot.totalTwd.isFinite,
            snapshot.totalTwd >= 0,
            snapshot.gainPct == nil || snapshot.gainPct!.isFinite,
            (snapshot.market?.valid ?? true),
            snapshot.watchlist.count <= 3,
            snapshot.watchlist.allSatisfy({ $0.close.isFinite && $0.close > 0 &&
                ($0.changePct == nil || $0.changePct!.isFinite) })
        else {
            return nil
        }
        return snapshot
    }
}

private struct PortfolioEntry: TimelineEntry {
    let date: Date
    let snapshot: SharedSnapshot.Snapshot?
}

private struct PortfolioProvider: TimelineProvider {
    func placeholder(in context: Context) -> PortfolioEntry {
        PortfolioEntry(date: .now, snapshot: nil)
    }

    func getSnapshot(in context: Context, completion: @escaping (PortfolioEntry) -> Void) {
        completion(PortfolioEntry(date: .now, snapshot: SharedSnapshot.load()))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<PortfolioEntry>) -> Void) {
        let entry = PortfolioEntry(date: .now, snapshot: SharedSnapshot.load())
        // This is a local snapshot, not a real-time quote subscription.
        // WidgetKit retains control over the actual refresh schedule.
        completion(Timeline(entries: [entry], policy: .after(Date().addingTimeInterval(60 * 60))))
    }
}

private enum WidgetPalette {
    static let background = Color(red: 0.10, green: 0.17, blue: 0.14)
    static let muted = Color(red: 0.70, green: 0.78, blue: 0.73)
    static let positive = Color(red: 0.94, green: 0.64, blue: 0.56)
    static let negative = Color(red: 0.57, green: 0.84, blue: 0.66)
}

private struct PortfolioSmallView: View {
    let entry: PortfolioEntry

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Label("PortfolioPilot", systemImage: "chart.bar.fill")
                .font(.system(size: 12, weight: .bold))
                .foregroundStyle(.white)

            Spacer(minLength: 2)

            if let snapshot = entry.snapshot {
                Text("投資組合總值")
                    .font(.caption2)
                    .foregroundStyle(WidgetPalette.muted)
                Text(snapshot.totalTwd.formatted(.currency(code: "TWD").precision(.fractionLength(0))))
                    .font(.system(size: 21, weight: .bold, design: .rounded))
                    .lineLimit(1)
                    .minimumScaleFactor(0.7)
                    .foregroundStyle(.white)
                    .privacySensitive()
                if let change = snapshot.gainPct {
                    Text(String(format: "%+.2f%%", change))
                        .font(.caption)
                        .fontWeight(.semibold)
                        .foregroundStyle(change >= 0 ? WidgetPalette.positive : WidgetPalette.negative)
                        .privacySensitive()
                }
                Text("本機資料 · 非即時")
                    .font(.system(size: 10))
                    .foregroundStyle(WidgetPalette.muted)
            } else {
                Text("保護你的投資資料")
                    .font(.system(size: 15, weight: .semibold))
                    .foregroundStyle(.white)
                Text("開啟 App 後才會設定小工具資料")
                    .font(.caption2)
                    .foregroundStyle(WidgetPalette.muted)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .padding(14)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .containerBackground(WidgetPalette.background, for: .widget)
        .widgetURL(URL(string: "portfoliopilot://portfolio?tab=risk"))
    }
}

private struct WatchlistRow: View {
    let item: SharedSnapshot.WatchItem

    var body: some View {
        HStack(spacing: 8) {
            Text(item.symbol)
                .font(.system(size: 13, weight: .semibold, design: .rounded))
                .foregroundStyle(.white)
                .frame(width: 64, alignment: .leading)
            Text(item.name)
                .font(.system(size: 12))
                .foregroundStyle(WidgetPalette.muted)
                .lineLimit(1)
            Spacer(minLength: 4)
            Text(String(format: "%.2f", item.close))
                .font(.system(size: 12, weight: .semibold, design: .rounded))
                .foregroundStyle(.white)
                .privacySensitive()
            if let change = item.changePct {
                Text(String(format: "%+.2f%%", change))
                    .font(.system(size: 11, weight: .semibold))
                    .foregroundStyle(change >= 0 ? WidgetPalette.positive : WidgetPalette.negative)
                    .privacySensitive()
                    .frame(width: 64, alignment: .trailing)
            }
        }
    }
}

private struct WatchlistMediumView: View {
    let entry: PortfolioEntry

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Label("自選股", systemImage: "chart.line.uptrend.xyaxis")
                    .font(.system(size: 14, weight: .bold))
                    .foregroundStyle(.white)
                Spacer()
                Text("最近收盤 · 非即時")
                    .font(.system(size: 10))
                    .foregroundStyle(WidgetPalette.muted)
            }

            if let snapshot = entry.snapshot, !snapshot.watchlist.isEmpty {
                ForEach(Array(snapshot.watchlist.prefix(3))) { item in
                    WatchlistRow(item: item)
                }
                Spacer(minLength: 0)
                Text("資料日：\(snapshot.quoteDate ?? "未確認")")
                    .font(.system(size: 10))
                    .foregroundStyle(WidgetPalette.muted)
            } else {
                Spacer(minLength: 0)
                Text("尚未啟用自選股小工具")
                    .font(.system(size: 15, weight: .semibold))
                    .foregroundStyle(.white)
                Text("資料不會自動顯示於鎖定或主畫面")
                    .font(.caption)
                    .foregroundStyle(WidgetPalette.muted)
                Spacer(minLength: 0)
            }
        }
        .padding(14)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .containerBackground(WidgetPalette.background, for: .widget)
        .widgetURL(URL(string: "portfoliopilot://portfolio?tab=risk"))
    }
}

private struct PortfolioOverviewWidget: Widget {
    let kind = "PortfolioPilotPortfolioOverview"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: PortfolioProvider()) { entry in
            PortfolioSmallView(entry: entry)
        }
        .configurationDisplayName("投資總覽")
        .description("查看最後同步的本機投資摘要，非即時報價。")
        .supportedFamilies([.systemSmall])
    }
}

private struct PortfolioWatchlistWidget: Widget {
    let kind = "PortfolioPilotWatchlist"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: PortfolioProvider()) { entry in
            WatchlistMediumView(entry: entry)
        }
        .configurationDisplayName("自選股收盤資訊")
        .description("查看本機同意共享的最新官方收盤快照。")
        .supportedFamilies([.systemMedium])
    }
}

private struct MarketMiniView: View {
    let title: String
    let item: SharedSnapshot.MarketItem?
    var body: some View {
        VStack(alignment: .leading, spacing: 3) {
            Text(title).font(.caption2).foregroundStyle(WidgetPalette.muted)
            if let item = item {
                Text(item.close.formatted(.number.precision(.fractionLength(0...2))))
                    .font(.system(size: 15, weight: .bold, design: .rounded))
                    .foregroundStyle(.white).lineLimit(1).minimumScaleFactor(0.65)
                if item.values.count >= 2, let lo = item.values.min(), let hi = item.values.max() {
                    GeometryReader { proxy in
                        Path { path in
                            let span = max(hi - lo, 0.000001)
                            for (idx, value) in item.values.enumerated() {
                                let x = proxy.size.width * CGFloat(idx) / CGFloat(item.values.count - 1)
                                let y = hi == lo ? proxy.size.height / 2 : proxy.size.height * CGFloat((hi - value) / span)
                                let point = CGPoint(x: x, y: y)
                                if idx == 0 { path.move(to: point) } else { path.addLine(to: point) }
                            }
                        }.stroke(Color(red: 0.65, green: 0.82, blue: 0.91), lineWidth: 1.4)
                    }.frame(height: 27).accessibilityLabel("已取得的官方觀測值走勢")
                } else {
                    Text("走勢不足").font(.caption2).foregroundStyle(WidgetPalette.muted)
                }
                Text(item.date + (item.kind == "intraday" ? " 分時" : " 日線"))
                    .font(.system(size: 9)).foregroundStyle(WidgetPalette.muted).lineLimit(1)
            } else {
                Text("尚無已核對資料").font(.caption2).foregroundStyle(WidgetPalette.muted)
            }
        }.frame(maxWidth: .infinity, alignment: .leading)
    }
}

private struct PortfolioMarketWidget: Widget {
    let kind = "PortfolioPilotMarket"
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: PortfolioProvider()) { entry in
            VStack(alignment: .leading, spacing: 7) {
                Text("台股市場 · 非即時").font(.system(size: 13, weight: .bold)).foregroundStyle(.white)
                HStack(alignment: .top, spacing: 12) {
                    MarketMiniView(title: "加權指數", item: entry.snapshot?.market?.taiex)
                    MarketMiniView(title: "台指期日盤", item: entry.snapshot?.market?.txDay)
                }
                Spacer(minLength: 0)
                Text("夜盤：尚無已驗證資料").font(.system(size: 10)).foregroundStyle(WidgetPalette.muted)
            }
            .padding(14)
            .containerBackground(WidgetPalette.background, for: .widget)
        }
        .configurationDisplayName("台股市場走勢")
        .description("最後核對的加權指數與台指期日盤觀測；夜盤未取得不補猜。")
        .supportedFamilies([.systemMedium])
    }
}

@main
struct PortfolioPilotWidgets: WidgetBundle {
    var body: some Widget {
        PortfolioOverviewWidget()
        PortfolioWatchlistWidget()
        PortfolioMarketWidget()
    }
}
