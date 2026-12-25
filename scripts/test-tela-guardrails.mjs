import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import { build } from 'esbuild';

const bundle = await build({ entryPoints:['src/main/telaManager.ts'],bundle:true,platform:'node',format:'esm',write:false });
const { alignTo32,computeDwdSinglePassWindowFrames,durationToFrames,validateTelaModelCombo,renderPlan,
  upscalePlan,probeVideoBasic,buildMuxAudioArgs,discoverTelaMountLayout,parseTelaDoctorJson,verifyMedia,telaEnv,TelaManager } =
  await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
const config = { modelsDir:'models',spillDir:'spill',exePath:path.join('bin','tela.exe'),ffmpegDir:'tools',
  defaultVramBudget:'4gb',defaultRamBudgetGb:18 };
const request = {mode:'t2va',prompt:'test'};
const value = (args,key) => args[args.indexOf(key)+1];

test('32px geometry and DWD single-pass window', () => {
  assert.deepEqual([1,256,257,720,1280].map(alignTo32),[256,256,288,736,1280]);
  assert.deepEqual([0,5,6,22,23,120,124].map(computeDwdSinglePassWindowFrames),[5,5,22,22,39,124,124]);
});

test('INT4 fold rejected before render', () => {
  for (const name of ['INT4','w4a4','W4A8']) {
    const checkpointPath = name + '.safetensors';
    assert.match(validateTelaModelCombo({checkpointPath,useDwd:true}),/预量化 INT4.*INT8/);
    assert.throws(() => renderPlan({...config,checkpointPath},request,[]),/INT4/);
    assert.equal(validateTelaModelCombo({checkpointPath,useDwd:false}),'');
  }
  assert.equal(validateTelaModelCombo({checkpointPath:'int4/int8.safetensors',useDwd:true}),'');
});

test('explicit models, budgets and inline-only RelayVSR', () => {
  for (const [preset,steps,vram,ram] of [['preview',2,4,18],['default',4,4,18],['stream',4,3,8],['hd',4,3,18]]) {
    const {args,body,width} = renderPlan(config,{...request,preset},[]);
    assert.equal(args.includes('--preset'),false);
    for (const flag of ['--checkpoint','--text-encoder','--dwd-adapter','--lora','--quant']) assert.ok(args.includes(flag));
    assert.equal(value(args,'--steps'),String(steps));
    assert.equal(value(args,'--vram-budget'),vram+'gb');
    assert.equal(value(args,'--ram-budget'),ram+'gb');
    assert.equal(value(args,'--preload-codecs'),'off');
    assert.equal(body.window_frames,124);
    assert.equal(args.includes('--ref'),false);
    assert.equal(args.includes('relayvsr'),preset === 'hd');
    assert.equal(width,preset === 'hd' ? 1728 : 864);
  }
});

test('INT4 text encoder w4a8 priority and durationSec frame mapping', () => {
  const int4 = renderPlan(config,{...request,durationSec:3},['qwen3vl_32b_minimax_h3_int4.safetensors','qwen3vl_32b_minimax_h3_int8_convrot.safetensors']);
  assert.match(value(int4.args,'--text-encoder'),/int4/);
  assert.ok(int4.args.includes('text=w4a8'));
  assert.equal(int4.body.frames,73);
  assert.equal(int4.body.window_frames,73);
  const d15 = renderPlan(config,{...request,durationSec:15},[]);
  assert.equal(d15.body.frames,362);
  assert.equal(d15.body.window_frames,362);
});

test('reference and first-frame paths are distinct in HTTP and CLI', () => {
  const a = renderPlan(config,{...request,mode:'ref2va',refImage:'a.png',height:720},['pika_h3_flex_turbo_8step_hd_ref2va.safetensors','minimax_h3_video_vae_fp16.safetensors']);
  const b = renderPlan(config,{...request,mode:'fl2va',firstFrame:'b.png'},[]);
  assert.deepEqual(a.body.refs,['a.png']);
  assert.equal(value(a.args,'--ref'),'a.png');
  assert.equal(a.body.size,'864x736');
  assert.equal(a.args.includes('--dwd-adapter'),false);
  assert.equal(value(a.args,'--steps'),'8');
  assert.ok(a.args.includes('vae-video-dec=fp16'));
  assert.equal(b.body.first_frame,'b.png');
  assert.equal(value(b.args,'--first-frame'),'b.png');
  assert.ok(!b.args.includes('--ref'));
});

test('Turbo decoder falls back only if FP16 is available and INT8 absent', () => {
  const fp = 'minimax_h3_video_vae_fp16.safetensors';
  const fallback = files => renderPlan(config,{...request,preset:'turbo'},files).args.includes('vae-video-dec=fp16');
  assert.ok(fallback([fp]));
  assert.ok(!fallback([]));
  assert.ok(!fallback([fp,'minimax_h3_video_vae_int8_convrot.safetensors']));
});

test('doctor tolerates noise, real v0.5.26 schema, and missing fields', () => {
  const d = parseTelaDoctorJson('log\n{"version":"0.5.26","gpu":{"name":"GPU","vram_total_mb":8192},"tools":{"ffmpeg":{"found":true},"ffprobe":{"found":false}},"models":{"checkpoints":[{"name":"m"}]}}\nend');
  assert.equal(d.vramTotalMb,8192);
  assert.deepEqual(d.checkpoints,['m']);
  assert.ok(d.hasFfmpeg && !d.hasFfprobe);
  const real = parseTelaDoctorJson('{"ok":true,"version":"0.5.26","abi_version":5,"gpu":{"name":"RTX 4060","cc":89,"vram_total_mb":8187},"media":{"ffmpeg":true,"ffprobe":true},"models":{"dir":"G:\\\\m","checkpoints":[{"name":"h3"}]},"spill":{"dir":"G:\\\\s"}}');
  assert.ok(real.ok && real.hasFfmpeg && real.hasFfprobe);
  assert.equal(real.modelsDir,'G:\\m');
  assert.equal(real.spillDir,'G:\\s');
  assert.equal(parseTelaDoctorJson('bad').ok,false);
});

test('three supported layouts and direct executable selection', t => {
  const root = path.resolve('mock-mount');
  let exe;
  t.mock.method(fs,'statSync', file => file === exe ? {isFile:()=>true} : undefined);
  t.mock.method(fs,'existsSync', file => file.startsWith(path.join(root,'tools','ffmpeg')));
  for (const dir of ['','bin','bin/bin']) {
    exe = path.join(root,dir,'tela.exe');
    assert.equal(discoverTelaMountLayout(root).exePath,exe);
    assert.equal(discoverTelaMountLayout(exe).mountRoot,root);
    assert.equal(discoverTelaMountLayout(root).ffmpegDir,path.join(root,'tools','ffmpeg'));
  }
});

test('process environment prepends tools and pins spill', () => {
  const env = telaEnv({tela:config});
  assert.deepEqual(env.PATH.split(path.delimiter).slice(0,2),['tools','bin']);
  assert.ok(env.PATH.endsWith(process.env.PATH));
  assert.equal(env.TELA_SPILL_DIR,'spill');
  assert.equal(env.TELA_MODELS,'models');
});

test('COMFYUI_MODELS prefers root containing H3 audio/video VAEs over empty shared root', t => {
  const shared = path.resolve('mock-shared-models');
  const install = path.resolve('mock-install');
  const installModels = path.join(install, 'models');
  const audioVae = path.join(installModels, 'vae', 'minimax_h3_audio_vae_fp32.safetensors');
  const videoVae = path.join(installModels, 'vae', 'minimax_h3_video_vae_fp16.safetensors');
  t.mock.method(fs, 'existsSync', p => [shared, installModels, audioVae, videoVae].includes(path.resolve(String(p))));
  const env = telaEnv({ tela: config, sharedModelsDir: shared, comfyUiDir: install });
  assert.equal(env.COMFYUI_MODELS, installModels);
});

test('probe rejects truncation, wrong dimensions, frame rate and missing audio', () => {
  const video = {codec_type:'video',avg_frame_rate:'24/1',duration:'5',width:864,height:480};
  const audio = {codec_type:'audio',duration:'5'};
  const check = streams => verifyMedia(JSON.stringify({streams}),864,480,5);
  assert.equal(check([video,audio]).fps,24);
  for (const streams of [[video],[audio],[{...video,width:32},audio],[{...video,avg_frame_rate:'30/1'},audio],[{...video,duration:'2.2'},audio]])
    assert.throws(() => check(streams),/ffprobe/);
});

test('Comfy submission holds exclusion and releases on failure', async () => {
  const manager = new TelaManager(() => ({}), async () => {}, () => {});
  await assert.rejects(manager.withComfy(async () => {
    await assert.rejects(manager.generate(request),/引擎忙/);
    throw Error('queue failed');
  }),/queue failed/);
  await assert.rejects(manager.generate(request),/配置/);
});

test('audioMode none/generate/file validation and silent verifyMedia', () => {
  const nonePlan = renderPlan(config, { ...request, audioMode: 'none' }, []);
  assert.equal(nonePlan.body.audio, 'none');
  assert.equal(value(nonePlan.args, '--audio'), 'none');
  assert.equal(nonePlan.expectAudio, false);

  const genPlan = renderPlan(config, { ...request, audioMode: 'generate' }, []);
  assert.equal(genPlan.body.audio, 'generate');
  assert.equal(genPlan.expectAudio, true);

  const tmpWav = path.resolve('mock-audio-test.wav');
  fs.writeFileSync(tmpWav, Buffer.alloc(64));
  try {
    const filePlan = renderPlan(config, { ...request, audioMode: 'file', audioPath: tmpWav }, []);
    assert.equal(filePlan.body.audio, tmpWav);
    assert.equal(value(filePlan.args, '--audio'), tmpWav);
    assert.equal(filePlan.expectAudio, true);

    const rangePlan = renderPlan(config, { ...request, audioMode: 'file', audioPath: tmpWav, audioRange: '0-5' }, []);
    assert.equal(rangePlan.body.audio, `${tmpWav}:0-5`);
    assert.throws(() => renderPlan(config, { ...request, audioMode: 'file', audioPath: tmpWav, audioRange: 'bad' }, []), /截取秒段/);
    assert.throws(() => renderPlan(config, { ...request, audioMode: 'file', audioPath: path.resolve('bad.txt') }, []), /有效的本地音频/);
  } finally {
    fs.rmSync(tmpWav, { force: true });
  }

  const videoOnly = { codec_type: 'video', avg_frame_rate: '24/1', duration: '5', width: 864, height: 480 };
  const silentRes = verifyMedia(JSON.stringify({ streams: [videoOnly] }), 864, 480, 5, false);
  assert.equal(silentRes.hasAudio, false);
  assert.throws(() => verifyMedia(JSON.stringify({ streams: [videoOnly] }), 864, 480, 5, true), /ffprobe/);
  assert.throws(() => verifyMedia(JSON.stringify({ streams: [{ ...videoOnly, duration: '2.0' }] }), 864, 480, 5, false), /ffprobe/);
});

test('standalone RelayVSR upscalePlan excludes H3 flags and validates required models', () => {
  const inputVideo = path.resolve('mock-in.mp4');
  const ckpt = path.resolve('models/diffusion_models/relayvsr_x2_lightx2v_int8_convrot.safetensors');
  const vae = path.resolve('models/vae/relayvsr_flash_vae_x2_fp32.safetensors');
  assert.throws(() => upscalePlan(config, { mode: 'upscale', prompt: '', inputVideo }, []), /RelayVSR/);
  assert.throws(() => upscalePlan(config, { mode: 'upscale', prompt: '', inputVideo }, [ckpt]), /Flash VAE/);
  assert.throws(() => upscalePlan(config, { mode: 'upscale', prompt: '', inputVideo: path.resolve('bad.txt') }, [ckpt, vae]), /有效的本地视频/);

  const plan = upscalePlan(config, { mode: 'upscale', prompt: '', inputVideo, preset: 'stream' }, [ckpt, vae]);
  assert.equal(plan.scale, 2);
  assert.equal(value(plan.args, '--checkpoint'), ckpt);
  assert.equal(value(plan.args, '-i'), inputVideo);
  assert.equal(value(plan.args, '--quant'), 'dit=int8');
  assert.equal(value(plan.args, '--vram-budget'), '3gb');
  assert.equal(value(plan.args, '--ram-budget'), '8gb');
  assert.equal(plan.args.includes('--lora'), false);
  assert.equal(plan.args.includes('--upscaler'), false);
  assert.equal(plan.args.includes('--text-encoder'), false);
  assert.equal(plan.args.includes('--prompt'), false);

  const basic = probeVideoBasic(JSON.stringify({
    streams: [{ codec_type: 'video', width: 1728, height: 960, avg_frame_rate: '24/1', duration: '5.0' }],
    format: { duration: '5.0' }
  }));
  assert.deepEqual(basic, { width: 1728, height: 960, fps: 24, duration: 5, hasAudio: false });
});

test('buildMuxAudioArgs builds lossless video-copy replace/mix args and validates range', () => {
  const replace = buildMuxAudioArgs({ videoPath: 'a.mp4', audioPath: 'b.wav', outputPath: 'c.mp4', mode: 'replace' });
  assert.ok(replace.includes('-c:v') && replace[replace.indexOf('-c:v') + 1] === 'copy');
  assert.ok(replace.includes('-shortest'));
  const replaceDur = buildMuxAudioArgs({ videoPath: 'a.mp4', audioPath: 'b.wav', outputPath: 'c.mp4', mode: 'replace', videoDurationSec: 5.2, audioVolume: 0.8 });
  assert.equal(replaceDur.includes('-shortest'), false);
  assert.ok(replaceDur.includes('-t') && replaceDur[replaceDur.indexOf('-t') + 1] === '5.2');
  const replaceDefaultVol = buildMuxAudioArgs({ videoPath: 'a.mp4', audioPath: 'b.wav', outputPath: 'c.mp4', mode: 'replace', videoDurationSec: 7.5 });
  assert.equal(replaceDefaultVol.includes('-shortest'), false);
  assert.ok(replaceDefaultVol.includes('-t') && replaceDefaultVol[replaceDefaultVol.indexOf('-t') + 1] === '7.5');
  const mix = buildMuxAudioArgs({ videoPath: 'a.mp4', audioPath: 'b.mp3', outputPath: 'c.mp4', mode: 'mix', videoHasAudio: true, audioRange: '1-6', audioVolume: 0.5 });
  assert.ok(mix.includes('-ss') && mix[mix.indexOf('-ss') + 1] === '1');
  assert.ok(mix.includes('-t') && mix[mix.indexOf('-t') + 1] === '5');
  assert.ok(mix.includes('-filter_complex'));
  assert.throws(() => buildMuxAudioArgs({ videoPath: 'a.mp4', audioPath: 'b.wav', outputPath: 'c.mp4', audioRange: '5-2' }), /截取秒段/);
  assert.throws(() => renderPlan(config, { mode: 't2va', prompt: 'x', audioMode: 'file', audioPath: process.execPath.replace(/\.exe$/i, '.wav'), audioRange: '5-2' }, []), /音频文件|截取秒段/);
});

test('telaManager allows continuing from tela-up and tela-bgm outputs', () => {
  const src = fs.readFileSync(path.resolve('src/main/telaManager.ts'), 'utf8');
  const re = /^tela-(?:(?:up|bgm)-)?[a-f0-9-]+\.mp4$/i;
  assert.match(src, /tela-\(\?:\(\?:up\|bgm\)-\)\?\[a-f0-9-\]\+\\\.mp4/);
  assert.equal(re.test('tela-12345678-abcd-ef01-2345-6789abcdef01.mp4'), true);
  assert.equal(re.test('tela-up-12345678-abcd-ef01-2345-6789abcdef01.mp4'), true);
  assert.equal(re.test('tela-bgm-12345678-abcd-ef01-2345-6789abcdef01.mp4'), true);
  assert.equal(re.test('../evil.mp4'), false);
});

test('durationToFrames snaps presets and custom seconds onto the H3 17k+5 frame grid', () => {
  const expected = { 3: 73, 4: 107, 5: 124, 7: 175, 8: 192, 10: 243, 15: 362 };
  for (const [secStr, frames] of Object.entries(expected)) {
    const sec = Number(secStr);
    const mapped = durationToFrames(sec);
    assert.equal(mapped.seconds, sec);
    assert.equal(mapped.frames, frames);
    assert.equal((mapped.frames - 5) % 17, 0);
    assert.equal(computeDwdSinglePassWindowFrames(mapped.frames), mapped.frames);
  }

  const d8 = renderPlan(config, { ...request, durationSec: 8 }, []);
  assert.equal(d8.body.frames, 192);
  assert.equal(d8.body.window_frames, 192);
  assert.equal(value(d8.args, '--frames'), '192');
});

test('verifyMedia allows bounded raw H3 overflow for trimming while rejecting truncation and excess', () => {
  const padded = JSON.stringify({
    streams: [
      { codec_type: 'video', avg_frame_rate: '24/1', duration: '8.708333', width: 2560, height: 1472 },
      { codec_type: 'audio', duration: '8.700000' }
    ]
  });
  assert.throws(() => verifyMedia(padded, 2560, 1472, 8, true), /ffprobe/);
  const allowed = verifyMedia(padded, 2560, 1472, 8, true, 0.75);
  assert.equal(allowed.hasAudio, true);
  assert.equal(allowed.duration, 8.708333);

  const truncated = JSON.stringify({
    streams: [
      { codec_type: 'video', avg_frame_rate: '24/1', duration: '7.5', width: 2560, height: 1472 },
      { codec_type: 'audio', duration: '7.5' }
    ]
  });
  assert.throws(() => verifyMedia(truncated, 2560, 1472, 8, true, 0.75), /ffprobe/);

  const excessive = JSON.stringify({
    streams: [
      { codec_type: 'video', avg_frame_rate: '24/1', duration: '9.5', width: 2560, height: 1472 },
      { codec_type: 'audio', duration: '9.5' }
    ]
  });
  assert.throws(() => verifyMedia(excessive, 2560, 1472, 8, true, 0.75), /ffprobe/);

  const videoOnly = JSON.stringify({
    streams: [
      { codec_type: 'video', avg_frame_rate: '24/1', duration: '8.708333', width: 2560, height: 1472 }
    ]
  });
  assert.throws(() => verifyMedia(videoOnly, 2560, 1472, 8, true, 0.75), /ffprobe/);
});
