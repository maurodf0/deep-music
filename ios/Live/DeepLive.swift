import ActivityKit
import AppIntents
import SwiftUI
import WidgetKit

@main
struct DeepLiveBundle: WidgetBundle {
    var body: some Widget { DeepLiveWidget() }
}

struct DeepLiveWidget: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: DeepLiveAttributes.self) { ctx in
            LockScreenView(s: ctx.state)
                .padding(.horizontal, 16)
                .padding(.vertical, 14)
                .activityBackgroundTint(Color(red: 0.05, green: 0.05, blue: 0.07).opacity(0.82))
                .activitySystemActionForegroundColor(.white)
        } dynamicIsland: { ctx in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    Cover(s: ctx.state, size: 54, radius: 12).padding(.leading, 4)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    Controls(s: ctx.state, size: 22).padding(.trailing, 4).frame(maxHeight: .infinity)
                }
                DynamicIslandExpandedRegion(.center) {
                    Titles(s: ctx.state).frame(maxWidth: .infinity, alignment: .leading)
                }
                DynamicIslandExpandedRegion(.bottom) {
                    Progress(s: ctx.state).padding(.horizontal, 4)
                }
            } compactLeading: {
                Cover(s: ctx.state, size: 22, radius: 6)
            } compactTrailing: {
                Image(systemName: ctx.state.playing ? "waveform" : "pause.fill")
                    .font(.system(size: 13, weight: .semibold))
                    .foregroundColor(.white)
            } minimal: {
                Cover(s: ctx.state, size: 22, radius: 11)
            }
        }
    }
}

private struct LockScreenView: View {
    let s: DeepLiveAttributes.ContentState
    var body: some View {
        VStack(spacing: 12) {
            HStack(spacing: 12) {
                Cover(s: s, size: 52, radius: 10)
                Titles(s: s)
                Spacer(minLength: 4)
                Controls(s: s, size: 24)
            }
            Progress(s: s)
        }
        .foregroundColor(.white)
    }
}

private struct Cover: View {
    let s: DeepLiveAttributes.ContentState
    let size: CGFloat
    let radius: CGFloat
    var body: some View {
        Group {
            if let d = s.art, let img = UIImage(data: d) {
                Image(uiImage: img).resizable().aspectRatio(contentMode: .fill)
            } else {
                ZStack {
                    Color(red: 0.12, green: 0.12, blue: 0.16)
                    Image(systemName: "music.note").font(.system(size: size * 0.42, weight: .semibold)).foregroundColor(.white.opacity(0.7))
                }
            }
        }
        .frame(width: size, height: size)
        .clipShape(RoundedRectangle(cornerRadius: radius, style: .continuous))
    }
}

private struct Titles: View {
    let s: DeepLiveAttributes.ContentState
    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(s.title).font(.system(size: 15, weight: .semibold)).lineLimit(1).foregroundColor(.white)
            Text(s.artist).font(.system(size: 13)).lineLimit(1).foregroundColor(.white.opacity(0.65))
        }
    }
}

private struct Controls: View {
    let s: DeepLiveAttributes.ContentState
    let size: CGFloat
    var body: some View {
        HStack(spacing: size * 0.9) {
            if #available(iOS 17.0, *) {
                Button(intent: DeepLiveCommand("previous")) { icon("backward.fill", size * 0.8) }.buttonStyle(.plain)
                Button(intent: DeepLiveCommand("toggle")) { icon(s.playing ? "pause.fill" : "play.fill", size) }.buttonStyle(.plain)
                Button(intent: DeepLiveCommand("next")) { icon("forward.fill", size * 0.8) }.buttonStyle(.plain)
            } else {
                icon(s.playing ? "pause.fill" : "play.fill", size)
            }
        }
    }
    private func icon(_ name: String, _ sz: CGFloat) -> some View {
        Image(systemName: name).font(.system(size: sz, weight: .semibold)).foregroundColor(.white)
    }
}

private struct Progress: View {
    let s: DeepLiveAttributes.ContentState
    var body: some View {
        if s.duration > 1 {
            HStack(spacing: 8) {
                if s.playing {
                    Text(timerInterval: s.start...s.start.addingTimeInterval(s.duration), countsDown: false)
                        .font(.system(size: 11, weight: .medium).monospacedDigit())
                        .foregroundColor(.white.opacity(0.6))
                        .frame(width: 40, alignment: .leading)
                    ProgressView(timerInterval: s.start...s.start.addingTimeInterval(s.duration), countsDown: false, label: { EmptyView() }, currentValueLabel: { EmptyView() })
                        .tint(.white)
                } else {
                    Text(clock(s.position))
                        .font(.system(size: 11, weight: .medium).monospacedDigit())
                        .foregroundColor(.white.opacity(0.6))
                        .frame(width: 40, alignment: .leading)
                    ProgressView(value: min(s.position, s.duration), total: s.duration).tint(.white)
                }
                Text(clock(s.duration))
                    .font(.system(size: 11, weight: .medium).monospacedDigit())
                    .foregroundColor(.white.opacity(0.6))
                    .frame(width: 40, alignment: .trailing)
            }
        }
    }
    private func clock(_ t: Double) -> String {
        let v = max(0, Int(t))
        return String(format: "%d:%02d", v / 60, v % 60)
    }
}
