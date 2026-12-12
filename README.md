# ⚡ SoundBeam — Air-Gapped Acoustic Data Transfer

**Live Demo:** https://soundbeam-phi.vercel.app

SoundBeam is a browser-native, offline-first Progressive Web App (PWA) that transmits encrypted text, offline GPS coordinates, credentials, and payment triggers between devices using sound waves—without Wi-Fi, Bluetooth, cellular data, or backend servers.

## Key Features
- **Dual-Band FSK Modulation:** Switch between **Near-Ultrasonic (`15.5–18.5 kHz`)** for discreet close-range transfer and **Audible (`1.4–3.2 kHz`)** for room-wide broadcast.
- **Session Pairing with Random PIN:** Generates a cryptographic 4-digit PIN (`crypto.getRandomValues`) to XOR-encrypt payloads before acoustic modulation.
- **Two-Way Acoustic Handshake (ACK):** Receiver emits a confirmation frequency upon checksum verification so the sender sees real-time delivery status.
- **Offline PWA & Smart Actions:** Works in Airplane Mode once cached, supporting UTF-8 (Tamil, emojis, links), offline GPS capture, and one-tap Copy / Maps / UPI triggers.

## Tech Stack
- **Frontend:** React + Vite + HTML5 Canvas (Real-time FFT Spectrum Visualizer)
- **Audio DSP Engine:** Native Web Audio API (`OscillatorNode`, `AnalyserNode`, custom FSK demodulator)
- **Offline Support:** `vite-plugin-pwa` (Service Worker caching)
