import { mkdirSync, writeFileSync } from "node:fs";
import puppeteer from "puppeteer-core";
import gifenc from "gifenc";
import { fileURLToPath, pathToFileURL } from "node:url";
import { PNG } from "pngjs";

const { GIFEncoder, quantize, applyPalette } = gifenc;

const ACCOUNT_URL_STRING = "https://theboringcode.dev/account";
const OUTPUT_PATH_STRING = fileURLToPath(new URL("../../public/img/getting_started.gif", import.meta.url));
const FRAMES_DIRECTORY_PATH_STRING = fileURLToPath(new URL("../../public/img/getting_started/", import.meta.url));
const WIDTH_INTEGER = 1200;
const HEIGHT_INTEGER = 675;
const STEP_COUNT_INTEGER = 6;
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
  .band { position: absolute; left: 0; right: 0; bottom: 0; background: #111111; border-top: 2px solid #3ddc84; padding: 26px 90px; font-weight: 700; font-size: 44px; }
`;

/**
 * Renders the animated getting-started GIF to public/img/getting_started.gif and also writes each frame as
 * public/img/getting_started/1.png to 6.png (the home page slideshow).
 *
 * @throws Error if Chrome cannot be launched or the account page cannot be loaded
 */
export async function makeGettingStartedGifAndFrames() {
  const browser = await puppeteer.launch({ channel: "chrome", headless: true });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: WIDTH_INTEGER, height: HEIGHT_INTEGER });
    const accountScreenshotBase64String = await getAccountScreenshotBase64String(page);
    const gifEncoder = GIFEncoder();
    mkdirSync(FRAMES_DIRECTORY_PATH_STRING, { recursive: true });
    for (const [frameIndexInteger, frameHtmlString] of getFrameHtmlStringList(accountScreenshotBase64String).entries()) {
      await page.setContent(frameHtmlString, { waitUntil: "load" });
      const frameBuffer = Buffer.from(await page.screenshot({ type: "png" }));
      writeFileSync(`${FRAMES_DIRECTORY_PATH_STRING}${frameIndexInteger + 1}.png`, frameBuffer);
      addFrameToGifEncoder(gifEncoder, PNG.sync.read(frameBuffer));
    }
    gifEncoder.finish();
    writeFileSync(OUTPUT_PATH_STRING, gifEncoder.bytes());
  } finally {
    await browser.close();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) await makeGettingStartedGifAndFrames();

async function getAccountScreenshotBase64String(page) {
  await page.goto(ACCOUNT_URL_STRING, { waitUntil: "networkidle2" });
  return await page.screenshot({ type: "png", encoding: "base64" });
}

function getFrameHtmlStringList(accountScreenshotBase64String) {
  return [
    getCardHtmlString(1, `<p class="big">theboringcode.dev<br>in Claude Code</p><p class="dim">1 minute, no Anthropic key</p>`),
    getCardHtmlString(2, `<p class="big">In Claude Code, type:</p><p><code style="font-size: 30px">! claude mcp add --transport http theboringcode https://theboringcode.dev/mcp/account</code></p>`),
    getCardHtmlString(3, `<p class="big">Then type:</p><p><code>/mcp</code> <span class="ok">→</span> theboringcode <span class="ok">→</span> Authenticate</p>`),
    getCardHtmlString(4, `<img src="data:image/png;base64,${accountScreenshotBase64String}" style="position:absolute;inset:0;width:100%;height:100%"><div class="band"><span class="ok">4/${STEP_COUNT_INTEGER}</span> Sign in with Google</div>`, true),
    getCardHtmlString(5, `<p class="big">Approve.</p><p class="ok">No Anthropic key needed — free trial included</p>`),
    getCardHtmlString(6, `<p class="big">Ask your agent:</p><p class="ok">"review my changes with theboringcode"</p><p class="dim">theboringcode.dev</p>`),
  ];
}

function getCardHtmlString(stepInteger, bodyHtmlString, isStepLabelHidden = false) {
  const stepHtmlString = isStepLabelHidden ? "" : `<p class="step"><b>${stepInteger}</b> / ${STEP_COUNT_INTEGER}</p>`;
  return `<style>${CARD_STYLE_STRING}</style><body>${stepHtmlString}${bodyHtmlString}</body>`;
}

function addFrameToGifEncoder(gifEncoder, pngImage) {
  const rgbaByteArray = new Uint8Array(pngImage.data);
  const paletteColorList = quantize(rgbaByteArray, PALETTE_COLOR_COUNT_INTEGER);
  gifEncoder.writeFrame(applyPalette(rgbaByteArray, paletteColorList), pngImage.width, pngImage.height, { palette: paletteColorList, delay: FRAME_DELAY_MILLISECONDS_INTEGER });
}
