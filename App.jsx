import { useState, useRef } from "react";
import {
  FREQUENCY_MODES,
  generateRandomPin,
  transmitText,
  listenForAck,
  SoundBeamReceiver,
} from "./utils/soundBeamEngine";

const PRESETS = [
  { label: "👋 Quick Test", value: "HI" },
  { label: "🆘 SOS Alert", value: "SOS: NEED HELP" },
  { label: "📶 Wi-Fi Pass", value: "WIFI:Hack2026" },
  { label: "💸 UPI ID", value: "pay@upi" },
];

export default function App() {
  const [text, setText] = useState("HI");
  const [pin, setPin] = useState("");
  const [generatedPin, setGeneratedPin] = useState("");
  const pinRef = useRef("");

  const [modeKey, setModeKey] = useState("ULTRASONIC");
  const modeRef = useRef("ULTRASONIC");

  const [progress, setProgress] = useState(0);
  const [deliveryStatus, setDeliveryStatus] = useState("");
  const [status, setStatus] = useState("Idle");
  const [received, setReceived] = useState("");
  const [liveBits, setLiveBits] = useState("");
  const [showDebug, setShowDebug] = useState(false);
  const [copied, setCopied] = useState(false);
  const [levels, setLevels] = useState({ syncE: -100, bit0E: -100, bit1E: -100, endE: -100 });
  const [listening, setListening] = useState(false);

  const receiverRef = useRef(null);
  const canvasRef = useRef(null);

  const activeMode = FREQUENCY_MODES[modeKey];

  const handleGeneratePin = () => {
    const newPin = generateRandomPin();
    setGeneratedPin(newPin);
    setPin(newPin);
    pinRef.current = newPin;
  };

  const handleManualPinChange = (val) => {
    const clean = val.replace(/\D/g, "").slice(0, 6);
    setGeneratedPin("");
    setPin(clean);
    pinRef.current = clean;
  };

  const handleClearPin = () => {
    setGeneratedPin("");
    setPin("");
    pinRef.current = "";
  };

  const handleModeChange = (newMode) => {
    setModeKey(newMode);
    modeRef.current = newMode;
  };

  const handleAttachGPS = () => {
    if (!navigator.geolocation) {
      setText("SOS: GPS unavailable on this browser");
      return;
    }
    setText("Fetching GPS...");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude.toFixed(5);
        const lng = pos.coords.longitude.toFixed(5);
        setText(`SOS GPS: ${lat},${lng}`);
      },
      () => {
        setText("SOS: NEED HELP (Enable Location)");
      },
      { enableHighAccuracy: true, timeout: 6000 }
    );
  };

  const drawSpectrum = (byteData, info) => {
    if (!info) return;
    setLevels({
      syncE: Math.round(info.syncE),
      bit0E: Math.round(info.bit0E),
      bit1E: Math.round(info.bit1E),
      endE: Math.round(info.endE),
    });

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const w = canvas.width;
    const h = canvas.height;

    ctx.fillStyle = "#060b14";
    ctx.fillRect(0, 0, w, h);

    const binSize = info.sampleRate / info.fftSize;
    const startBin = Math.max(0, Math.floor(info.mode.VIEW_MIN_HZ / binSize));
    const endBin = Math.min(byteData.length - 1, Math.ceil(info.mode.VIEW_MAX_HZ / binSize));
    const totalBins = Math.max(1, endBin - startBin);
    const barW = w / totalBins;

    for (let i = 0; i < totalBins; i++) {
      const val = byteData[startBin + i] || 0;
      const barH = (val / 255) * h;
      ctx.fillStyle = val > 140 ? "#22d3ee" : "#3b82f6";
      ctx.fillRect(i * barW, h - barH, Math.max(1, barW - 1), barH);
    }
  };

  const handleSend = async () => {
    if (!text.trim()) return;
    setProgress(0);
    setDeliveryStatus("📡 Transmitting over acoustic frequency...");
    await transmitText(text, setProgress, pinRef.current, modeRef.current);

    setDeliveryStatus("⏳ Waiting for Receiver confirmation beep...");
    const acked = await listenForAck(modeRef.current, 1600);
    if (acked) {
      setDeliveryStatus("✅ Delivered & Verified by Receiver!");
    } else {
      setDeliveryStatus("📡 Signal Sent (Check receiver screen)");
    }
  };

  const toggleListen = async () => {
    if (listening) {
      receiverRef.current?.stop();
      setListening(false);
    } else {
      setLiveBits("");
      setReceived("");
      setCopied(false);
      const rx = new SoundBeamReceiver({
        onStatus: setStatus,
        onBit: (bits) => setLiveBits(bits),
        onSpectrum: drawSpectrum,
        getPin: () => pinRef.current,
        getMode: () => modeRef.current,
        onMessage: (res) => {
          setReceived(res.text || "⚠️ Wrong PIN or noisy signal — try again");
        },
      });
      await rx.start();
      receiverRef.current = rx;
      setListening(true);
    }
  };

  const handleCopy = () => {
    if (!received) return;
    navigator.clipboard?.writeText(received);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const isSOS = received.toUpperCase().includes("SOS");
  const gpsMatch = received.match(/(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)/);
  const isUpi = received.includes("@") && !received.includes(" ");
  const isLink = /^https?:\/\//i.test(received.trim());

  return (
    <div style={{ padding: "24px 16px", fontFamily: "monospace", background: "#060b14", color: "#f8fafc", minHeight: "100vh" }}>
      <div style={{ maxWidth: 800, margin: "0 auto" }}>
        {/* Header */}
        <div style={{ textAlign: "center", marginBottom: 20 }}>
          <h1 style={{ color: "#38bdf8", fontSize: 30, margin: "0 0 6px" }}>⚡ SoundBeam</h1>
          <p style={{ color: "#94a3b8", margin: 0, fontSize: 13 }}>
            Air-Gapped Frequency Transfer • Zero Wi-Fi • Zero Bluetooth • 100% Offline PWA
          </p>
        </div>

        {/* TOP CARD: Connect to Other Device */}
        <div style={{ padding: 20, background: "#0f172a", border: "1px solid #1e3a8a", borderRadius: 14, marginBottom: 18 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 14 }}>
            <h2 style={{ color: "#38bdf8", margin: 0, fontSize: 18 }}>🔗 Connect to Other Device</h2>
            <span style={{ padding: "4px 10px", borderRadius: 20, fontSize: 12, background: pin ? "#064e3b" : "#1e293b", color: pin ? "#34d399" : "#94a3b8", border: "1px solid #334155" }}>
              {pin ? `🔒 Paired Session (PIN: ${pin})` : "🌐 Open Broadcast (No PIN)"}
            </span>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 14, marginBottom: 16 }}>
            {/* Device A: Generate Random PIN */}
            <div style={{ padding: 14, background: "#1e293b", borderRadius: 10, border: "1px solid #334155" }}>
              <div style={{ fontSize: 12, color: "#94a3b8", marginBottom: 8 }}>Option A — Generate PIN on this device:</div>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <button
                  onClick={handleGeneratePin}
                  style={{ padding: "9px 14px", cursor: "pointer", background: "#2563eb", color: "#fff", border: "none", borderRadius: 8, fontWeight: "bold", fontSize: 13 }}
                >
                  🎲 Generate PIN
                </button>
                {generatedPin && (
                  <span style={{ fontSize: 22, fontWeight: "bold", color: "#22d3ee", letterSpacing: 4, background: "#0f172a", padding: "4px 12px", borderRadius: 8, border: "1px solid #0284c7" }}>
                    {generatedPin}
                  </span>
                )}
              </div>
            </div>

            {/* Device B: Enter PIN */}
            <div style={{ padding: 14, background: "#1e293b", borderRadius: 10, border: "1px solid #334155" }}>
              <div style={{ fontSize: 12, color: "#94a3b8", marginBottom: 8 }}>Option B — Enter PIN from other device:</div>
              <div style={{ display: "flex", gap: 8 }}>
                <input
                  type="text"
                  inputMode="numeric"
                  placeholder="Enter 4-digit PIN"
                  value={pin}
                  onChange={(e) => handleManualPinChange(e.target.value)}
                  style={{ flex: 1, padding: "8px 12px", borderRadius: 8, border: "1px solid #475569", background: "#0f172a", color: "#22d3ee", fontSize: 15, letterSpacing: 2 }}
                />
                {pin && (
                  <button
                    onClick={handleClearPin}
                    style={{ padding: "8px 12px", cursor: "pointer", background: "#334155", color: "#cbd5e1", border: "none", borderRadius: 8, fontSize: 12 }}
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* How to Connect Steps */}
          <div style={{ padding: 12, background: "#060b14", borderRadius: 10, border: "1px solid #1e293b", fontSize: 12, color: "#cbd5e1" }}>
            <strong style={{ color: "#38bdf8" }}>📋 How to Connect (4 Steps):</strong>
            <ol style={{ margin: "6px 0 0", paddingLeft: 20, lineHeight: 1.7 }}>
              <li>Open SoundBeam on both devices (works offline in Airplane Mode once loaded).</li>
              <li>Click <strong>🎲 Generate PIN</strong> on Device 1, then type that exact PIN into Device 2.</li>
              <li>Keep both devices within <strong>15–40 cm</strong> and tap <strong>🎧 Start Listening</strong> on the Receiver.</li>
              <li>Type any message (or pick a preset) on the Sender and click <strong>🔊 Send Over Frequency</strong>.</li>
            </ol>
          </div>
        </div>

        {/* Frequency Band Selector */}
        <div style={{ display: "flex", gap: 10, marginBottom: 18, flexWrap: "wrap" }}>
          {Object.values(FREQUENCY_MODES).map((m) => (
            <button
              key={m.id}
              onClick={() => handleModeChange(m.id)}
              style={{
                flex: 1,
                minWidth: 240,
                padding: "10px 14px",
                cursor: "pointer",
                borderRadius: 10,
                fontWeight: "bold",
                fontSize: 12,
                border: modeKey === m.id ? "2px solid #22d3ee" : "1px solid #334155",
                background: modeKey === m.id ? "#0c4a6e" : "#0f172a",
                color: modeKey === m.id ? "#e0f2fe" : "#94a3b8",
              }}
            >
              {m.label}
            </button>
          ))}
        </div>

        {/* Transmit Card */}
        <div style={{ padding: 20, border: "1px solid #1e293b", borderRadius: 14, background: "#0f172a" }}>
          <h2 style={{ color: "#e2e8f0", marginTop: 0, fontSize: 18 }}>📡 Transmit</h2>

          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
            {PRESETS.map((p) => (
              <button
                key={p.label}
                onClick={() => setText(p.value)}
                style={{ padding: "6px 12px", fontSize: 12, cursor: "pointer", background: "#1e293b", color: "#38bdf8", border: "1px solid #334155", borderRadius: 20 }}
              >
                {p.label}
              </button>
            ))}
            <button
              onClick={handleAttachGPS}
              style={{ padding: "6px 12px", fontSize: 12, cursor: "pointer", background: "#3f1d2e", color: "#fb7185", border: "1px solid #881337", borderRadius: 20 }}
            >
              📍 Attach Offline GPS
            </button>
          </div>

          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Type any message, Tamil text, link, or secret..."
            style={{ width: "100%", boxSizing: "border-box", padding: 12, marginBottom: 12, borderRadius: 8, border: "1px solid #334155", background: "#1e293b", color: "#fff", fontSize: 16 }}
          />

          <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
            <button
              onClick={handleSend}
              style={{ padding: "12px 24px", cursor: "pointer", background: "linear-gradient(90deg, #0284c7, #2563eb)", color: "#fff", border: "none", borderRadius: 8, fontWeight: "bold", fontSize: 14 }}
            >
              {progress > 0 && progress < 100 ? `Beaming... (${progress}%)` : "🔊 Send Over Frequency"}
            </button>
            {deliveryStatus && (
              <span style={{ fontSize: 13, color: deliveryStatus.includes("✅") ? "#4ade80" : "#38bdf8" }}>
                {deliveryStatus}
              </span>
            )}
          </div>
        </div>

        {/* Receive Card */}
        <div style={{ marginTop: 18, padding: 20, border: "1px solid #1e293b", borderRadius: 14, background: "#0f172a" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
            <h2 style={{ color: "#e2e8f0", margin: 0, fontSize: 18 }}>🎙️ Receive</h2>
            <button
              onClick={() => setShowDebug((s) => !s)}
              style={{ padding: "4px 10px", fontSize: 11, cursor: "pointer", background: "#1e293b", color: "#94a3b8", border: "1px solid #334155", borderRadius: 6 }}
            >
              {showDebug ? "Hide Signal Meter" : "Show Signal Meter"}
            </button>
          </div>

          <button
            onClick={toggleListen}
            style={{ padding: "12px 24px", cursor: "pointer", background: listening ? "#dc2626" : "#16a34a", color: "#fff", border: "none", borderRadius: 8, fontWeight: "bold", fontSize: 14 }}
          >
            {listening ? "⏹ Stop Listening" : "🎧 Start Listening"}
          </button>

          <p style={{ marginTop: 14, color: "#cbd5e1", fontSize: 14 }}>
            Status: <strong style={{ color: "#38bdf8" }}>{status}</strong>
          </p>

          {showDebug && (
            <div style={{ display: "flex", gap: 14, fontSize: 12, color: "#fbbf24", marginBottom: 8, flexWrap: "wrap" }}>
              <span>Sync({activeMode.SYNC_FREQ}Hz): {levels.syncE} dB</span>
              <span>Bit0({activeMode.BIT_0_FREQ}Hz): {levels.bit0E} dB</span>
              <span>Bit1({activeMode.BIT_1_FREQ}Hz): {levels.bit1E} dB</span>
              <span>End({activeMode.END_FREQ}Hz): {levels.endE} dB</span>
            </div>
          )}

          <canvas
            ref={canvasRef}
            width={600}
            height={100}
            style={{ width: "100%", height: 100, borderRadius: 8, border: "1px solid #334155", marginTop: 6 }}
          />

          {liveBits && (
            <p style={{ fontSize: 11, color: "#22d3ee", wordBreak: "break-all", marginTop: 8 }}>
              Live Bits: {liveBits}
            </p>
          )}

          <div
            style={{
              padding: 16,
              background: isSOS ? "#450a0a" : "#1e293b",
              border: isSOS ? "2px solid #ef4444" : "1px solid #334155",
              marginTop: 12,
              fontSize: 20,
              borderRadius: 10,
              color: isSOS ? "#fca5a5" : "#4ade80",
              fontWeight: "bold",
              textAlign: "center",
              minHeight: 28,
            }}
          >
            {received || "Waiting for frequency signal..."}
          </div>

          {/* Smart Action Buttons when message arrives */}
          {received && !received.startsWith("⚠️") && (
            <div style={{ display: "flex", gap: 10, justifyContent: "center", marginTop: 12, flexWrap: "wrap" }}>
              <button
                onClick={handleCopy}
                style={{ padding: "8px 14px", fontSize: 12, cursor: "pointer", background: "#334155", color: "#fff", border: "none", borderRadius: 8 }}
              >
                {copied ? "✅ Copied!" : "📋 Copy Message"}
              </button>

              {gpsMatch && (
                <a
                  href={`https://maps.google.com/?q=${gpsMatch[1]},${gpsMatch[2]}`}
                  target="_blank"
                  rel="noreferrer"
                  style={{ padding: "8px 14px", fontSize: 12, background: "#dc2626", color: "#fff", textDecoration: "none", borderRadius: 8, fontWeight: "bold" }}
                >
                  🗺️ Open GPS in Maps
                </a>
              )}

              {isUpi && (
                <a
                  href={`upi://pay?pa=${encodeURIComponent(received.trim())}`}
                  style={{ padding: "8px 14px", fontSize: 12, background: "#16a34a", color: "#fff", textDecoration: "none", borderRadius: 8, fontWeight: "bold" }}
                >
                  💸 Open UPI App
                </a>
              )}

              {isLink && (
                <a
                  href={received.trim()}
                  target="_blank"
                  rel="noreferrer"
                  style={{ padding: "8px 14px", fontSize: 12, background: "#2563eb", color: "#fff", textDecoration: "none", borderRadius: 8, fontWeight: "bold" }}
                >
                  🔗 Open Link
                </a>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}