import { writeFileSync } from "node:fs";
import puppeteer from "puppeteer-core";
import gifenc from "gifenc";
import { fileURLToPath, pathToFileURL } from "node:url";
import { PNG } from "pngjs";

const { GIFEncoder, quantize, applyPalette } = gifenc;

const OUTPUT_PATH_STRING = fileURLToPath(new URL("../../public/img/getting_started.gif", import.meta.url));
const WIDTH_INTEGER = 1200;
const HEIGHT_INTEGER = 675;
const STEP_COUNT_INTEGER = 5;
const FRAME_DELAY_MILLISECONDS_INTEGER = 5000;
const PALETTE_COLOR_COUNT_INTEGER = 128;

const CARD_STYLE_STRING = `
  html, body { margin: 0; width: ${WIDTH_INTEGER}px; height: ${HEIGHT_INTEGER}px; background: #111111; color: #f2f2f2; }
  body { font: 400 40px/1.4 "JetBrains Mono", ui-monospace, Menlo, monospace; display: flex; flex-direction: column; justify-content: center; padding: 0 90px; box-sizing: border-box; position: relative; }
  .step { color: #8a8a8a; font-size: 26px; margin-bottom: 28px; }
  .step b { color: #3ddc84; font-weight: 700; }
  .big { font-size: 52px; font-weight: 700; }
  .dim { color: #8a8a8a; }
  .ok { color: #3ddc84; }
  code { background: #1b1b1b; border: 1px solid #262626; border-radius: 8px; padding: 2px 12px; font-size: 34px; overflow-wrap: anywhere; }
`;

/**
 * Renders the animated getting-started GIF and writes it to public/img/getting_started.gif.
 *
 * @throws Error if Chrome cannot be launched
 */
export async function makeGettingStartedGif() {
  const browser = await puppeteer.launch({ channel: "chrome", headless: true });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: WIDTH_INTEGER, height: HEIGHT_INTEGER });
    const gifEncoder = GIFEncoder();
    for (const frameHtmlString of getFrameHtmlStringList()) {
      await page.setContent(frameHtmlString, { waitUntil: "load" });
      addFrameToGifEncoder(gifEncoder, PNG.sync.read(Buffer.from(await page.screenshot({ type: "png" }))));
    }
    gifEncoder.finish();
    writeFileSync(OUTPUT_PATH_STRING, gifEncoder.bytes());
  } finally {
    await browser.close();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) await makeGettingStartedGif();

function getFrameHtmlStringList() {
  return [
    getCardHtmlString(1, `<p class="big">theboringcode.dev<br>in Claude</p><p class="dim">1 minute, no sign-up, no Anthropic key</p>`),
    getCardHtmlString(2, `<p class="big">In Claude:</p><p>Settings <span class="ok">→</span> Connectors <span class="ok">→</span> Add custom connector</p>`),
    getCardHtmlString(3, `<p class="big">Paste</p><p><code>https://theboringcode.dev/mcp</code></p><p class="big ok">→ Add</p>`),
    getCardHtmlString(4, `<p class="big">That's it.</p><p class="ok">No sign-in. No Anthropic key needed.</p>`),
    getCardHtmlString(5, `<p class="big">Ask your agent:</p><p class="ok">"review my changes with theboringcode"</p><p class="dim">theboringcode.dev</p>`),
  ];
}

function getCardHtmlString(stepInteger, bodyHtmlString) {
  const stepHtmlString = `<p class="step"><b>${stepInteger}</b> / ${STEP_COUNT_INTEGER}</p>`;
  return `<style>${CARD_STYLE_STRING}</style><body>${stepHtmlString}${bodyHtmlString}</body>`;
}

function addFrameToGifEncoder(gifEncoder, pngImage) {
  const rgbaByteArray = new Uint8Array(pngImage.data);
  const paletteColorList = quantize(rgbaByteArray, PALETTE_COLOR_COUNT_INTEGER);
  gifEncoder.writeFrame(applyPalette(rgbaByteArray, paletteColorList), pngImage.width, pngImage.height, { palette: paletteColorList, delay: FRAME_DELAY_MILLISECONDS_INTEGER });
}
