import SwiftUI

struct ContentView: View {
    var body: some View {
        ZStack {
            Color(red: 0.05, green: 0.35, blue: 0.25)
                .ignoresSafeArea()
            VStack(spacing: 16) {
                Image(systemName: "checkmark.seal.fill")
                    .font(.system(size: 72))
                    .foregroundStyle(.white)
                Text("Probe OK")
                    .font(.system(size: 44, weight: .bold))
                    .foregroundStyle(.white)
                Text("Built on GitHub Actions macOS runner\nRunning in iOS Simulator")
                    .font(.headline)
                    .multilineTextAlignment(.center)
                    .foregroundStyle(.white.opacity(0.85))
            }
            .padding()
        }
    }
}
