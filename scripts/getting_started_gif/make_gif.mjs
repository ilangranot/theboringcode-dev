import { mkdirSync, writeFileSync } from "node:fs";
import puppeteer from "puppeteer-core";
import gifenc from "gifenc";
import { fileURLToPath, pathToFileURL } from "node:url";
import { PNG } from "pngjs";

const { GIFEncoder, quantize: getQuantizedPalette, applyPalette } = gifenc;

const ACCOUNT_URL_STRING = "https://theboringcode.dev/account";
const OUTPUT_PATH_STRING = fileURLToPath(new URL("../../public/img/getting_started.gif", import.meta.url));
const ACCOUNT_SHOT_DIRECTORY_PATH_STRING = fileURLToPath(new URL("../../public/img/getting_started/", import.meta.url));
const ACCOUNT_SHOT_PADDING_INTEGER = 24;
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
  code { background: #2a2a2a; border: 1px solid #3a3a3a; border-radius: 6px; padding: 2px 12px; font-size: 34px; overflow-wrap: anywhere; }
  .band { position: absolute; left: 0; right: 0; bottom: 0; background: #111111; border-top: 2px solid #3ddc84; padding: 26px 90px; font-weight: 700; font-size: 36px; }
`;

/**
 * Renders the animated getting-started GIF to public/img/getting_started.gif and also writes the /account screenshot to
 * public/img/getting_started/account.png, cropped to the sign-in area (slide 4 of the home page slideshow).
 *
 * @throws Error if Chrome cannot be launched or the account page cannot be loaded
 */
export async function makeGettingStartedGifAndAccountShot() {
  const chromeBrowser = await puppeteer.launch({ channel: "chrome", headless: true });
  try {
    const browserPage = await chromeBrowser.newPage();
    await browserPage.setViewport({ width: WIDTH_INTEGER, height: HEIGHT_INTEGER });
    const accountScreenshotBuffer = await getAccountScreenshotBuffer(browserPage);
    mkdirSync(ACCOUNT_SHOT_DIRECTORY_PATH_STRING, { recursive: true });
    writeFileSync(`${ACCOUNT_SHOT_DIRECTORY_PATH_STRING}account.png`, await getSignInCropBuffer(browserPage));
    const gifEncoder = GIFEncoder();
    for (const frameHtmlString of getFrameHtmlStringList(accountScreenshotBuffer.toString("base64"))) {
      await browserPage.setContent(frameHtmlString, { waitUntil: "load" });
      const frameBuffer = Buffer.from(await browserPage.screenshot({ type: "png" }));
      addFrameToGifEncoder(gifEncoder, PNG.sync.read(frameBuffer));
    }
    gifEncoder.finish();
    writeFileSync(OUTPUT_PATH_STRING, gifEncoder.bytes());
  } finally {
    await chromeBrowser.close();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) await makeGettingStartedGifAndAccountShot();

async function getAccountScreenshotBuffer(browserPage) {
  await browserPage.goto(ACCOUNT_URL_STRING, { waitUntil: "networkidle2" });
  return Buffer.from(await browserPage.screenshot({ type: "png" }));
}

async function getSignInCropBuffer(browserPage) {
  const signInBoundingBox = await (await browserPage.$("#signed-out")).boundingBox();
  const commandLineBoundingBox = await (await browserPage.$("main > .cmd")).boundingBox();
  const screenshotClipDict = {
    x: signInBoundingBox.x - ACCOUNT_SHOT_PADDING_INTEGER,
    y: commandLineBoundingBox.y - ACCOUNT_SHOT_PADDING_INTEGER,
    width: signInBoundingBox.width + 2 * ACCOUNT_SHOT_PADDING_INTEGER,
    height: signInBoundingBox.y + signInBoundingBox.height - commandLineBoundingBox.y + 2 * ACCOUNT_SHOT_PADDING_INTEGER,
  };
  return Buffer.from(await browserPage.screenshot({ type: "png", clip: screenshotClipDict }));
}

function getFrameHtmlStringList(accountScreenshotBase64String) {
  return [
    getCardHtmlString(1, `<p class="big" style="font-size: 44px">Install our MCP to improve your code<br>using theboringcode.dev in Claude Code</p><p class="dim">No Anthropic key needed</p>`),
    getCardHtmlString(2, `<p class="big">To connect, in Claude Code type:</p><p><code style="display: block; font-size: 30px; padding: 14px 20px">! claude mcp add --transport http theboringcode https://theboringcode.dev/mcp/account</code></p>`),
    getCardHtmlString(3, `<p class="big">Then type:</p><p><code>/mcp</code> <span class="ok">→</span> theboringcode <span class="ok">→</span> Authenticate</p>`),
    getCardHtmlString(4, `<img src="data:image/png;base64,${accountScreenshotBase64String}" style="position:absolute;inset:0;width:100%;height:100%"><div class="band"><span class="ok">4/${STEP_COUNT_INTEGER}</span> Sign in with Google and approve connection</div>`, true),
    getCardHtmlString(5, `<p class="big">Ask your agent:</p><p class="ok">"review my changes with theboringcode"</p><p class="dim">theboringcode.dev</p>`),
  ];
}

function getCardHtmlString(stepInteger, bodyHtmlString, isStepLabelHidden = false) {
  const stepHtmlString = isStepLabelHidden ? "" : `<p class="step"><b>${stepInteger}</b> / ${STEP_COUNT_INTEGER}</p>`;
  return `<style>${CARD_STYLE_STRING}</style><body>${stepHtmlString}${bodyHtmlString}</body>`;
}

function addFrameToGifEncoder(gifEncoder, pngImage) {
  const rgbaByteArray = new Uint8Array(pngImage.data);
  const paletteColorList = getQuantizedPalette(rgbaByteArray, PALETTE_COLOR_COUNT_INTEGER);
  gifEncoder.writeFrame(applyPalette(rgbaByteArray, paletteColorList), pngImage.width, pngImage.height, { palette: paletteColorList, delay: FRAME_DELAY_MILLISECONDS_INTEGER });
}
