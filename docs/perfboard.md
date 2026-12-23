# Perfboard designer

`/cs/perfboard/` and `/en/perfboard/`. Runs fully in the browser, designs are kept in `localStorage`.

```
src/tools/perfboard/
  parts.js    packages (pins, body, drawing) and the table of parts
  model.js    design data: loading, nets, checks, wires following moved parts
  kicad.js    KiCad netlist -> parts and nets
  render.js   board as SVG text, used by the editor, thumbnails, exports and print
  io.js       designs in the browser, share links, files
  app.js      tools, pointer, keyboard, panels
tests/perfboard.test.js   node --test tests/*.test.js
```

`parts.js`, `model.js` and `kicad.js` do not touch the DOM, so the tests load them in node.

## Adding a part

One line in the table `T` in `parts.js` when the package exists, for example:

```js
ne555: dip('NE555', 'GND TRIG OUT RST CTRL THR DIS VCC', '', 'https://...datasheet.pdf'),
```

- Pins in datasheet order. Numbers must match the KiCad symbol, the netlist import depends on it.
- Take the pinout from the datasheet or the KiCad library, not from memory.
- All pins must fit a 2.54 mm grid. That is why there is no potentiometer with mounting tabs or a relay.
- Parts without a fixed `name` need `js.p.<id>` in `strings.json`.

## Connectivity

- Bare wire (`bare`) joins every hole it crosses. Insulated wires (`under`, `top`) join only their ends.
- `tie: true` joins same-named pins inside a part (both GND pins of a module), `tieNum` same-numbered pins (tact switch).
- With a schematic imported, `rats` are the missing connections and the issue `wrong` marks joined nets that should be separate.

## Files

`.json` has `v: 2`. Files of the original single-page tool (`v: 1`) are converted on open.
