/* 화면 확인을 여러 번 빨리 하려고 브라우저 하나를 띄워 두고 함께 쓴다.  node tools/browser.mjs & */
import { createRequire } from 'node:module';
import fs from 'node:fs';
let pw; try { pw = createRequire(import.meta.url)('playwright'); } catch { pw = createRequire('/usr/lib/node_modules/')('playwright'); }
const s = await pw.chromium.launchServer({ headless: true });
fs.writeFileSync('.svelte-kit/browser.txt', s.wsEndpoint());
console.log(s.wsEndpoint());
process.on('SIGTERM', async () => { await s.close(); process.exit(0); });
