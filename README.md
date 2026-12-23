# C2Coder Tools

Small, free, browser-only tools at **https://tools.c2coder.eu** - electronics calculators and other useful things, in Czech and English. Nothing is sent to a server: every tool runs on your device (only the optional QR API runs on a server).

- Resistor color code (4/5/6 bands, both directions)
- PCB trace width (IPC-2221)
- LED series resistor
- RC / RL / LC filters with a Bode plot
- Crystal load capacitors
- Component markings (SMD codes, capacitors, inductors, color bands)
- Voltage divider and regulator feedback
- Battery life
- Image to C array for OLED, e-paper and TFT
- Serial terminal (Web Serial)
- Number bases with clickable bits
- Hashes, checksums and HMAC
- CRC with C code generator
- Base64, hex, URL and C array encoder
- Unix time
- Text diff, JSON formatter, regex tester
- QR code generator (also at https://qr.c2coder.eu, with a [free API](https://qr.c2coder.eu/api/docs))

## Run locally

```
python3 build.py
cd dist && python3 -m http.server 8000
```

Open http://localhost:8000/en/. No dependencies, Python 3.9+ only.

## Add a tool

See [docs/CONTRIBUTING.md](docs/CONTRIBUTING.md). Pull requests welcome.

## License

MIT
