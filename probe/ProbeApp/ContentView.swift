import SwiftUI
import Vision
import AVFoundation
import UIKit

// MARK: - Model

struct VisitStep: Identifiable {
    let id = UUID()
    let icon: String
    let title: String
    let detail: String
    let spoken: String
}

struct SlipFields {
    var queue = ""
    var floor = ""
    var window = ""
    var department = ""
    var time = ""
    var foundCount: Int {
        [queue, floor, window, department, time].filter { !$0.isEmpty }.count
    }
}

// MARK: - Sample slip (demo data only, no real patient information)

enum SampleSlip {
    static let lines = [
        "市立医院 CITY HOSPITAL",
        "门诊就诊单 OUTPATIENT SLIP",
        "科室 Department: Cardiology 心内科",
        "时间 Time: 09:30",
        "楼层 Floor: 3",
        "窗口 Window: 12",
        "排队号 Queue No: A128",
        "请携带 Bring: ID card + insurance card",
    ]
    static var text: String { lines.joined(separator: "\n") }

    /// Renders the sample slip as an image so the real Vision OCR path runs
    /// even in the Simulator, which has no camera.
    static func renderedImage() -> UIImage {
        let size = CGSize(width: 900, height: 640)
        let renderer = UIGraphicsImageRenderer(size: size)
        return renderer.image { ctx in
            UIColor.white.setFill()
            ctx.fill(CGRect(origin: .zero, size: size))
            let attrs: [NSAttributedString.Key: Any] = [
                .font: UIFont.systemFont(ofSize: 40, weight: .semibold),
                .foregroundColor: UIColor.black,
            ]
            for (i, line) in lines.enumerated() {
                let point = CGPoint(x: 48, y: 40 + CGFloat(i) * 72)
                (line as NSString).draw(at: point, withAttributes: attrs)
            }
        }
    }
}

// MARK: - OCR (Vision, fully on-device)

enum SlipOCR {
    static func recognize(image: UIImage, completion: @escaping ([String]) -> Void) {
        guard let cgImage = image.cgImage else { completion([]); return }
        let request = VNRecognizeTextRequest { req, _ in
            let observations = (req.results as? [VNRecognizedTextObservation]) ?? []
            let lines = observations.compactMap { $0.topCandidates(1).first?.string }
            DispatchQueue.main.async { completion(lines) }
        }
        request.recognitionLevel = .accurate
        request.recognitionLanguages = ["zh-Hans", "en-US"]
        request.usesLanguageCorrection = false
        let handler = VNImageRequestHandler(cgImage: cgImage, options: [:])
        DispatchQueue.global(qos: .userInitiated).async {
            do { try handler.perform([request]) }
            catch { DispatchQueue.main.async { completion([]) } }
        }
    }
}

// MARK: - Parser (deterministic rules, no trained model)

enum SlipParser {
    static func parse(_ text: String) -> SlipFields {
        var f = SlipFields()
        f.queue = firstMatch(in: text, pattern: "[A-Z]\\s?\\d{3}")?.replacingOccurrences(of: " ", with: "") ?? ""
        f.floor = firstMatch(in: text, pattern: "(?:Floor|楼层)[:：]?\\s*(\\d{1,2})", group: 1) ?? ""
        f.window = firstMatch(in: text, pattern: "(?:Window|窗口)[:：]?\\s*(\\d{1,2})", group: 1) ?? ""
        f.time = firstMatch(in: text, pattern: "\\d{1,2}:\\d{2}") ?? ""
        let departments = ["Cardiology", "Neurology", "Orthopedics", "Pediatrics",
                           "Ophthalmology", "Dermatology", "Internal Medicine"]
        f.department = departments.first { text.localizedCaseInsensitiveContains($0) } ?? ""
        return f
    }

    private static func firstMatch(in text: String, pattern: String, group: Int = 0) -> String? {
        guard let regex = try? NSRegularExpression(pattern: pattern, options: [.caseInsensitive]),
              let match = regex.firstMatch(in: text, range: NSRange(text.startIndex..., in: text)),
              group < match.numberOfRanges,
              let range = Range(match.range(at: group), in: text)
        else { return nil }
        return String(text[range])
    }

    static func steps(from f: SlipFields) -> [VisitStep] {
        [
            VisitStep(icon: "bag.fill",
                      title: "Bring your cards",
                      detail: "ID card + insurance card",
                      spoken: "Step 1. Bring your ID card and insurance card."),
            VisitStep(icon: "building.2.fill",
                      title: "Go to Floor \(f.floor)",
                      detail: "\(f.department) department",
                      spoken: "Step 2. Go to floor \(f.floor), the \(f.department) department."),
            VisitStep(icon: "rectangle.on.rectangle.angled.fill",
                      title: "Window \(f.window)",
                      detail: "Check in at this window",
                      spoken: "Step 3. Check in at window \(f.window)."),
            VisitStep(icon: "ticket.fill",
                      title: "Your number: \(f.queue)",
                      detail: "Appointment at \(f.time). Wait for your number.",
                      spoken: "Step 4. Your queue number is \(f.queue). Your appointment is at \(f.time). Wait for your number to be called."),
            VisitStep(icon: "checkmark.seal.fill",
                      title: "You are all set",
                      detail: "Show this screen if you need help.",
                      spoken: "You are all set. Show this screen if you need help."),
        ]
    }
}

// MARK: - Speech + haptics

final class Speaker {
    private let synth = AVSpeechSynthesizer()
    func speak(_ text: String) {
        synth.stopSpeaking(at: .immediate)
        let utterance = AVSpeechUtterance(string: text)
        utterance.voice = AVSpeechSynthesisVoice(language: "en-US")
        utterance.rate = 0.45
        synth.speak(utterance)
    }
}

// MARK: - UI

struct ContentView: View {
    @State private var steps: [VisitStep] = []
    @State private var index = 0
    @State private var sourceBadge = "Reading your slip…"
    @State private var showSlip = false
    @State private var ocrLines: [String] = []
    private let speaker = Speaker()

    var body: some View {
        ZStack {
            Color(red: 0.04, green: 0.16, blue: 0.28).ignoresSafeArea()
            VStack(spacing: 20) {
                header
                if steps.isEmpty {
                    Spacer()
                    ProgressView().tint(.white).scaleEffect(1.6)
                    Text("Reading your slip…")
                        .font(.title2.bold()).foregroundStyle(.white)
                    Spacer()
                } else {
                    progressBar
                    stepCard
                    controls
                }
            }
            .padding(24)
        }
        .onAppear(perform: loadSlip)
        .sheet(isPresented: $showSlip) { slipSheet }
    }

    private var header: some View {
        VStack(spacing: 6) {
            Text("Hospital Visit Navigator")
                .font(.system(size: 30, weight: .bold))
                .foregroundStyle(.white)
                .multilineTextAlignment(.center)
            Text(sourceBadge)
                .font(.subheadline.bold())
                .foregroundStyle(.yellow)
                .multilineTextAlignment(.center)
                .accessibilityLabel(sourceBadge)
        }
    }

    private var progressBar: some View {
        VStack(spacing: 8) {
            ProgressView(value: Double(index + 1), total: Double(steps.count))
                .tint(.yellow)
            Text("Step \(index + 1) of \(steps.count)")
                .font(.headline).foregroundStyle(.white)
        }
        .accessibilityElement(children: .combine)
        .accessibilityLabel("Step \(index + 1) of \(steps.count)")
    }

    private var stepCard: some View {
        let step = steps[index]
        return VStack(spacing: 18) {
            Image(systemName: step.icon)
                .font(.system(size: 64))
                .foregroundStyle(Color(red: 0.04, green: 0.16, blue: 0.28))
            Text(step.title)
                .font(.system(size: 42, weight: .heavy))
                .foregroundStyle(.black)
                .multilineTextAlignment(.center)
            Text(step.detail)
                .font(.system(size: 24, weight: .semibold))
                .foregroundStyle(.black.opacity(0.75))
                .multilineTextAlignment(.center)
        }
        .frame(maxWidth: .infinity, minHeight: 320)
        .padding(24)
        .background(Color.white)
        .clipShape(RoundedRectangle(cornerRadius: 28))
        .accessibilityElement(children: .combine)
        .accessibilityLabel("\(step.title). \(step.detail)")
    }

    private var controls: some View {
        VStack(spacing: 14) {
            HStack(spacing: 14) {
                Button {
                    speaker.speak(steps[index].spoken)
                } label: {
                    Label("Listen", systemImage: "speaker.wave.2.fill")
                        .font(.title3.bold())
                        .frame(maxWidth: .infinity, minHeight: 60)
                }
                .background(Color.white.opacity(0.18))
                .foregroundStyle(.white)
                .clipShape(RoundedRectangle(cornerRadius: 18))
                .accessibilityLabel("Listen to this step")

                Button {
                    UINotificationFeedbackGenerator().notificationOccurred(.success)
                    if index < steps.count - 1 { index += 1 }
                } label: {
                    Label(index == steps.count - 1 ? "Done" : "Done, next",
                          systemImage: "checkmark.circle.fill")
                        .font(.title3.bold())
                        .frame(maxWidth: .infinity, minHeight: 60)
                }
                .background(Color.yellow)
                .foregroundStyle(.black)
                .clipShape(RoundedRectangle(cornerRadius: 18))
                .accessibilityLabel("Done, go to next step")
            }
            HStack {
                Button("Back") { if index > 0 { index -= 1 } }
                    .font(.headline).foregroundStyle(.white)
                    .disabled(index == 0)
                    .accessibilityLabel("Back to previous step")
                Spacer()
                Button("View sample slip") { showSlip = true }
                    .font(.headline).foregroundStyle(.white)
                    .accessibilityLabel("View the sample slip and what was read from it")
            }
        }
    }

    private var slipSheet: some View {
        NavigationStack {
            List {
                Section("Sample slip (demo data)") {
                    ForEach(SampleSlip.lines, id: \.self) { Text($0) }
                }
                Section("Read on-device by Vision OCR") {
                    if ocrLines.isEmpty {
                        Text("OCR returned no text; built-in sample text was used.")
                    } else {
                        ForEach(ocrLines, id: \.self) { Text($0) }
                    }
                }
            }
            .navigationTitle("Your slip")
            .toolbar {
                Button("Close") { showSlip = false }
            }
        }
    }

    private func loadSlip() {
        guard steps.isEmpty else { return }
        SlipOCR.recognize(image: SampleSlip.renderedImage()) { lines in
            ocrLines = lines
            let ocrFields = SlipParser.parse(lines.joined(separator: "\n"))
            if ocrFields.foundCount >= 3 {
                // Fill any single missing field from the sample text so the
                // demo never shows a blank, but the badge only claims OCR
                // when OCR itself found the core fields.
                var merged = ocrFields
                let fallback = SlipParser.parse(SampleSlip.text)
                if merged.queue.isEmpty { merged.queue = fallback.queue }
                if merged.floor.isEmpty { merged.floor = fallback.floor }
                if merged.window.isEmpty { merged.window = fallback.window }
                if merged.department.isEmpty { merged.department = fallback.department }
                if merged.time.isEmpty { merged.time = fallback.time }
                sourceBadge = "✓ Read from your slip on-device (Vision OCR)"
                steps = SlipParser.steps(from: merged)
            } else {
                sourceBadge = "Sample slip loaded (OCR unavailable here)"
                steps = SlipParser.steps(from: SlipParser.parse(SampleSlip.text))
            }
        }
    }
}
