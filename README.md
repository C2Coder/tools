# C2Coder Tools

Small, free, browser-only tools at **https://tools.c2coder.eu** - electronics calculators and other useful things, in Czech and English. Nothing is sent to a server: every tool runs on your device.

- Resistor color code (4/5/6 bands, both directions)
- PCB trace width (IPC-2221)
- LED series resistor
- RC / RL / LC filters with a Bode plot
- Crystal load capacitors
- [QR code generator](https://qr.c2coder.eu) (separate site)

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
