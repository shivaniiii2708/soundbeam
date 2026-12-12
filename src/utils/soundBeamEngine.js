// src/utils/soundBeamEngine.js

export const FREQUENCY_MODES = {
  ULTRASONIC: {
    id: "ULTRASONIC",
    label: "🤫 Near-Ultrasonic (15.5–18.5 kHz • Silent)",
    BIT_0_FREQ: 15500,
    BIT_1_FREQ: 16500,
    SYNC_FREQ: 17500,
    END_FREQ: 18500,
    ACK_FREQ: 19200,
    VIEW_MIN_HZ: 14500,
    VIEW_MAX_HZ: 19800,
  },
  AUDIBLE: {
    id: "AUDIBLE",
    label: "🔊 Audible Band (1.4–3.2 kHz • Long Range)",
    BIT_0_FREQ: 1400,
    BIT_1_FREQ: 2000,
    SYNC_FREQ: 2600,
    END_FREQ: 3200,
    ACK_FREQ: 3600,
    VIEW_MIN_HZ: 0,
    VIEW_MAX_HZ: 4200,
  },
};

export const CONFIG = {
  BIT_DURATION: 0.1, // 100ms per bit
  THRESHOLD: -95,
  SNR_MARGIN: 3,
};

// Cryptographically random 4-digit pairing PIN
export function generateRandomPin() {
  if (window.crypto && window.crypto.getRandomValues) {
    const arr = new Uint32Array(1);
    window.crypto.getRandomValues(arr);
    return String(1000 + (arr[0] % 9000));
  }
  return String(Math.floor(1000 + Math.random() * 9000));
}

function xorBytes(bytes, pin) {
  if (!pin) return bytes;
  const pinBytes = new TextEncoder().encode(pin);
  const out = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) {
    out[i] = bytes[i] ^ pinBytes[i % pinBytes.length];
  }
  return out;
}

function textToBits(text, pin = "") {
  const rawBytes = new TextEncoder().encode(text);
  const payload = xorBytes(rawBytes, pin);
  let bits = "";
  let checksum = 0;

  for (let i = 0; i < payload.length; i++) {
    checksum ^= payload[i];
    bits += payload[i].toString(2).padStart(8, "0");
  }
  bits += checksum.toString(2).padStart(8, "0");
  return bits;
}

function bitsToText(bits, pin = "") {
  if (bits.length < 16 || bits.length % 8 !== 0) {
    return { text: "", valid: false };
  }
  const bytes = [];
  for (let i = 0; i < bits.length; i += 8) {
    bytes.push(parseInt(bits.slice(i, i + 8), 2));
  }
  const receivedChecksum = bytes.pop();
  let calcChecksum = 0;
  for (const b of bytes) {
    calcChecksum ^= b;
  }
  if (calcChecksum !== receivedChecksum) {
    return { text: "", valid: false };
  }
  try {
    const decrypted = xorBytes(new Uint8Array(bytes), pin);
    const text = new TextDecoder("utf-8", { fatal: true }).decode(decrypted);
    return { text, valid: true };
  } catch {
    return { text: "", valid: false };
  }
}

async function playAckTone(modeKey = "ULTRASONIC") {
  try {
    const mode = FREQUENCY_MODES[modeKey] || FREQUENCY_MODES.ULTRASONIC;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    const ctx = new AudioCtx();
    if (ctx.state === "suspended") await ctx.resume();

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(mode.ACK_FREQ, ctx.currentTime);

    gain.gain.setValueAtTime(0.001, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(0.85, ctx.currentTime + 0.02);
    gain.gain.setValueAtTime(0.85, ctx.currentTime + 0.3);
    gain.gain.linearRampToValueAtTime(0.001, ctx.currentTime + 0.34);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.36);

    setTimeout(() => ctx.close(), 450);
  } catch {
    // Ignore if audio playback blocked
  }
}

// Listen briefly for Receiver's ACK confirmation tone
export async function listenForAck(modeKey = "ULTRASONIC", timeoutMs = 1800) {
  const mode = FREQUENCY_MODES[modeKey] || FREQUENCY_MODES.ULTRASONIC;
  let stream;
  let ctx;
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    ctx = new AudioCtx();
    if (ctx.state === "suspended") await ctx.resume();

    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });

    const source = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;
    const silentGain = ctx.createGain();
    silentGain.gain.value = 0;

    source.connect(analyser);
    analyser.connect(silentGain);
    silentGain.connect(ctx.destination);

    const freqData = new Float32Array(analyser.frequencyBinCount);
    const binSize = ctx.sampleRate / analyser.fftSize;
    const ackBin = Math.round(mode.ACK_FREQ / binSize);
    const noiseBin = Math.round(mode.BIT_0_FREQ / binSize);

    return await new Promise((resolve) => {
      const start = performance.now();
      let hits = 0;

      const check = () => {
        if (performance.now() - start > timeoutMs) {
          resolve(false);
          return;
        }
        analyser.getFloatFrequencyData(freqData);
        const ackE = Math.max(
          freqData[ackBin - 1] ?? -100,
          freqData[ackBin] ?? -100,
          freqData[ackBin + 1] ?? -100
        );
        const noiseE = freqData[noiseBin] ?? -100;

        if (ackE > CONFIG.THRESHOLD && ackE > noiseE + 4) {
          hits++;
          if (hits >= 3) {
            resolve(true);
            return;
          }
        }
        requestAnimationFrame(check);
      };
      check();
    });
  } catch {
    return false;
  } finally {
    stream?.getTracks().forEach((t) => t.stop());
    ctx?.close();
  }
}

// 1. TRANSMITTER
export async function transmitText(text, onProgress, pin = "", modeKey = "ULTRASONIC") {
  const mode = FREQUENCY_MODES[modeKey] || FREQUENCY_MODES.ULTRASONIC;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  const ctx = new AudioCtx();
  if (ctx.state === "suspended") await ctx.resume();

  const bits = textToBits(text, pin);
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "sine";
  osc.connect(gain);
  gain.connect(ctx.destination);

  let now = ctx.currentTime + 0.08;
  const d = CONFIG.BIT_DURATION;

  // Smooth fade-in eliminates speaker pop/click in ultrasonic mode
  osc.frequency.setValueAtTime(mode.SYNC_FREQ, now);
  gain.gain.setValueAtTime(0.001, now);
  gain.gain.linearRampToValueAtTime(0.95, now + 0.025);
  now += d * 3;

  // Data + Checksum Bits
  for (let i = 0; i < bits.length; i++) {
    const freq = bits[i] === "1" ? mode.BIT_1_FREQ : mode.BIT_0_FREQ;
    osc.frequency.setValueAtTime(freq, now);
    now += d;
  }

  // End Tone + smooth fade-out
  osc.frequency.setValueAtTime(mode.END_FREQ, now);
  now += d * 3;
  gain.gain.setValueAtTime(0.95, now - 0.025);
  gain.gain.linearRampToValueAtTime(0.001, now);

  osc.start();
  osc.stop(now + 0.05);

  const totalMs = (now - ctx.currentTime) * 1000;
  return new Promise((resolve) => {
    const start = Date.now();
    const timer = setInterval(() => {
      const pct = Math.min(100, Math.round(((Date.now() - start) / totalMs) * 100));
      if (onProgress) onProgress(pct);
      if (pct >= 100) {
        clearInterval(timer);
        ctx.close();
        resolve();
      }
    }, 50);
  });
}

// 2. RECEIVER
export class SoundBeamReceiver {
  constructor({ onStatus, onBit, onMessage, onSpectrum, getPin, getMode }) {
    this.onStatus = onStatus;
    this.onBit = onBit;
    this.onMessage = onMessage;
    this.onSpectrum = onSpectrum;
    this.getPin = getPin || (() => "");
    this.getMode = getMode || (() => "ULTRASONIC");
    this.isListening = false;
    this.state = "IDLE";
    this.bits = "";
    this.syncFrames = 0;
  }

  async start() {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AudioCtx();
      if (this.ctx.state === "suspended") await this.ctx.resume();

      let stream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false,
          },
        });
      } catch {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      }

      if (this.ctx.state === "suspended") await this.ctx.resume();

      this.source = this.ctx.createMediaStreamSource(stream);
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 2048;
      this.analyser.smoothingTimeConstant = 0.05;

      this.silentGain = this.ctx.createGain();
      this.silentGain.gain.value = 0;

      this.source.connect(this.analyser);
      this.analyser.connect(this.silentGain);
      this.silentGain.connect(this.ctx.destination);

      this.stream = stream;
      this.freqData = new Float32Array(this.analyser.frequencyBinCount);
      this.byteData = new Uint8Array(this.analyser.frequencyBinCount);
      this.isListening = true;
      this.state = "IDLE";
      this.syncFrames = 0;

      const mode = FREQUENCY_MODES[this.getMode()] || FREQUENCY_MODES.ULTRASONIC;
      this.onStatus?.(`Listening on ${mode.SYNC_FREQ} Hz Sync Band...`);
      this.loop();
    } catch (err) {
      this.onStatus?.(`❌ Mic Error: ${err.message}`);
    }
  }

  getEnergyAt(targetFreq) {
    const binSize = this.ctx.sampleRate / this.analyser.fftSize;
    const bin = Math.round(targetFreq / binSize);
    return Math.max(
      this.freqData[bin - 2] ?? -100,
      this.freqData[bin - 1] ?? -100,
      this.freqData[bin] ?? -100,
      this.freqData[bin + 1] ?? -100,
      this.freqData[bin + 2] ?? -100
    );
  }

  loop() {
    if (!this.isListening) return;
    const modeKey = this.getMode();
    const mode = FREQUENCY_MODES[modeKey] || FREQUENCY_MODES.ULTRASONIC;

    this.analyser.getFloatFrequencyData(this.freqData);
    this.analyser.getByteFrequencyData(this.byteData);

    const syncE = this.getEnergyAt(mode.SYNC_FREQ);
    const bit0E = this.getEnergyAt(mode.BIT_0_FREQ);
    const bit1E = this.getEnergyAt(mode.BIT_1_FREQ);
    const endE = this.getEnergyAt(mode.END_FREQ);

    this.onSpectrum?.(this.byteData, {
      syncE,
      bit0E,
      bit1E,
      endE,
      sampleRate: this.ctx.sampleRate,
      fftSize: this.analyser.fftSize,
      mode,
    });

    const now = performance.now();

    if (this.state === "IDLE") {
      if (
        syncE > CONFIG.THRESHOLD &&
        syncE > bit0E + CONFIG.SNR_MARGIN &&
        syncE > bit1E + CONFIG.SNR_MARGIN &&
        syncE > endE + CONFIG.SNR_MARGIN
      ) {
        this.syncFrames++;
        if (this.syncFrames >= 3) {
          this.state = "SYNCING";
          this.syncStart = now;
          this.bits = "";
          this.syncFrames = 0;
          this.onStatus?.("🔒 Frequency Locked! Receiving bits...");
        }
      } else {
        this.syncFrames = 0;
      }
    } else if (this.state === "SYNCING") {
      if (now - this.syncStart >= CONFIG.BIT_DURATION * 2.5 * 1000 + CONFIG.BIT_DURATION * 500) {
        this.state = "RECEIVING";
        this.nextSampleTime = now;
      }
    } else if (this.state === "RECEIVING") {
      if (now >= this.nextSampleTime) {
        if (
          (endE > CONFIG.THRESHOLD && endE > bit0E + CONFIG.SNR_MARGIN && endE > bit1E + CONFIG.SNR_MARGIN) ||
          this.bits.length >= 640
        ) {
          const pin = this.getPin();
          const result = bitsToText(this.bits, pin);
          this.onMessage?.(result);
          this.state = "IDLE";

          if (result.valid) {
            this.onStatus?.(
              pin
                ? "✅ Decoded & Decrypted with Pairing PIN!"
                : "✅ Message Decoded (Checksum Verified!)"
            );
            playAckTone(modeKey);
          } else {
            this.onStatus?.("⚠️ Checksum/PIN mismatch — verify PIN or try Audible mode");
          }
        } else {
          const bit = bit1E > bit0E ? "1" : "0";
          this.bits += bit;
          this.onBit?.(this.bits);
          this.nextSampleTime += CONFIG.BIT_DURATION * 1000;
        }
      }
    }

    requestAnimationFrame(() => this.loop());
  }

  stop() {
    this.isListening = false;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.ctx?.close();
    this.onStatus?.("Stopped");
  }
}