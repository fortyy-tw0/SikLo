import SwiftUI
import WidgetKit

/// The Home Screen widget for a calendar someone shared with this iPhone.
/// It picks today's words from the plan, and looks for newer dates a few times a day (WidgetPlan.swift).
struct Moment: TimelineEntry {
    let date: Date
    let name: String
    let title: String
    let detail: String

    static func empty(_ date: Date) -> Moment {
        Moment(date: date, name: "SikLo", title: "No calendar here yet", detail: "Open a shared link in SikLo first")
    }
}

struct Provider: TimelineProvider {
    func placeholder(in context: Context) -> Moment { .empty(Date()) }

    func getSnapshot(in context: Context, completion: @escaping (Moment) -> Void) {
        completion(moments().first ?? .empty(Date()))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<Moment>) -> Void) {
        Task {
            await WidgetPlan.refresh()
            completion(Timeline(entries: moments(), policy: .after(Date().addingTimeInterval(4 * 3600))))
        }
    }

    /// One for now and one for each midnight ahead.
    private func moments() -> [Moment] {
        let now = Date()
        guard let plan = WidgetPlan.read()?.plan else { return [.empty(now)] }
        let calendar = Calendar(identifier: .gregorian)
        let read = DateFormatter()
        read.calendar = calendar
        read.locale = Locale(identifier: "en_US_POSIX")
        read.dateFormat = "yyyy-MM-dd"
        let today = calendar.startOfDay(for: now)
        var out: [Moment] = []
        var end = today
        for day in plan.days {
            guard let date = read.date(from: day.d), date >= today else { continue }
            out.append(Moment(date: max(date, now), name: plan.name, title: day.t, detail: day.s))
            end = calendar.date(byAdding: .day, value: 1, to: date) ?? date
        }
        out.append(Moment(date: max(end, now), name: plan.name, title: "No newer dates yet", detail: "Open SikLo to check"))
        return out
    }
}

struct PartnerWidgetView: View {
    let moment: Moment

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(moment.name).font(.caption.bold()).foregroundColor(Color("Accent")).lineLimit(1)
            Text(moment.title).font(.headline).minimumScaleFactor(0.8).lineLimit(3)
            Text(moment.detail).font(.caption).foregroundColor(.secondary).minimumScaleFactor(0.8).lineLimit(3)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .privacySensitive()
        .card()
    }
}

private extension View {
    @ViewBuilder func card() -> some View {
        if #available(iOS 17.0, *) {
            containerBackground(Color("Card"), for: .widget)
        } else {
            padding().background(Color("Card"))
        }
    }
}

@main
struct PartnerWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "PartnerWidget", provider: Provider()) { PartnerWidgetView(moment: $0) }
            .configurationDisplayName("Shared calendar")
            .description("Shows a calendar someone shared with you.")
            .supportedFamilies([.systemSmall, .systemMedium])
    }
}
