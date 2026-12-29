// Hospital Visit Navigator v3.1
import SwiftUI
import Vision
import AVFoundation
import UIKit
import PhotosUI

// MARK: - Model

struct VisitStep: Identifiable {
    let id = UUID()
    let icon: String
    let title: String
    let detail: String
    let spoken: String
}

enum SlipKind: String, CaseIterable, Identifiable {
    case outpatient = "Outpatient visit"
    case exam = "Exam / test"
    case pharmacy = "Pharmacy pickup"
    case unknown = "Hospital slip"
    var id: String { rawValue }
}

struct SlipFields {
    var kind: SlipKind = .unknown
    var department = ""
    var item = ""
    var time = ""
    var floor = ""
    var window = ""
    var queue = ""
    var bring = ""
    var foundCount: Int {
        [department, item, time, floor, window, queue].filter { !$0.isEmpty }.count
    }
}

// MARK: - Sample slips (demo data only, no real patient information)

struct SampleSlip: Identifiable {
    let id: String
    let title: String
    let subtitle: String
    let lines: [String]
    var text: String { lines.joined(separator: "\n") }

    /// Renders the sample as an image so the real Vision OCR path runs
    /// even in the Simulator, which has no camera.
    func renderedImage() -> UIImage {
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

    static let all: [SampleSlip] = [
        SampleSlip(id: "outpatient", title: "Outpatient slip",
                   subtitle: "Cardiology · Floor 3 · Window 12",
                   lines: [
                    "市立医院 CITY HOSPITAL",
                    "门诊就诊单 OUTPATIENT SLIP",
                    "科室 Department: Cardiology 心内科",
                    "时间 Time: 09:30",
                    "楼层 Floor: 3",
                    "窗口 Window: 12",
                    "排队号 Queue No: A128",
                    "请携带 Bring: ID card + insurance card",
                   ]),
        SampleSlip(id: "exam", title: "Exam slip",
                   subtitle: "Blood test · Floor 2 · Window 5",
                   lines: [
                    "市立医院 CITY HOSPITAL",
                    "检查单 EXAM SLIP",
                    "项目 Item: Blood test 抽血",
                    "时间 Time: 10:15",
                    "楼层 Floor: 2",
                    "窗口 Window: 5",
                    "排队号 Queue No: B042",
                    "请携带 Bring: This slip, fasting 空腹",
                   ]),
        SampleSlip(id: "pharmacy", title: "Pharmacy slip",
                   subtitle: "Pickup · Floor 1 · Window 7",
                   lines: [
                    "市立医院 CITY HOSPITAL",
                    "取药单 PHARMACY SLIP",
                    "取药窗口 Pickup Window: 7",
                    "时间 Time: 11:40",
                    "楼层 Floor: 1",
                    "排队号 Queue No: C207",
                    "请携带 Bring: Payment receipt",
                   ]),
    ]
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
        let handler = VNImageRequestHandler(
            cgImage: cgImage,
            orientation: CGImagePropertyOrientation(image.imageOrientation),
            options: [:])
        DispatchQueue.global(qos: .userInitiated).async {
            do { try handler.perform([request]) }
            catch { DispatchQueue.main.async { completion([]) } }
        }
    }
}

extension CGImagePropertyOrientation {
    init(_ orientation: UIImage.Orientation) {
        switch orientation {
        case .up: self = .up
        case .down: self = .down
        case .left: self = .left
        case .right: self = .right
        case .upMirrored: self = .upMirrored
        case .downMirrored: self = .downMirrored
        case .leftMirrored: self = .leftMirrored
        case .rightMirrored: self = .rightMirrored
        @unknown default: self = .up
        }
    }
}

// MARK: - Parser (deterministic rules, no trained model)

enum SlipParser {
    static func parse(_ text: String) -> SlipFields {
        var f = SlipFields()
        let lower = text.lowercased()
        if lower.contains("pharmacy") || text.contains("取药") {
            f.kind = .pharmacy
        } else if lower.contains("exam") || text.contains("检查") {
            f.kind = .exam
        } else if lower.contains("outpatient") || text.contains("门诊") {
            f.kind = .outpatient
        }
        f.queue = firstMatch(in: text, pattern: "[A-Z]\\s?\\d{3}")?
            .replacingOccurrences(of: " ", with: "") ?? ""
        f.floor = firstMatch(in: text, pattern: "(?:Floor|楼层)[:：]?\\s*(\\d{1,2})", group: 1) ?? ""
        f.window = firstMatch(
            in: text,
            pattern: "(?:Pickup Window|Window|取药窗口|窗口)[:：]?\\s*(\\d{1,2})",
            group: 1) ?? ""
        f.time = firstMatch(in: text, pattern: "\\d{1,2}:\\d{2}") ?? ""
        let departments = ["Cardiology", "Neurology", "Orthopedics", "Pediatrics",
                           "Ophthalmology", "Dermatology", "Internal Medicine",
                           "Radiology", "Laboratory"]
        f.department = departments.first { text.localizedCaseInsensitiveContains($0) } ?? ""
        let items = ["Blood test", "X-ray", "Ultrasound", "CT scan", "MRI", "ECG",
                     "Urine test", "Eye exam"]
        f.item = items.first { text.localizedCaseInsensitiveContains($0) } ?? ""
        if let bring = firstMatch(in: text, pattern: "(?:Bring|请携带)[:：]?\\s*(.+)", group: 1) {
            f.bring = bring.trimmingCharacters(in: .whitespaces)
        }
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

    /// Builds one-step cards, skipping any field the user left blank so a
    /// partial read never produces an empty instruction.
    static func steps(from f: SlipFields) -> [VisitStep] {
        var steps: [VisitStep] = []
        func add(_ icon: String, _ title: String, _ detail: String) {
            let n = steps.count + 1
            steps.append(VisitStep(icon: icon, title: title, detail: detail,
                                   spoken: "Step \(n). \(title). \(detail)"))
        }
        if !f.bring.isEmpty {
            add("bag.fill", "Bring these", f.bring)
        } else {
            add("bag.fill", "Bring your cards", "ID card + insurance card")
        }
        if !f.floor.isEmpty {
            let place = !f.department.isEmpty ? "\(f.department) department"
                : (!f.item.isEmpty ? f.item : f.kind.rawValue)
            add("building.2.fill", "Go to Floor \(f.floor)", place)
        }
        if !f.window.isEmpty {
            let label = f.kind == .pharmacy ? "Pickup Window \(f.window)" : "Window \(f.window)"
            let detail = f.kind == .pharmacy ? "Pick up your medicine here"
                : "Check in at this window"
            add("rectangle.on.rectangle.angled.fill", label, detail)
        }
        if !f.queue.isEmpty {
            var detail = "Wait for your number."
            if !f.time.isEmpty { detail = "Appointment at \(f.time). " + detail }
            add("ticket.fill", "Your number: \(f.queue)", detail)
        } else if !f.time.isEmpty {
            add("clock.fill", "Be there by \(f.time)", "Show your slip at the window.")
        }
        steps.append(VisitStep(
            icon: "checkmark.seal.fill",
            title: "You are all set",
            detail: "Show this screen if you need help.",
            spoken: "You are all set. Show this screen if you need help."))
        return steps
    }
}

// MARK: - Speech

final class Speaker {
    private let synth = AVSpeechSynthesizer()
    func speak(_ text: String, rate: Float = 0.45) {
        synth.stopSpeaking(at: .immediate)
        let utterance = AVSpeechUtterance(string: text)
        utterance.voice = AVSpeechSynthesisVoice(language: "en-US")
        utterance.rate = rate
        synth.speak(utterance)
    }
}

// MARK: - Camera (real device; Simulator has no camera)

struct CameraPicker: UIViewControllerRepresentable {
    var onImage: (UIImage) -> Void
    @Environment(\.dismiss) private var dismiss

    func makeUIViewController(context: Context) -> UIImagePickerController {
        let picker = UIImagePickerController()
        picker.sourceType = .camera
        picker.delegate = context.coordinator
        return picker
    }
    func updateUIViewController(_ vc: UIImagePickerController, context: Context) {}
    func makeCoordinator() -> Coordinator { Coordinator(self) }

    final class Coordinator: NSObject, UIImagePickerControllerDelegate,
                             UINavigationControllerDelegate {
        let parent: CameraPicker
        init(_ parent: CameraPicker) { self.parent = parent }
        func imagePickerController(
            _ picker: UIImagePickerController,
            didFinishPickingMediaWithInfo info: [UIImagePickerController.InfoKey: Any]
        ) {
            if let image = info[.originalImage] as? UIImage {
                parent.onImage(image)
            }
            parent.dismiss()
        }
        func imagePickerControllerDidCancel(_ picker: UIImagePickerController) {
            parent.dismiss()
        }
    }
}

// MARK: - UI

private let navy = Color(red: 0.04, green: 0.16, blue: 0.28)

struct ContentView: View {
    enum Screen { case home, confirm, steps, done }
    @State private var screen: Screen = .home
    @State private var fields = SlipFields()
    @State private var steps: [VisitStep] = []
    @State private var index = 0
    @State private var badge = ""
    @State private var ocrLines: [String] = []
    @State private var reading = false
    @State private var showCamera = false
    @State private var cameraUnavailable = false
    @State private var photoItem: PhotosPickerItem?
    private let speaker = Speaker()
    @AppStorage("textScale") private var textScale = 1  // 0 standard, 1 large, 2 extra large
    @AppStorage("speechRate") private var speechRate = 0.45

    var body: some View {
        ZStack {
            navy.ignoresSafeArea()
            VStack(spacing: 18) {
                header
                switch screen {
                case .home: home
                case .confirm: confirm
                case .steps: stepScreen
                case .done: doneScreen
                }
            }
            .padding(24)
            if reading {
                Color.black.opacity(0.55).ignoresSafeArea()
                VStack(spacing: 16) {
                    ProgressView().tint(.white).scaleEffect(1.8)
                    Text("Reading your slip…")
                        .font(.title2.bold()).foregroundStyle(.white)
                }
            }
        }
        .dynamicTypeSize(textScale == 0 ? .large : (textScale == 1 ? .xLarge : .accessibility2))
        .sheet(isPresented: $showCamera) {
            CameraPicker { image in read(image: image, sample: nil) }
                .ignoresSafeArea()
        }
        .alert("Camera not available", isPresented: $cameraUnavailable) {
            Button("OK", role: .cancel) {}
        } message: {
            Text("This device has no camera. Choose a photo instead, or try a sample slip.")
        }
        .onChange(of: photoItem) { _, item in
            guard let item else { return }
            Task {
                if let data = try? await item.loadTransferable(type: Data.self),
                   let image = UIImage(data: data) {
                    await MainActor.run { read(image: image, sample: nil) }
                }
                await MainActor.run { photoItem = nil }
            }
        }
    }

    private var header: some View {
        VStack(spacing: 6) {
            Text("Hospital Visit Navigator")
                .font(.system(size: 30, weight: .bold))
                .foregroundStyle(.white)
                .multilineTextAlignment(.center)
            Text(badge.isEmpty
                 ? "A hospital slip is a wall of small print.\nThis turns it into one big step at a time."
                 : badge)
                .font(.subheadline.bold())
                .foregroundStyle(.yellow)
                .multilineTextAlignment(.center)
        }
    }

    // MARK: Home

    private var home: some View {
        ScrollView {
            VStack(spacing: 14) {
                Button {
                    if UIImagePickerController.isSourceTypeAvailable(.camera) {
                        showCamera = true
                    } else {
                        cameraUnavailable = true
                    }
                } label: {
                    Label("Take a photo of your slip", systemImage: "camera.fill")
                        .font(.title3.bold())
                        .frame(maxWidth: .infinity, minHeight: 64)
                }
                .background(Color.yellow).foregroundStyle(.black)
                .clipShape(RoundedRectangle(cornerRadius: 18))
                .accessibilityLabel("Take a photo of your hospital slip")

                PhotosPicker(selection: $photoItem, matching: .images) {
                    Label("Choose a photo", systemImage: "photo.fill")
                        .font(.title3.bold())
                        .frame(maxWidth: .infinity, minHeight: 64)
                }
                .background(Color.white.opacity(0.18)).foregroundStyle(.white)
                .clipShape(RoundedRectangle(cornerRadius: 18))
                .accessibilityLabel("Choose a photo of your hospital slip")

                // Before -> after preview: the whole idea in one glance.
                HStack(spacing: 12) {
                    VStack(alignment: .leading, spacing: 3) {
                        Text("YOUR SLIP").font(.caption.bold()).foregroundStyle(.gray)
                        Text("Floor 3 · Window 12\nQueue A128 · 09:30")
                            .font(.footnote).foregroundStyle(.black.opacity(0.7))
                    }
                    Image(systemName: "arrow.right.circle.fill")
                        .font(.title).foregroundStyle(navy)
                    VStack(alignment: .leading, spacing: 3) {
                        Text("YOUR STEPS").font(.caption.bold()).foregroundStyle(.gray)
                        Text("Go to Floor 3")
                            .font(.title3.bold()).foregroundStyle(.black)
                    }
                    Spacer()
                }
                .padding(16)
                .background(Color.white.opacity(0.92))
                .clipShape(RoundedRectangle(cornerRadius: 18))
                .accessibilityElement(children: .combine)
                .accessibilityLabel("Example: a slip saying Floor 3, Window 12, Queue A128 becomes big step cards, starting with Go to Floor 3")

                Text("No slip handy? Try a sample:")
                    .font(.headline).foregroundStyle(.white)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.top, 8)

                ForEach(SampleSlip.all) { sample in
                    Button {
                        read(image: sample.renderedImage(), sample: sample)
                    } label: {
                        HStack {
                            Image(systemName: "doc.text.fill")
                                .font(.title2)
                            VStack(alignment: .leading, spacing: 2) {
                                Text(sample.title).font(.title3.bold())
                                Text(sample.subtitle).font(.subheadline)
                            }
                            Spacer()
                            Image(systemName: "chevron.right")
                        }
                        .padding(.horizontal, 18)
                        .frame(maxWidth: .infinity, minHeight: 64)
                    }
                    .background(Color.white).foregroundStyle(.black)
                    .clipShape(RoundedRectangle(cornerRadius: 18))
                    .accessibilityLabel("Try sample: \(sample.title), \(sample.subtitle)")
                }

                VStack(alignment: .leading, spacing: 10) {
                    Text("Reading comfort").font(.headline).foregroundStyle(.white)
                    Picker("Text size", selection: $textScale) {
                        Text("Standard").tag(0)
                        Text("Large").tag(1)
                        Text("Extra large").tag(2)
                    }
                    .pickerStyle(.segmented)
                    .accessibilityLabel("Text size")
                    HStack {
                        Text("Voice speed").foregroundStyle(.white)
                        Slider(value: $speechRate, in: 0.35...0.6)
                            .accessibilityLabel("Voice speed")
                    }
                }
                .padding(16)
                .background(Color.white.opacity(0.14))
                .clipShape(RoundedRectangle(cornerRadius: 18))

                Text("Your photo is read on this device only. Nothing is uploaded.")
                    .font(.footnote).foregroundStyle(.white.opacity(0.8))
                    .multilineTextAlignment(.center)
                    .padding(.top, 6)
            }
        }
    }

    // MARK: Confirm (editable — the trust step)

    private var confirm: some View {
        VStack(spacing: 14) {
            Text("Check what we read")
                .font(.system(size: 28, weight: .heavy))
                .foregroundStyle(.white)
            Text(fields.foundCount >= 2
                 ? "Fix anything that looks wrong, then make your step cards."
                 : "We could not read much. Please fill in what you can.")
                .font(.headline).foregroundStyle(.white.opacity(0.9))
                .multilineTextAlignment(.center)

            ScrollView {
                VStack(spacing: 12) {
                    Picker("Slip type", selection: $fields.kind) {
                        ForEach(SlipKind.allCases) { kind in
                            Text(kind.rawValue).tag(kind)
                        }
                    }
                    .pickerStyle(.menu)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(14)
                    .background(Color.white)
                    .clipShape(RoundedRectangle(cornerRadius: 16))
                    .accessibilityLabel("Slip type")

                    groupLabel("Where to go")
                    fieldRow("Department", "e.g. Cardiology", $fields.department)
                    fieldRow("Exam item", "e.g. Blood test", $fields.item)
                    groupLabel("When")
                    fieldRow("Time", "e.g. 09:30", $fields.time)
                    fieldRow("Floor", "e.g. 3", $fields.floor)
                    fieldRow("Window", "e.g. 12", $fields.window)
                    fieldRow("Queue number", "e.g. A128", $fields.queue)
                    groupLabel("What to bring")
                    fieldRow("Bring", "e.g. ID card + insurance card", $fields.bring)

                    if !ocrLines.isEmpty {
                        DisclosureGroup("What the camera read") {
                            VStack(alignment: .leading, spacing: 6) {
                                ForEach(ocrLines, id: \.self) { line in
                                    Text(line).font(.body)
                                        .frame(maxWidth: .infinity, alignment: .leading)
                                }
                            }
                            .padding(.top, 8)
                        }
                        .font(.headline)
                        .padding(14)
                        .background(Color.white.opacity(0.92))
                        .clipShape(RoundedRectangle(cornerRadius: 16))
                    }
                }
            }

            Button {
                steps = SlipParser.steps(from: fields)
                index = 0
                screen = .steps
                UINotificationFeedbackGenerator().notificationOccurred(.success)
            } label: {
                Label("Make my step cards", systemImage: "rectangle.stack.fill")
                    .font(.title3.bold())
                    .frame(maxWidth: .infinity, minHeight: 64)
            }
            .background(Color.yellow).foregroundStyle(.black)
            .clipShape(RoundedRectangle(cornerRadius: 18))
            .accessibilityLabel("Make my step cards from these details")

            Button("Start over") { reset() }
                .font(.headline).foregroundStyle(.white)
        }
    }

    private func groupLabel(_ text: String) -> some View {
        Text(text.uppercased())
            .font(.caption.bold()).foregroundStyle(.yellow)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.top, 6)
    }

    private func fieldRow(_ label: String, _ placeholder: String,
                          _ value: Binding<String>) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack {
                Text(label).font(.headline).foregroundStyle(navy)
                if value.wrappedValue.isEmpty {
                    Label("Please check", systemImage: "exclamationmark.circle.fill")
                        .font(.caption.bold()).foregroundStyle(.orange)
                }
            }
            TextField(placeholder, text: value)
                .font(.system(size: 24, weight: .semibold))
                .foregroundStyle(.black)
                .autocorrectionDisabled()
                .accessibilityLabel(label)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(14)
        .background(Color.white)
        .clipShape(RoundedRectangle(cornerRadius: 16))
        .overlay(RoundedRectangle(cornerRadius: 16)
            .stroke(value.wrappedValue.isEmpty ? Color.orange : Color.clear, lineWidth: 2))
    }

    // MARK: Steps

    private var stepScreen: some View {
        VStack(spacing: 18) {
            VStack(spacing: 8) {
                HStack(spacing: 6) {
                    ForEach(steps.indices, id: \.self) { i in
                        Capsule()
                            .fill(i <= index ? Color.yellow : Color.white.opacity(0.3))
                            .frame(height: 8)
                    }
                }
                .animation(.easeInOut, value: index)
                Text("Step \(index + 1) of \(steps.count)")
                    .font(.headline).foregroundStyle(.white)
            }
            .accessibilityElement(children: .combine)
            .accessibilityLabel("Step \(index + 1) of \(steps.count)")

            if !steps.isEmpty {
                let step = steps[index]
                VStack(spacing: 18) {
                    ZStack {
                        Circle().fill(navy.opacity(0.1)).frame(width: 128, height: 128)
                        Image(systemName: step.icon)
                            .font(.system(size: 60))
                            .foregroundStyle(navy)
                    }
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
                .id(index)
                .transition(.move(edge: .trailing).combined(with: .opacity))

                HStack(spacing: 14) {
                    Button {
                        speaker.speak(steps[index].spoken, rate: Float(speechRate))
                    } label: {
                        Label("Listen", systemImage: "speaker.wave.2.fill")
                            .font(.title3.bold())
                            .frame(maxWidth: .infinity, minHeight: 60)
                    }
                    .background(Color.white.opacity(0.18)).foregroundStyle(.white)
                    .clipShape(RoundedRectangle(cornerRadius: 18))
                    .accessibilityLabel("Listen to this step")

                    Button {
                        UINotificationFeedbackGenerator().notificationOccurred(.success)
                        withAnimation(.easeInOut) {
                            if index < steps.count - 1 { index += 1 } else { screen = .done }
                        }
                    } label: {
                        Label(index == steps.count - 1 ? "Done" : "Done, next",
                              systemImage: "checkmark.circle.fill")
                            .font(.title3.bold())
                            .frame(maxWidth: .infinity, minHeight: 60)
                    }
                    .background(Color.yellow).foregroundStyle(.black)
                    .clipShape(RoundedRectangle(cornerRadius: 18))
                    .accessibilityLabel("Done, go to next step")
                }
                HStack {
                    Button("Back") { if index > 0 { index -= 1 } }
                        .font(.headline).foregroundStyle(.white)
                        .disabled(index == 0)
                    Spacer()
                    Button("Check details") { screen = .confirm }
                        .font(.headline).foregroundStyle(.white)
                    Spacer()
                    Button("Start over") { reset() }
                        .font(.headline).foregroundStyle(.white)
                }
            }
        }
    }

    // MARK: Done (closing loop: recap + restart)

    private var doneScreen: some View {
        ScrollView {
            VStack(spacing: 18) {
                Image(systemName: "checkmark.seal.fill")
                    .font(.system(size: 72)).foregroundStyle(.yellow)
                Text("You made it")
                    .font(.system(size: 40, weight: .heavy)).foregroundStyle(.white)
                Text("Here is your visit at a glance.\nShow this screen if you need help.")
                    .font(.headline).foregroundStyle(.white.opacity(0.9))
                    .multilineTextAlignment(.center)
                VStack(alignment: .leading, spacing: 12) {
                    ForEach(steps) { step in
                        HStack(spacing: 12) {
                            Image(systemName: "checkmark.circle.fill")
                                .foregroundStyle(.green).font(.title3)
                            VStack(alignment: .leading, spacing: 2) {
                                Text(step.title).font(.headline).foregroundStyle(.black)
                                Text(step.detail).font(.subheadline)
                                    .foregroundStyle(.black.opacity(0.7))
                            }
                        }
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(20)
                .background(Color.white)
                .clipShape(RoundedRectangle(cornerRadius: 24))
                Button {
                    speaker.speak("You made it. " + steps.map(\.title).joined(separator: ". "),
                                  rate: Float(speechRate))
                } label: {
                    Label("Listen to summary", systemImage: "speaker.wave.2.fill")
                        .font(.title3.bold())
                        .frame(maxWidth: .infinity, minHeight: 60)
                }
                .background(Color.white.opacity(0.18)).foregroundStyle(.white)
                .clipShape(RoundedRectangle(cornerRadius: 18))
                Button {
                    reset()
                } label: {
                    Label("Start a new visit", systemImage: "arrow.counterclockwise")
                        .font(.title3.bold())
                        .frame(maxWidth: .infinity, minHeight: 64)
                }
                .background(Color.yellow).foregroundStyle(.black)
                .clipShape(RoundedRectangle(cornerRadius: 18))
            }
        }
    }

    // MARK: Pipeline

    private func reset() {
        screen = .home
        fields = SlipFields()
        steps = []
        index = 0
        badge = ""
        ocrLines = []
    }

    /// One pipeline for camera, photo library, and samples.
    /// `sample` is non-nil only for demo slips, where a text fallback keeps
    /// the demo usable if OCR is unavailable; the badge says which ran.
    private func read(image: UIImage, sample: SampleSlip?) {
        reading = true
        SlipOCR.recognize(image: image) { lines in
            reading = false
            ocrLines = lines
            let parsed = SlipParser.parse(lines.joined(separator: "\n"))
            if parsed.foundCount >= 3 {
                fields = parsed
                badge = "✓ Read from your slip on-device (Vision OCR)"
            } else if let sample {
                fields = SlipParser.parse(sample.text)
                badge = "Sample slip loaded (OCR unavailable here)"
            } else {
                fields = parsed
                badge = "Please check the details below"
            }
            screen = .confirm
        }
    }
}
