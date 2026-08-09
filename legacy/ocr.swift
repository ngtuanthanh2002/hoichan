// Đọc chữ trong ảnh bằng bộ nhận dạng Vision có sẵn của macOS.
// Chạy hoàn toàn ngoại tuyến, không cần cài thêm thư viện nào.
//   Biên dịch: swiftc -O ocr.swift -o ocr
//   Dùng:      ./ocr <đường-dẫn-ảnh>   →  in ra JSON {text, lines[]}

import Foundation
import CoreGraphics
import ImageIO
import Vision

func fail(_ msg: String, _ code: Int32) -> Never {
    FileHandle.standardError.write((msg + "\n").data(using: .utf8)!)
    exit(code)
}

guard CommandLine.arguments.count > 1 else { fail("usage: ocr <image>", 2) }
let url = URL(fileURLWithPath: CommandLine.arguments[1])

guard let src = CGImageSourceCreateWithURL(url as CFURL, nil),
      let original = CGImageSourceCreateImageAtIndex(src, 0, nil) else {
    fail("không đọc được ảnh: \(url.path)", 3)
}

// Vision bỏ qua ảnh còn kênh trong suốt (PNG chụp màn hình, HEIC…) và ảnh quá to
// thì rất chậm — nên vẽ lại lên nền trắng đục, đồng thời giới hạn cạnh dài 3000px.
func flatten(_ img: CGImage) -> CGImage {
    let maxSide = 3000.0
    let scale = min(1.0, maxSide / Double(max(img.width, img.height)))
    let w = max(1, Int(Double(img.width) * scale))
    let h = max(1, Int(Double(img.height) * scale))
    guard let ctx = CGContext(data: nil, width: w, height: h,
                              bitsPerComponent: 8, bytesPerRow: 0,
                              space: CGColorSpaceCreateDeviceRGB(),
                              bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) else { return img }
    ctx.setFillColor(CGColor(red: 1, green: 1, blue: 1, alpha: 1))
    ctx.fill(CGRect(x: 0, y: 0, width: w, height: h))
    ctx.interpolationQuality = .high
    ctx.draw(img, in: CGRect(x: 0, y: 0, width: w, height: h))
    return ctx.makeImage() ?? img
}
let image = flatten(original)

let request = VNRecognizeTextRequest()
request.recognitionLevel = .accurate
request.usesLanguageCorrection = true
// vi-VT là mã tiếng Việt của Vision; kèm en-US cho số và từ viết tắt
let wanted = ["vi-VT", "en-US"]
let available = (try? request.supportedRecognitionLanguages()) ?? []
request.recognitionLanguages = wanted.filter { available.contains($0) }

let handler = VNImageRequestHandler(cgImage: image, options: [:])
do { try handler.perform([request]) } catch { fail("OCR lỗi: \(error)", 4) }

struct Line { let text: String; let x: Double; let y: Double; let h: Double; let conf: Double }

var lines: [Line] = []
for obs in (request.results ?? []) {
    guard let top = obs.topCandidates(1).first else { continue }
    let b = obs.boundingBox                      // gốc toạ độ Vision ở góc dưới-trái
    lines.append(Line(text: top.string,
                      x: Double(b.minX),
                      y: Double(1 - b.maxY),     // đổi sang gốc trên-trái cho dễ đọc
                      h: Double(b.height),
                      conf: Double(top.confidence)))
}

// Sắp theo thứ tự đọc: trên xuống dưới, trái sang phải.
// Vision đã tách sẵn mỗi dòng chữ thành một kết quả nên KHÔNG gộp thêm —
// gộp nhầm sẽ trộn lẫn nội dung của hai dòng kề nhau.
// Dung sai chỉ dùng để quyết định hai đoạn có nằm cùng hàng khi so trái/phải.
let heights = lines.map { $0.h }.sorted()
let medianH = heights.isEmpty ? 0.02 : heights[heights.count / 2]
let tol = medianH * 0.4
lines.sort { a, b in
    abs(a.y - b.y) > tol ? a.y < b.y : a.x < b.x
}

let rows: [[String: Any]] = lines.map { ["text": $0.text, "y": $0.y, "x": $0.x, "conf": $0.conf] }
let fullText = lines.map { $0.text }.joined(separator: "\n")

let out: [String: Any] = ["text": fullText, "lines": rows]
let data = try! JSONSerialization.data(withJSONObject: out, options: [])
FileHandle.standardOutput.write(data)
