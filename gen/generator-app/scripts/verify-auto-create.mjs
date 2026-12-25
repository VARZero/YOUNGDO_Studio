import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { chromium } from 'playwright';

const appRoot = path.resolve(import.meta.dirname, '..');
const built = spawnSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build'], {
  cwd: appRoot, env: { ...process.env, GITHUB_PAGES: 'true', GITHUB_REPOSITORY: 'VARZero/YOUNGDO_Studio' },
  encoding: 'utf8',
});
assert.equal(built.status, 0, built.stdout + built.stderr);
const prefix = '/YOUNGDO_Studio/';
const dist = path.join(appRoot, 'dist');
await fs.mkdir(path.join(appRoot, 'verification'), { recursive: true });
const server = http.createServer(async (request, response) => {
  try {
    let pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    if (!pathname.startsWith(prefix)) throw new Error('outside site');
    if (pathname.endsWith('/')) pathname += 'index.html';
    const target = path.resolve(dist, pathname.slice(prefix.length));
    if (!target.startsWith(dist + path.sep)) throw new Error('outside dist');
    const contents = await fs.readFile(target);
    const type = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css' }[path.extname(target)] ?? 'application/octet-stream';
    response.writeHead(200, { 'Content-Type': type });
    response.end(contents);
  } catch {
    response.writeHead(404);
    response.end('Not found');
  }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
let browser;
const base = `http://127.0.0.1:${server.address().port}${prefix}`;
const auto = `${base}auto_create/`;
const example = JSON.parse(await fs.readFile(path.join(appRoot, 'examples/rv32i_4decode_5issue.json'), 'utf8'));
const config = { ...example, projectName: '테스트 + & # 프로젝트' };
const smallConfig = { ...config, instructions: config.instructions.slice(0, 1),
  formats: config.formats.filter(format => format.id === config.instructions[0].formatId) };

function unzipStored(buffer) {
  const entries = {};
  let offset = 0;
  while (buffer.readUInt32LE(offset) === 0x04034b50) {
    assert.equal(buffer.readUInt16LE(offset + 8), 0, 'Expected ZIP store encoding');
    const size = buffer.readUInt32LE(offset + 18);
    const nameLength = buffer.readUInt16LE(offset + 26);
    const extraLength = buffer.readUInt16LE(offset + 28);
    const start = offset + 30 + nameLength + extraLength;
    const name = buffer.subarray(offset + 30, offset + 30 + nameLength).toString('utf8');
    entries[name] = buffer.subarray(start, start + size).toString('utf8');
    offset = start + size;
  }
  return entries;
}

try {
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  async function terminal(expected) {
    await page.locator('#auto-create-status[data-state="ready"], #auto-create-status[data-state="error"]').waitFor();
    assert.equal(await page.locator('#auto-create-status').getAttribute('data-state'), expected,
      await page.locator('#generation-error').textContent());
  }
  async function download(selector) {
    const waiting = page.waitForEvent('download');
    await page.locator(selector).click();
    const item = await waiting;
    assert.equal(await item.failure(), null);
    return { name: item.suggestedFilename(), data: await fs.readFile(await item.path()) };
  }
  await page.goto(auto);
  assert.equal(await page.locator('#auto-create-status').getAttribute('data-state'), 'idle');
  assert.ok((await page.locator('#agent-instructions').textContent()).includes('textContent'));
  const sample = await download('#download-example');
  assert.deepEqual(JSON.parse(sample.data.toString()), example);
  // Large configurations use fragments or the input form to avoid server URL limits.
  await page.goto(`${auto}?${new URLSearchParams({ config: JSON.stringify(smallConfig) })}`);
  await terminal('ready');
  await page.goto(`${auto}#${new URLSearchParams({ config: JSON.stringify(config) })}`);
  await terminal('ready');
  const manifest = JSON.parse(await page.locator('#generated-manifest').textContent());
  assert.equal(manifest.files.length, 14);
  const guide = manifest.files.find(file => file.path.endsWith('/INTEGRATION.md'));
  assert.ok(guide);
  const zip = await download('#download-zip');
  assert.equal(zip.name, manifest.archiveName);
  const entries = unzipStored(zip.data);
  assert.equal(Object.keys(entries).length, 15);
  assert.match(entries[guide.path], /^# EULSUKDO Gen2 integration/);
  assert.match(entries[guide.path], /Generated decoder/);
  assert.match(entries[guide.path], /LSQ disabled/);
  assert.deepEqual(JSON.parse(Object.entries(entries).find(([key]) => key.endsWith('/youngdo_config.json'))[1]), config);
  for (const file of manifest.files) {
    assert.equal(Buffer.byteLength(entries[file.path], 'utf8'), file.bytes);
    await page.goto(file.url);
    await terminal('ready');
    assert.equal(await page.locator('#generated-file').textContent(), entries[file.path]);
    assert.equal(await page.locator('#generated-file').getAttribute('data-path'), file.path);
  }
  const textDownload = await download('#download-file');
  assert.equal(textDownload.data.toString('utf8'), entries[manifest.files.at(-1).path]);
  console.log('PASS: query JSON, Unicode/URL encoding, all 14 per-file pages, manifest and ZIP match');

  // Import the same settings through Studio and compare all RTL, including generated decoder/top.
  await page.goto(base);
  await page.locator('input[type="file"]').setInputFiles({ name: 'config.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(config)) });
  await page.getByRole('textbox', { name: /Project name|프로젝트 이름/ }).waitFor();
  await page.waitForFunction(value => document.querySelector('.studio-project input')?.value === value, config.projectName);
  const studioZip = await download('.studio-button-primary');
  const studioEntries = unzipStored(studioZip.data);
  for (const [name, contents] of Object.entries(entries)) {
    if (!name.endsWith('/youngdo_config.json')) assert.equal(studioEntries[name], contents, name);
  }
  await page.locator('.studio-nav button').last().click();
  assert.equal(await page.locator('.studio-integration-guide > pre').textContent(), entries[guide.path]);
  assert.match(await page.locator('.studio-integration-guide > p').last().textContent(), /INTEGRATION.md를 읽고 을숙도를/);
  await page.locator('.studio-nav button').first().click();
  console.log('PASS: Studio preview, ZIP and auto-create share the same Gen2 integration guide and RTL');

  // Enable LSQ through the actual Studio controls and round-trip the saved JSON
  // through auto-create. Check parameters and the exact upstream LSQ payload.
  await page.getByRole('button', { name: 'English', exact: true }).click();
  await page.getByRole('checkbox', { name: 'Enable LSQ', exact: true }).check();
  await page.getByLabel('Memory EX path', { exact: true }).selectOption('3');
  await page.getByLabel('LSQ entries', { exact: true }).fill('1');
  assert.equal(await page.locator('.studio-header .studio-button-primary').isDisabled(), true);
  await page.getByLabel('LSQ entries', { exact: true }).fill('7');
  assert.equal(await page.locator('.studio-header .studio-button-primary').isEnabled(), true);
  const lsqZip = await download('.studio-header .studio-button-primary');
  const lsqEntries = unzipStored(lsqZip.data);
  const lsqSettings = JSON.parse(Object.entries(lsqEntries).find(([key]) => key.endsWith('/youngdo_config.json'))[1]);
  assert.equal(lsqSettings.scheduler.enableMemoryOrder, true);
  assert.equal(lsqSettings.scheduler.lsqEntries, 7);
  assert.match(lsqEntries[guide.path], /LSQ enabled on P2 .*depth 7/);
  assert.equal(lsqSettings.scheduler.memoryCoreId, '3');
  const lsqTop = Object.entries(lsqEntries).find(([key]) => key.endsWith('_top.sv'))[1];
  assert.match(lsqTop, /parameter bit ENABLE_LSQ\s*=\s*1'b1,/);
  assert.match(lsqTop, /parameter int STRUCT_LSQ_ENTRIES\s*=\s*7,/);
  assert.match(lsqTop, /parameter int STRUCT_LSQ_EX_PATH\s*=\s*2,/);
  assert.ok(Object.keys(lsqEntries).some(key => key.endsWith('/load_store_queue.sv')));
  await page.screenshot({ path: path.join(appRoot, 'verification/studio-lsq-desktop.png'), fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.screenshot({ path: path.join(appRoot, 'verification/studio-lsq-mobile.png'), fullPage: true });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(`${auto}#${new URLSearchParams({ config: JSON.stringify(lsqSettings) })}`);
  await terminal('ready');
  assert.deepEqual(unzipStored((await download('#download-zip')).data), lsqEntries);
  await page.goto(base);
  await page.locator('input[type="file"]').setInputFiles({ name: 'lsq.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(lsqSettings)) });
  await page.waitForFunction(() => document.querySelector('[data-field=l] input[type="number"]')?.value === '7');
  assert.equal(await page.getByRole('checkbox', { name: /Enable LSQ|LSQ 켜기/, exact: true }).isChecked(), true);
  await page.getByRole('checkbox', { name: /Enable LSQ|LSQ 켜기/, exact: true }).uncheck();
  const offTop = Object.entries(unzipStored((await download('.studio-header .studio-button-primary')).data)).find(([key]) => key.endsWith('_top.sv'))[1];
  assert.match(offTop, /parameter bit ENABLE_LSQ\s*=\s*1'b0,/);
  console.log('PASS: Studio LSQ controls, depth guard, ON/OFF, JSON reload, mobile layout and auto-create ZIP round-trip');

  // Select ORYUKDO in the real UI, then verify the two predictor modes and
  // exact Studio/auto-create source identity, including the selected manifest.
  await page.locator('.studio-profile-list button').nth(1).click();
  assert.equal(await page.locator('.studio-profile-list button').nth(1).getAttribute('aria-pressed'), 'true');
  assert.equal(await page.getByLabel('IST SRAM banks', { exact: true }).isDisabled(), false);
  assert.equal(await page.getByRole('checkbox', { name:'Enable LSQ', exact:true }).count(), 0);
  assert.equal(await page.getByLabel('LSQ implementation', {exact:true}).inputValue(), 'builtin');
  assert.equal(await page.getByLabel('LSQ entries', { exact:true }).inputValue(), '32');
  await page.getByLabel('IST SRAM banks', {exact:true}).fill('8');
  await page.getByRole('checkbox', {name:/Standalone asynchronous/}).uncheck();
  let oryEntries=unzipStored((await download('.studio-header .studio-button-primary')).data);
  let oryTop=Object.entries(oryEntries).find(([key])=>key.endsWith('_top.sv'))[1];
  assert.match(oryTop,/USE_CUSTOM_BRANCH_PREDICTOR\s*=\s*1'b0/);
  assert.ok(oryTop.includes('oryukdo_gen3_scheduler #('));
  assert.match(oryTop,/ASYNC_PORT_ISOLATION\s*=\s*1'b0/);
  assert.match(oryTop,/STRUCT_DECODE_NEW_INST\s*=\s*3/);
  assert.ok(!Object.keys(oryEntries).some(key=>key.includes('/custom_lsq/')));
  await page.getByLabel('LSQ implementation', {exact:true}).selectOption('custom');
  await page.locator('[data-part=lsq].interface').waitFor();
  assert.ok((await page.locator('#iolegend').textContent()).includes('LSQ*'));
  await page.getByLabel('LSQ implementation', {exact:true}).selectOption('builtin');
  assert.equal(await page.getByLabel('LSQ implementation', {exact:true}).inputValue(), 'builtin');
  await page.getByLabel('LSQ implementation', {exact:true}).selectOption('custom');
  assert.ok(oryTop.includes('i_exception_cause') && oryTop.includes('i_sidefx_tag'));
  await page.getByRole('button', { name:/ORYUKDO integration/ }).click();
  await page.getByLabel('Branch predictor mode').selectOption('external');
  oryEntries=unzipStored((await download('.studio-header .studio-button-primary')).data);
  oryTop=Object.entries(oryEntries).find(([key])=>key.endsWith('_top.sv'))[1];
  assert.match(oryTop,/USE_CUSTOM_BRANCH_PREDICTOR\s*=\s*1'b1/);
  assert.ok(oryTop.includes('oryukdo_gen3_custom_scheduler #('));
  const customLsq=Object.entries(oryEntries).find(([key])=>key.endsWith('/custom_lsq/oryukdo_custom_lsq.sv'));
  assert.ok(customLsq && customLsq[1].includes('module oryukdo_custom_lsq'));
  assert.ok(customLsq[1].includes('i_order_valid') && customLsq[1].includes('o_order_ready'));
  assert.ok(customLsq[1].includes('U_REFERENCE'));
  assert.ok(Object.entries(oryEntries).find(([key])=>key.endsWith('/INTEGRATION.md'))[1].includes('Gen3 integration'));
  const orySettings=JSON.parse(Object.entries(oryEntries).find(([key])=>key.endsWith('/youngdo_config.json'))[1]);
  const oryVersion=JSON.parse(Object.entries(oryEntries).find(([key])=>key.endsWith('/SOURCE_VERSION.json'))[1]);
  assert.ok(oryVersion.repository.endsWith('/ORYUKDO.git'));
  assert.equal(Object.keys(oryVersion.sha256).length,20);
  const pinnedVersions=JSON.parse(await fs.readFile(path.join(appRoot,'../platforms/versions.json'),'utf8'));
  assert.deepEqual(oryVersion,pinnedVersions.oryukdo,'Browser ZIP must use the pinned ORYUKDO revision');
  for (const [name,hash] of Object.entries(oryVersion.sha256)) {
    const file=Object.entries(oryEntries).find(([key])=>key.endsWith(`/oryukdo_rtl/${name}`));
    assert.ok(file,`Missing bundled RTL: ${name}`);
    assert.equal(createHash('sha256').update(file[1]).digest('hex'),hash,`Browser RTL hash: ${name}`);
  }
  assert.ok(Object.keys(oryEntries).some(key=>key.endsWith('/INTEGRATION.md')));
  await page.getByRole('button', { name:/Architecture/ }).click();
  assert.ok((await page.locator('.studio-export-summary').textContent()).includes('VARZero/ORYUKDO'));
  assert.ok((await page.locator('.studio-export-summary').textContent()).includes(oryVersion.commit.slice(0,12)));
  await page.screenshot({ path:path.join(appRoot,'verification/studio-oryukdo-desktop.png'), fullPage:true });
  await page.setViewportSize({ width:390,height:844 });
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.screenshot({ path:path.join(appRoot,'verification/studio-oryukdo-mobile.png'),fullPage:true });
  await page.setViewportSize({ width:1440,height:1000 });
  await page.goto(`${auto}#${new URLSearchParams({ config:JSON.stringify(orySettings) })}`);
  await terminal('ready');
  const oryManifest=JSON.parse(await page.locator('#generated-manifest').textContent());
  assert.deepEqual(oryManifest.sourceVersion,oryVersion);
  assert.deepEqual(unzipStored((await download('#download-zip')).data),oryEntries);
  const selectedOryFile=oryManifest.files.find(file=>file.path.endsWith('/oryukdo_recovery_mapper.sv'));
  await page.goto(selectedOryFile.url);await terminal('ready');
  assert.equal(await page.locator('#generated-file').textContent(),oryEntries[selectedOryFile.path]);
  const customFile=oryManifest.files.find(file=>file.path.endsWith('/custom_lsq/oryukdo_custom_lsq.sv'));
  assert.ok(customFile);
  await page.goto(customFile.url);await terminal('ready');
  assert.equal(await page.locator('#generated-file').textContent(),customLsq[1]);
  const oryExternal={...orySettings,scheduler:{...orySettings.scheduler,decoderSource:'external'}};
  await page.goto(`${auto}#${new URLSearchParams({ config:JSON.stringify(oryExternal) })}`);
  await terminal('ready');
  const oryExternalEntries=unzipStored((await download('#download-zip')).data);
  assert.ok(!Object.keys(oryExternalEntries).some(key=>key.endsWith('_decoder.sv')));
  assert.match(Object.entries(oryExternalEntries).find(([key])=>key.endsWith('_top.sv'))[1],/input\s+wire .*i_nel_decode_rd/);
  console.log('PASS: ORYUKDO builtin/custom LSQ selection and template, Gen3 structure, both predictors, external decode, source manifest, individual file, ZIP round-trip and mobile layout');

  // Page width alone cannot detect hidden inputs or clipped export actions.
  await page.goto(base);
  await page.getByRole('button', { name: 'English', exact: true }).click();
  for (const [index, platform] of ['eulsukdo', 'oryukdo'].entries()) {
    await page.locator('.studio-profile-list button').nth(index).click();
    for (const width of [320, 390, 768, 900, 901, 1101, 1280]) {
      await page.setViewportSize({ width, height: 680 });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), String(width));
      const fields = page.locator('#params input[type=number]');
      assert.equal(await fields.count(), 16);
      assert.ok(await page.locator('#execution input').evaluateAll(inputs => inputs.length >= 4 && inputs.every(input => {
        const rect = input.getBoundingClientRect();
        return rect.width > 0 && rect.left >= 0 && rect.right <= innerWidth && !input.disabled;
      })));
      assert.ok(await fields.evaluateAll(inputs => inputs.every(input => {
        const rect = input.getBoundingClientRect();
        return rect.width > 0 && rect.left >= 0 && rect.right <= innerWidth && !input.disabled;
      })), platform + ' at ' + width);
    }
    await page.setViewportSize({ width: 320, height: 680 });
    const settings = [
      ['Decode width', 'STRUCT_DECODE_NEW_INST', 4],
      ['RS FIFO entries per path', 'STRUCT_RS_FIFO_WIDTH', 16],
      ['IST issue width', 'STRUCT_IST_ISSUE_WIDTH', 3],
      ['IST SRAM banks', 'STRUCT_IST_BANKS', 4],
      ['IST entries', 'STRUCT_INST_STATE_ENTRIES', 64],
      ['Physical registers', 'STRUCT_PHYREGS', 80],
    ];
    await page.getByLabel('IST SRAM banks', { exact: true }).fill('3');
    assert.ok(await page.locator('.studio-header .studio-button-primary').isDisabled());
    for (const [label, , value] of settings) {
      const field = page.getByLabel(label, { exact: true });
      await field.click();
      await field.fill(String(value));
    }
    await page.locator('.studio-nav button').last().click();
    assert.ok(await page.locator('.studio-validation-actions').evaluate(e => e.scrollWidth <= e.clientWidth));
    const files = unzipStored((await download('.studio-validation-actions .studio-button-primary')).data);
    const top = Object.entries(files).find(([name]) => name.endsWith('_top.sv'))[1];
    assert.ok(top.includes(`module ${platform}_example_top`));
    for (const [, name, value] of settings)
      assert.match(top, new RegExp(`parameter int ${name}\\s*=\\s*${value},`));
  }
  await page.locator('.studio-nav button').nth(1).click();
  await page.locator('.decoder-field-top input').first().fill('new_opcode');
  assert.equal(await page.locator('.decoder-cond-input').first().inputValue(), "7'b0110011");
  const renamed = unzipStored((await download('.studio-header .studio-button-primary')).data);
  const decoder = Object.entries(renamed).find(([name]) => name.endsWith('_decoder.sv'))[1];
  assert.match(decoder, /fmt_R_type_new_opcode == 7'b0110011/);
  assert.doesNotMatch(decoder, /fmt_R_type_opcode/);
  await page.locator('.studio-nav button').nth(2).click();
  await page.locator('.exrow').nth(1).locator('.exacts button').last().click();
  assert.match(await page.locator('#exreport').textContent(), /ADD, SUB/);
  assert.equal(await page.locator('.exrow').count(), 3);
  await page.locator('.studio-nav button').nth(1).click();
  for (const select of (await page.locator('.decoder-inst-ex').all()).slice(0, 2))
    await select.selectOption('1');
  assert.ok(await page.locator('.studio-header .studio-button-primary').isEnabled());
  await page.locator('.studio-nav button').nth(2).click();
  await page.locator('.exrow').nth(1).locator('.exacts button').last().click();
  assert.equal(await page.locator('.exrow').count(), 2);
  assert.ok(await page.locator('.studio-header .studio-button-primary').isEnabled());
  console.log('PASS: responsive settings, exported parameters, field rename and EX remapping');

  // The diagram must use the same configuration as both generated files.
  await page.setViewportSize({ width: 1366, height: 800 });
  await page.goto(base);
  await page.locator('[data-wire=wb-prm]').waitFor({state:'attached'});
  assert.equal(await page.locator('[data-wire=wb-nel]').count(), 1);
  await page.getByLabel('STRUCT_FLOW_WINDOWS', {exact:true}).fill('9');
  assert.match(await page.locator('[data-part=fcl]').textContent(), /Tag 36 b/);
  assert.equal(await page.locator('[data-wire=wb-fcl].strong').count(), 1);
  assert.equal(await page.locator('[data-wire=wb-prm].muted').count(), 1);
  await page.locator('[data-part=prm]').click();
  assert.equal(await page.locator('[data-field=buf].related').count(), 1);
  await page.locator('#showall').click();
  assert.equal(await page.locator('#dieboard .muted').count(), 0);

  await page.locator('.studio-profile-list button').last().click();
  await page.locator('[data-part=guard]').waitFor();
  assert.equal(await page.locator('[data-wire=result-prm]').count(), 1);
  assert.equal(await page.locator('[data-wire=wb-prm]').count(), 0);
  await page.getByLabel('Branch predictor mode').selectOption('external');
  assert.equal(await page.locator('[data-wire=predict-ctrl].strong').count(), 1);
  const rows = page.locator('.exrow');
  await rows.nth(1).locator('input[type=number]').fill('7');
  assert.equal(await page.locator('#exlanes i').count(), 9);
  assert.equal(await page.locator('[data-field=banks].related').count(), 1);
  assert.match(await page.locator('[data-part=ist]').textContent(), /16 banks/);
  assert.match(await page.locator('[data-part=prm]').textContent(), /×29/);
  await rows.nth(2).locator('.exacts button').first().click();
  assert.equal(await rows.nth(1).locator('.memory').getAttribute('aria-pressed'), 'true');
  await page.locator('.addpath').click();
  await rows.last().locator('.name').fill('Vector');
  await page.locator('.addpath').click();
  assert.equal(await rows.count(), 5);
  assert.match(await page.locator('[data-part=decoder]').textContent(), /Path 3 b/);
  assert.match(await page.locator('#extotals').textContent(), /11×94 b/);
  const edited = unzipStored((await download('.studio-header .studio-button-primary')).data);
  const editedTop = Object.entries(edited).find(([key])=>key.endsWith('_top.sv'))[1];
  const editedDecoder = Object.entries(edited).find(([key])=>key.endsWith('_decoder.sv'))[1];
  assert.match(editedTop, /STRUCT_RS_OUT_ENTRY[^\n]*\{1, 1, 7, 1, 1\}/);
  assert.match(editedTop, /STRUCT_LSQ_EX_PATH\s*=\s*1,/);
  assert.match(editedTop, /STRUCT_FLOW_WINDOWS\s*=\s*9,/);
  assert.match(editedDecoder, /Vector/);
  assert.deepEqual([...editedDecoder.matchAll(/expath_o\s*=\s*3'd(\d+);/g)].map(m => Number(m[1])), [2, 2, 1]);
  console.log('PASS: architecture connectivity, highlighted changes, auto banks, EX reorder, lane and packet widths');

  for (const [label, value] of [
    ['malformed JSON', '{oops'], ['wrong schema', '{}'],
    ['invalid parameter', JSON.stringify({ ...config, scheduler: { ...config.scheduler, istBanks: 3 } })],
    ['LSQ missing path', JSON.stringify({ ...config, scheduler: { ...config.scheduler, enableMemoryOrder: true } })],
    ['LSQ invalid depth', JSON.stringify({ ...config, scheduler: { ...config.scheduler, enableMemoryOrder: true, memoryCoreId: '3', lsqEntries: 1 } })],
    ['ORYUKDO window smaller than commit', JSON.stringify({ ...orySettings, scheduler: { ...orySettings.scheduler, flowPcMaxRange: 2 } })],
    ['ORYUKDO invalid LSQ mode', JSON.stringify({ ...orySettings, scheduler: { ...orySettings.scheduler, lsqMode: 'off' } })],
    ['ORYUKDO invalid LSQ depth', JSON.stringify({ ...orySettings, scheduler: { ...orySettings.scheduler, lsqEntries: 1 } })],
    ['missing EX mapping', JSON.stringify({ ...config, instructions: [{ ...config.instructions[0], exPathId: 'missing' }] })],
    ['stale condition', JSON.stringify({ ...config, instructions: [{ ...config.instructions[0], conditions: { stale: '1' } }] })],
    ['invalid field range', JSON.stringify({ ...config, decoder: { ...config.decoder, instBitWidth: 16 } })],
    ['micro-op overflow', JSON.stringify({ ...config, instructions: [{ ...config.instructions[0], microop: 32 }] })],
    ['null conditions', JSON.stringify({ ...config, instructions: [{ ...config.instructions[0], conditions: null }] })],
  ]) {
    await page.goto(`${auto}#${new URLSearchParams({ config: value })}`);
    await terminal('error');
    assert.equal(await page.locator('#generated-file').textContent(), '');
    assert.equal(await page.locator('#download-zip').getAttribute('href'), null);
    assert.ok(await page.locator('#generation-error').textContent(), label);
  }
  await page.goto(`${auto}?config={}#config={}`);
  await terminal('error');
  await page.goto(`${auto}file/?file=missing.sv#${new URLSearchParams({ config: JSON.stringify(config) })}`);
  await terminal('error');
  console.log('PASS: malformed/unsupported input and missing files expose error without stale results');

  await page.goto(auto);
  await page.locator('#config-input').fill(JSON.stringify(config));
  await page.locator('#generate').click();
  await terminal('ready');
  const external = { ...config, scheduler: { ...config.scheduler, decoderSource: 'external' } };
  await page.locator('#config-upload').setInputFiles({ name: 'external.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(external)) });
  await page.waitForFunction(() => {
    if (document.querySelector('#auto-create-status')?.getAttribute('data-state') !== 'ready') return false;
    return JSON.parse(document.querySelector('#generated-manifest').textContent).files.length === 13;
  });
  const externalManifest = JSON.parse(await page.locator('#generated-manifest').textContent());
  assert.ok(!externalManifest.files.some(file => file.path.endsWith('_decoder.sv')));
  const externalGuide = unzipStored((await download('#download-zip')).data)[guide.path];
  assert.match(externalGuide, /External decoder/);
  assert.doesNotMatch(externalGuide, /_decoder\.sv/);
  await page.locator('#config-input').fill('{broken');
  await page.locator('#generate').click();
  await terminal('error');
  assert.equal(await page.locator('#generated-file').textContent(), '');
  console.log('PASS: pasted JSON, file upload, external decoder and repeated generation');

  await page.goto(auto);
  await page.setViewportSize({ width: 390, height: 844 });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.screenshot({ path: path.join(appRoot, 'verification/auto-create-mobile.png'), fullPage: true });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(`${auto}#${new URLSearchParams({ config: JSON.stringify(config) })}`);
  await terminal('ready');
  await page.screenshot({ path: path.join(appRoot, 'verification/auto-create-desktop.png'), fullPage: true });
  assert.deepEqual(errors, []);
  console.log('PASS: mobile layout and no browser JavaScript errors');
} finally {
  await browser?.close();
  server.closeAllConnections();
  await new Promise(resolve => server.close(resolve));
}
