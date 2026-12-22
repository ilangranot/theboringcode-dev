import { writeFileSync } from "node:fs";
import puppeteer from "puppeteer-core";
import gifenc from "gifenc";
import { PNG } from "pngjs";

const { GIFEncoder, quantize, applyPalette } = gifenc;

const CHROME_PATH_STRING = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const ACCOUNT_URL_STRING = "https://theboringcode.dev/account";
const OUTPUT_PATH_STRING = new URL("../../public/img/getting_started.gif", import.meta.url).pathname;
const WIDTH_INTEGER = 1200;
const HEIGHT_INTEGER = 675;
const FRAME_DELAY_MILLISECONDS_INTEGER = 2500;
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
  .band { position: absolute; left: 0; right: 0; bottom: 0; background: #111111; border-top: 2px solid #3ddc84; padding: 26px 90px; font-weight: 700; font-size: 44px; }
`;

/**
 * Renders the animated getting-started GIF and writes it to public/img/getting_started.gif.
 *
 * @throws Error if Chrome cannot be launched or the account page cannot be loaded
 */
export async function makeGettingStartedGif() {
  const browser = await puppeteer.launch({ executablePath: CHROME_PATH_STRING, headless: true });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: WIDTH_INTEGER, height: HEIGHT_INTEGER });
    const accountScreenshotBase64String = await getAccountScreenshotBase64String(page);
    const gif = GIFEncoder();
    for (const frameHtmlString of getFrameHtmlStringList(accountScreenshotBase64String)) {
      await page.setContent(frameHtmlString, { waitUntil: "load" });
      addFrame(gif, PNG.sync.read(Buffer.from(await page.screenshot({ type: "png" }))));
    }
    gif.finish();
    writeFileSync(OUTPUT_PATH_STRING, gif.bytes());
  } finally {
    await browser.close();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) await makeGettingStartedGif();

async function getAccountScreenshotBase64String(page) {
  await page.goto(ACCOUNT_URL_STRING, { waitUntil: "networkidle2" });
  return await page.screenshot({ type: "png", encoding: "base64" });
}

function getFrameHtmlStringList(accountScreenshotBase64String) {
  return [
    getCardHtmlString(1, `<p class="big">theboringcode.dev<br>in Claude</p><p class="dim">1 minute, no Anthropic key</p>`),
    getCardHtmlString(2, `<p class="big">In Claude:</p><p>Settings <span class="ok">→</span> Connectors <span class="ok">→</span> Add custom connector</p>`),
    getCardHtmlString(3, `<p class="big">Paste</p><p><code>https://theboringcode.dev/mcp/account</code></p><p class="big ok">→ Connect</p>`),
    getCardHtmlString(4, `<img src="data:image/png;base64,${accountScreenshotBase64String}" style="position:absolute;inset:0;width:100%;height:100%"><div class="band"><span class="ok">4/6</span> Sign in with Google</div>`, false),
    getCardHtmlString(5, `<p class="big">Approve.</p><p>No Anthropic key needed: a free trial of our agent is included.</p>`),
    getCardHtmlString(6, `<p class="big">Ask your agent:</p><p class="ok">"review my changes with theboringcode"</p><p class="dim">theboringcode.dev</p>`),
  ];
}

function getCardHtmlString(stepInteger, bodyHtmlString, isStepLabelShown = true) {
  const stepHtmlString = isStepLabelShown ? `<p class="step"><b>${stepInteger}</b> / 6</p>` : "";
  return `<style>${CARD_STYLE_STRING}</style><body>${stepHtmlString}${bodyHtmlString}</body>`;
}

function addFrame(gif, png) {
  const rgbaBytes = new Uint8Array(png.data);
  const palette = quantize(rgbaBytes, PALETTE_COLOR_COUNT_INTEGER);
  gif.writeFrame(applyPalette(rgbaBytes, palette), png.width, png.height, { palette, delay: FRAME_DELAY_MILLISECONDS_INTEGER });
}
