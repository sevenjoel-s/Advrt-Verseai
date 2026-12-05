import fs from 'fs';
import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { v4 as uuidv4 } from 'uuid';
import {
  AUDIO_DIR,
  MEDIA_DIR,
  TMP_DIR,
  VIDEOS_DIR,
  VideoJobRecord,
  VideoSceneItem,
  getVideoJob,
  incrementAccountCounter,
  refundCreditTx,
  registerFile,
  saveVideoJob,
  settleCreditTx,
} from './store.ts';
import {
  formatGeminiError,
  generateAdImage,
  generateAdScript,
  generateMusicTrack,
  generateOmniVideoClip,
  generateVoiceoverAudio,
  probeMediaDuration,
} from './ai.ts';

const execFileAsync = promisify(execFile);

const FONT_PATH = '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf';

async function mapInBatches<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  for (let start = 0; start < items.length; start += concurrency) {
    const chunk = items.slice(start, start + concurrency);
    const chunkResults = await Promise.all(
      chunk.map((item, offset) => worker(item, start + offset))
    );
    chunkResults.forEach((res, offset) => {
      results[start + offset] = res;
    });
  }
  return results;
}

function getResolutionDimensions(
  aspectRatio: '16:9' | '9:16' | '1:1',
  resolution: '720p' | '1080p'
): { width: number; height: number } {
  const hd = resolution === '1080p';
  if (aspectRatio === '9:16') {
    return hd ? { width: 1080, height: 1920 } : { width: 720, height: 1280 };
  }
  if (aspectRatio === '1:1') {
    return hd ? { width: 1080, height: 1080 } : { width: 720, height: 720 };
  }
  return hd ? { width: 1920, height: 1080 } : { width: 1280, height: 720 };
}

function resolveSafeStorageFile(urlPath?: string): string | null {
  if (!urlPath) return null;
  const match = urlPath.match(/^\/api\/files\/(media|audio|videos|uploads)\/([a-zA-Z0-9_.\-]+)$/);
  if (!match) return null;
  const subdir = match[1];
  const filename = match[2];
  const baseMap: Record<string, string> = {
    media: MEDIA_DIR,
    audio: AUDIO_DIR,
    videos: VIDEOS_DIR,
    uploads: path.resolve(process.cwd(), 'storage/uploads'),
  };
  const baseDir = baseMap[subdir];
  if (!baseDir) return null;
  const resolved = path.resolve(baseDir, filename);
  if (!resolved.startsWith(baseDir + path.sep)) return null;
  return fs.existsSync(resolved) ? resolved : null;
}

function escapeDrawtext(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/:/g, '\\:')
    .replace(/'/g, "\\'")
    .replace(/%/g, '\\%')
    .replace(/\[/g, '\\[')
    .replace(/\]/g, '\\]')
    .slice(0, 80);
}

function formatSrtTime(seconds: number): string {
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);
  const ms = Math.round((seconds - Math.floor(seconds)) * 1000);
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

function writeSrtFile(scenes: VideoSceneItem[], srtPath: string): void {
  let cursor = 0;
  const lines: string[] = [];
  scenes.forEach((sc, idx) => {
    const start = cursor;
    const end = cursor + sc.durationSeconds;
    cursor = end;
    const caption = (sc.narration || sc.onScreenText || '').trim();
    if (caption) {
      lines.push(`${idx + 1}`);
      lines.push(`${formatSrtTime(start)} --> ${formatSrtTime(end)}`);
      lines.push(caption);
      lines.push('');
    }
  });
  fs.writeFileSync(srtPath, lines.join('\n'), 'utf8');
}

async function renderMotionClipFromImage(params: {
  imagePath: string;
  outClipPath: string;
  durationSeconds: number;
  width: number;
  height: number;
  cameraMotion: VideoSceneItem['cameraMotion'];
  onScreenText: string;
  brandName: string;
  isFinalScene: boolean;
  ctaText?: string;
}): Promise<void> {
  const fps = 24;
  const totalFrames = Math.max(24, Math.round(params.durationSeconds * fps));
  const w = params.width;
  const h = params.height;

  // Build smooth zoompan filter for cinema camera movement
  let zpExpr = `z='min(zoom+0.0008,1.12)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)'`;
  if (params.cameraMotion === 'zoom_out') {
    zpExpr = `z='if(lte(zoom,1.0),1.12,max(1.0,zoom-0.0008))':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)'`;
  } else if (params.cameraMotion === 'pan_left') {
    zpExpr = `z='1.10':x='max(0,(iw-iw/zoom)*(1-on/${totalFrames}))':y='ih/2-(ih/zoom/2)'`;
  } else if (params.cameraMotion === 'pan_right') {
    zpExpr = `z='1.10':x='min(iw-iw/zoom,(iw-iw/zoom)*(on/${totalFrames}))':y='ih/2-(ih/zoom/2)'`;
  }

  const fontPart = fs.existsSync(FONT_PATH) ? `:fontfile='${FONT_PATH}'` : '';
  const safeTitle = escapeDrawtext(params.onScreenText || params.brandName);
  const safeBrand = escapeDrawtext(params.brandName);

  const upW = Math.round(w * 1.2);
  const upH = Math.round(h * 1.2);
  const filters = [
    `scale=${upW}:${upH}:force_original_aspect_ratio=increase`,
    `crop=${upW}:${upH}`,
    `zoompan=${zpExpr}:d=${totalFrames}:s=${w}x${h}:fps=${fps}`,
    `format=yuv420p`,
    // Subtle lower-third bar + headline text
    `drawbox=x=0:y=ih-116:w=iw:h=116:color=#040C1E@0.68:t=fill`,
    `drawtext=text='${safeTitle}'${fontPart}:fontcolor=white:fontsize=${Math.round(h * 0.036)}:x=48:y=ih-86`,
    `drawtext=text='${safeBrand}'${fontPart}:fontcolor=#F4B400:fontsize=${Math.round(h * 0.022)}:x=48:y=ih-42`,
  ];

  if (params.isFinalScene && params.ctaText) {
    const safeCta = escapeDrawtext(params.ctaText);
    filters.push(
      `drawbox=x=iw-380:y=ih-96:w=332:h=58:color=#F4B400@0.95:t=fill`,
      `drawtext=text='${safeCta}'${fontPart}:fontcolor=#040C1E:fontsize=${Math.round(h * 0.026)}:x=iw-360:y=ih-78`
    );
  }

  await execFileAsync(
    'ffmpeg',
    [
      '-y',
      '-loop',
      '1',
      '-i',
      params.imagePath,
      '-t',
      String(params.durationSeconds),
      '-vf',
      filters.join(','),
      '-c:v',
      'libx264',
      '-preset',
      'ultrafast',
      '-pix_fmt',
      'yuv420p',
      '-r',
      String(fps),
      '-an',
      params.outClipPath,
    ],
    { maxBuffer: 1024 * 1024 * 20 }
  );
}

async function normalizeExistingClip(params: {
  inputClipPath: string;
  outClipPath: string;
  durationSeconds: number;
  width: number;
  height: number;
  onScreenText: string;
  brandName: string;
}): Promise<void> {
  const fps = 24;
  const w = params.width;
  const h = params.height;
  const fontPart = fs.existsSync(FONT_PATH) ? `:fontfile='${FONT_PATH}'` : '';
  const safeTitle = escapeDrawtext(params.onScreenText || params.brandName);
  const safeBrand = escapeDrawtext(params.brandName);

  const vf = [
    `scale=${w}:${h}:force_original_aspect_ratio=increase`,
    `crop=${w}:${h}`,
    `fps=${fps}`,
    `format=yuv420p`,
    `drawbox=x=0:y=ih-116:w=iw:h=116:color=#040C1E@0.68:t=fill`,
    `drawtext=text='${safeTitle}'${fontPart}:fontcolor=white:fontsize=${Math.round(h * 0.036)}:x=48:y=ih-86`,
    `drawtext=text='${safeBrand}'${fontPart}:fontcolor=#F4B400:fontsize=${Math.round(h * 0.022)}:x=48:y=ih-42`,
  ].join(',');

  await execFileAsync(
    'ffmpeg',
    [
      '-y',
      '-stream_loop',
      '-1',
      '-i',
      params.inputClipPath,
      '-t',
      String(params.durationSeconds),
      '-vf',
      vf,
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-pix_fmt',
      'yuv420p',
      '-an',
      params.outClipPath,
    ],
    { maxBuffer: 1024 * 1024 * 20 }
  );
}

async function generateAmbientMusicBed(durationSeconds: number, outPath: string): Promise<void> {
  // Synthesize warm harmonic corporate commercial pad via FFmpeg audio synthesis (zero external copyright issues)
  const filter =
    `aevalsrc='0.12*sin(2*PI*130.81*t)+0.09*sin(2*PI*196.00*t)+0.07*sin(2*PI*246.94*t)+0.06*sin(2*PI*329.63*t)*sin(0.5*PI*t)':d=${durationSeconds}:s=44100,` +
    `lowpass=f=1400,afade=t=in:st=0:d=2,afade=t=out:st=${Math.max(1, durationSeconds - 2)}:d=2`;

  await execFileAsync('ffmpeg', [
    '-y',
    '-f',
    'lavfi',
    '-i',
    filter,
    '-c:a',
    'aac',
    '-b:a',
    '128k',
    outPath,
  ]);
}

async function assembleFinalMp4(params: {
  job: VideoJobRecord;
  sceneClipPaths: string[];
  voiceoverPath: string | null;
  musicPath: string | null;
  srtPath: string;
  finalOutPath: string;
  thumbnailOutPath: string;
  musicVolume?: number;
  voiceVolume?: number;
}): Promise<number> {
  const { job, sceneClipPaths, voiceoverPath, musicPath, srtPath, finalOutPath, thumbnailOutPath } = params;
  const totalDur = job.scenes.reduce((sum, s) => sum + s.durationSeconds, 0);
  const workConcatPath = path.join(TMP_DIR, `${job.jobId}_concat.mp4`);
  const listFilePath = path.join(TMP_DIR, `${job.jobId}_concat.txt`);

  // Write concat demuxer manifest (precise frame-aligned scene clips)
  const listContent = sceneClipPaths.map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join('\n');
  fs.writeFileSync(listFilePath, listContent, 'utf8');

  await execFileAsync(
    'ffmpeg',
    [
      '-y',
      '-f',
      'concat',
      '-safe',
      '0',
      '-i',
      listFilePath,
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-pix_fmt',
      'yuv420p',
      '-r',
      '24',
      '-t',
      String(totalDur),
      workConcatPath,
    ],
    { maxBuffer: 1024 * 1024 * 25 }
  );

  // Extract poster thumbnail from 2s mark (or 0.5s)
  await execFileAsync('ffmpeg', [
    '-y',
    '-ss',
    '1.0',
    '-i',
    workConcatPath,
    '-vframes',
    '1',
    '-q:v',
    '2',
    thumbnailOutPath,
  ]);

  // Mix audio tracks + optional subtitle burn-in
  const voVol = params.voiceVolume ?? 1.0;
  const muVol = params.musicVolume ?? 0.24;

  const args: string[] = ['-y', '-i', workConcatPath];
  const audioInputs: string[] = [];
  let inputIdx = 1;

  if (voiceoverPath && fs.existsSync(voiceoverPath)) {
    args.push('-i', voiceoverPath);
    audioInputs.push(`[${inputIdx}:a]apad=whole_dur=${totalDur},volume=${voVol}[vo]`);
    inputIdx++;
  }

  if (musicPath && fs.existsSync(musicPath)) {
    args.push('-stream_loop', '-1', '-i', musicPath);
    audioInputs.push(`[${inputIdx}:a]atrim=duration=${totalDur},volume=${muVol}[mu]`);
    inputIdx++;
  }

  let filterComplex = '';
  let mapAudio = false;
  if (audioInputs.length === 2) {
    filterComplex = `${audioInputs.join(';')};[vo][mu]amix=inputs=2:duration=first:dropout_transition=2[aout]`;
    mapAudio = true;
  } else if (audioInputs.length === 1) {
    const label = voiceoverPath && fs.existsSync(voiceoverPath) ? '[vo]' : '[mu]';
    filterComplex = `${audioInputs[0]};${label}anull[aout]`;
    mapAudio = true;
  }

  // Burn clean SRT subtitles cleanly above lower-third
  const escapedSrt = srtPath.replace(/\\/g, '\\\\').replace(/:/g, '\\:');
  const subtitleVf = `subtitles='${escapedSrt}':force_style='FontName=Liberation Sans,FontSize=15,PrimaryColour=&HFFFFFF&,OutlineColour=&H040C1E&,BorderStyle=1,Outline=2,MarginV=126'`;

  if (mapAudio) {
    args.push(
      '-filter_complex',
      filterComplex,
      '-vf',
      subtitleVf,
      '-map',
      '0:v',
      '-map',
      '[aout]',
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      '-b:a',
      '192k',
      '-t',
      String(totalDur),
      '-movflags',
      '+faststart',
      finalOutPath
    );
  } else {
    args.push(
      '-vf',
      subtitleVf,
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-pix_fmt',
      'yuv420p',
      '-t',
      String(totalDur),
      '-movflags',
      '+faststart',
      finalOutPath
    );
  }

  await execFileAsync('ffmpeg', args, { maxBuffer: 1024 * 1024 * 30 });

  // Clean temp intermediates
  for (const p of [workConcatPath, listFilePath]) {
    if (fs.existsSync(p)) fs.unlinkSync(p);
  }

  return await probeMediaDuration(finalOutPath);
}

export async function runVideoProductionPipeline(
  jobId: string,
  options?: { productImageBase64?: string; productImageMimeType?: string }
): Promise<void> {
  const job = getVideoJob(jobId);
  if (!job) return;

  const updateJob = (patch: Partial<VideoJobRecord>) => {
    const latest = getVideoJob(jobId);
    if (!latest) return;
    Object.assign(latest, patch, { updatedAt: new Date().toISOString() });
    saveVideoJob(latest);
  };

  const checkCancelled = () => {
    const latest = getVideoJob(jobId);
    if (!latest || latest.cancelled) {
      throw new Error('Job was cancelled by user.');
    }
  };

  const createdTempFiles: string[] = [];

  try {
    // Phase 1: Preparing Script
    checkCancelled();
    updateJob({
      phase: 'preparing_script',
      progress: 12,
      statusMessage: `Writing ${job.targetDurationSeconds}s commercial script and scene structure...`,
    });

    const brief = (job.brief ?? {}) as Record<string, string>;
    const script = await generateAdScript({
      title: job.title,
      businessName: job.businessName,
      productName: job.productName,
      productDescription: brief.productDescription || job.productName,
      objective: brief.objective || 'Brand awareness and conversions',
      targetAudience: brief.targetAudience || 'Commercial buyers',
      country: brief.country || 'United States',
      language: brief.language || 'English',
      durationSeconds: job.targetDurationSeconds,
      style: job.style,
      creationMethod: job.creationMethod,
      mainMessage: brief.mainMessage || job.productName,
      callToAction: brief.callToAction || 'Shop Now',
      website: brief.website || job.brandKit?.website,
      userScript: brief.userScript,
      brandColors: job.brandKit
        ? `${job.brandKit.primaryColor || '#0B2D6B'}, ${job.brandKit.accentColor || '#F4B400'}`
        : undefined,
    });

    const scenes: VideoSceneItem[] = script.scenes.map((s) => ({
      id: uuidv4(),
      ...s,
    }));

    updateJob({
      phase: 'creating_storyboard',
      progress: 26,
      headline: script.headline,
      callToAction: script.callToAction,
      fullVoiceoverScript: script.fullVoiceoverScript,
      musicPrompt: script.musicPrompt,
      scenes,
      statusMessage: `Generating ${scenes.length} consistent storyboard visual frames...`,
    });

    // Phase 2: Generate storyboard keyframes per scene in parallel batches (4x faster)
    const { width, height } = getResolutionDimensions(job.aspectRatio, job.resolution);
    let completedFrames = 0;

    const sceneImagePaths = await mapInBatches(scenes, 4, async (sc, i) => {
      checkCancelled();
      const useProductRef =
        Boolean(options?.productImageBase64 && options?.productImageMimeType) &&
        (i === 1 || i === 2 || i === scenes.length - 1);

      const imgRes = await generateAdImage({
        userId: job.userId,
        prompt: `${sc.visualPrompt}. Style: ${job.style}. Consistent commercial campaign for ${job.businessName} (${job.productName}).`,
        aspectRatio: job.aspectRatio,
        imageSize: '1K',
        referenceImageBase64: useProductRef ? options?.productImageBase64 : undefined,
        referenceMimeType: useProductRef ? options?.productImageMimeType : undefined,
      });

      sc.imageUrl = imgRes.url;
      const diskPath = path.join(MEDIA_DIR, imgRes.filename);
      completedFrames += 1;

      const pct = 26 + Math.round((completedFrames / scenes.length) * 24);
      updateJob({
        progress: pct,
        scenes: [...scenes],
        statusMessage: `Storyboard frames ready (${completedFrames}/${scenes.length})...`,
      });
      return diskPath;
    });

    // Phase 3, 4 & 5 concurrently: Generate motion clips + AI voiceover + Music Bed in parallel!
    checkCancelled();
    updateJob({
      phase: 'generating_scenes',
      progress: 54,
      statusMessage:
        job.engineMode === 'omni_video'
          ? 'Synthesizing Omni motion clips, AI voiceover & soundtrack concurrently...'
          : 'Rendering cinema motion scenes, AI voiceover & soundtrack concurrently...',
    });

    const voiceoverPromise = (async (): Promise<string | null> => {
      if (script.fullVoiceoverScript.trim().length === 0) return null;
      const vo = await generateVoiceoverAudio({
        userId: job.userId,
        text: script.fullVoiceoverScript,
        voiceName: job.voiceName,
        style: job.voiceStyle,
      });
      updateJob({ voiceoverUrl: vo.url });
      return path.join(AUDIO_DIR, vo.filename);
    })();

    const musicPromise = (async (): Promise<string | null> => {
      if (job.musicMode === 'lyria') {
        const track = await generateMusicTrack({
          userId: job.userId,
          prompt: script.musicPrompt,
          fullLength: job.targetDurationSeconds > 45,
        });
        updateJob({ musicUrl: track.url });
        return path.join(AUDIO_DIR, track.filename);
      }
      if (job.musicMode === 'ambient_bed') {
        const bedFilename = `bed_${job.jobId}.m4a`;
        const bedPath = path.join(TMP_DIR, bedFilename);
        createdTempFiles.push(bedPath);
        await generateAmbientMusicBed(job.targetDurationSeconds, bedPath);
        return bedPath;
      }
      return null;
    })();

    let completedClips = 0;
    const clipConcurrency = job.engineMode === 'omni_video' ? 2 : 3;
    const sceneClipsPromise = mapInBatches(scenes, clipConcurrency, async (sc, i) => {
      checkCancelled();
      const clipFilename = `scene_${job.jobId}_${i + 1}.mp4`;
      const clipOutPath = path.join(TMP_DIR, clipFilename);
      createdTempFiles.push(clipOutPath);

      if (job.engineMode === 'omni_video') {
        const omniAspect = job.aspectRatio === '9:16' ? '9:16' : '16:9';
        const omniBuffer = await generateOmniVideoClip({
          prompt: `${sc.visualPrompt}. Smooth commercial cinematography, ${sc.cameraMotion.replace('_', ' ')}.`,
          aspectRatio: omniAspect,
          durationSeconds: Math.min(15, sc.durationSeconds),
          resolution: job.resolution,
          imagePath: sceneImagePaths[i],
        });
        const rawClipPath = path.join(TMP_DIR, `raw_omni_${job.jobId}_${i + 1}.mp4`);
        fs.writeFileSync(rawClipPath, omniBuffer);
        createdTempFiles.push(rawClipPath);

        await normalizeExistingClip({
          inputClipPath: rawClipPath,
          outClipPath: clipOutPath,
          durationSeconds: sc.durationSeconds,
          width,
          height,
          onScreenText: sc.onScreenText,
          brandName: job.businessName,
        });
        sc.engineUsed = 'omni';
      } else {
        await renderMotionClipFromImage({
          imagePath: sceneImagePaths[i],
          outClipPath: clipOutPath,
          durationSeconds: sc.durationSeconds,
          width,
          height,
          cameraMotion: sc.cameraMotion,
          onScreenText: sc.onScreenText,
          brandName: job.businessName,
          isFinalScene: i === scenes.length - 1,
          ctaText: script.callToAction,
        });
        sc.engineUsed = 'cinema_motion';
      }

      completedClips += 1;
      const pct = 54 + Math.round((completedClips / scenes.length) * 30);
      updateJob({
        progress: pct,
        scenes: [...scenes],
        statusMessage: `Produced scene ${completedClips} of ${scenes.length} & audio mix...`,
      });
      return clipOutPath;
    });

    const [sceneClipPaths, voiceoverPath, musicPath] = await Promise.all([
      sceneClipsPromise,
      voiceoverPromise,
      musicPromise,
    ]);

    const srtFilename = `captions_${job.jobId}.srt`;
    const srtPath = path.join(AUDIO_DIR, srtFilename);
    writeSrtFile(scenes, srtPath);
    const captionsUrl = `/api/files/audio/${srtFilename}`;
    registerFile({
      id: uuidv4(),
      userId: job.userId,
      filename: srtFilename,
      subdir: 'audio',
      mimeType: 'application/x-subrip',
      bytes: fs.statSync(srtPath).size,
      url: captionsUrl,
      createdAt: new Date().toISOString(),
    });

    // Phase 6: Final FFmpeg Assembly & Rendering
    checkCancelled();
    updateJob({
      phase: 'rendering',
      progress: 92,
      captionsUrl,
      statusMessage: `Assembling and rendering final ${job.targetDurationSeconds}s MP4...`,
    });

    const finalVideoFilename = `advrt_${job.jobId}.mp4`;
    const finalVideoPath = path.join(VIDEOS_DIR, finalVideoFilename);
    const thumbFilename = `thumb_${job.jobId}.jpg`;
    const thumbPath = path.join(MEDIA_DIR, thumbFilename);

    const latestJob = getVideoJob(jobId)!;
    const actualDurationSeconds = await assembleFinalMp4({
      job: latestJob,
      sceneClipPaths,
      voiceoverPath,
      musicPath,
      srtPath,
      finalOutPath: finalVideoPath,
      thumbnailOutPath: thumbPath,
    });

    if (!fs.existsSync(finalVideoPath) || actualDurationSeconds < 10) {
      throw new Error('Final video verification failed: rendered duration too short.');
    }

    const finalVideoUrl = `/api/files/videos/${finalVideoFilename}`;
    const thumbnailUrl = `/api/files/media/${thumbFilename}`;

    registerFile({
      id: uuidv4(),
      userId: job.userId,
      filename: finalVideoFilename,
      subdir: 'videos',
      mimeType: 'video/mp4',
      bytes: fs.statSync(finalVideoPath).size,
      url: finalVideoUrl,
      createdAt: new Date().toISOString(),
    });
    registerFile({
      id: uuidv4(),
      userId: job.userId,
      filename: thumbFilename,
      subdir: 'media',
      mimeType: 'image/jpeg',
      bytes: fs.statSync(thumbPath).size,
      url: thumbnailUrl,
      createdAt: new Date().toISOString(),
    });

    if (latestJob.transactionId) {
      settleCreditTx(latestJob.transactionId);
    }
    incrementAccountCounter(latestJob.userId, 'video');

    updateJob({
      phase: 'completed',
      progress: 100,
      actualDurationSeconds,
      finalVideoUrl,
      thumbnailUrl,
      statusMessage: `Completed ${Math.round(actualDurationSeconds)}s commercial MP4 render.`,
    });
  } catch (err) {
    const reason = formatGeminiError(err);
    const latest = getVideoJob(jobId);
    if (latest?.transactionId) {
      refundCreditTx(latest.transactionId, reason);
    }
    updateJob({
      phase: 'failed',
      error: reason,
      statusMessage: `Production failed: ${reason}`,
    });
  } finally {
    for (const tmp of createdTempFiles) {
      try {
        if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
      } catch {
        // ignore cleanup error
      }
    }
  }
}

export async function reRenderEditedTimeline(params: {
  jobId: string;
  scenes: VideoSceneItem[];
  musicVolume?: number;
  voiceVolume?: number;
}): Promise<VideoJobRecord> {
  const job = getVideoJob(params.jobId);
  if (!job) throw new Error('Video project not found.');

  const { width, height } = getResolutionDimensions(job.aspectRatio, job.resolution);
  const createdTempFiles: string[] = [];

  try {
    job.phase = 'rendering';
    job.progress = 60;
    job.scenes = params.scenes;
    job.statusMessage = 'Re-rendering edited timeline via FFmpeg...';
    saveVideoJob(job);

    const sceneClipPaths = await mapInBatches(params.scenes, 3, async (sc, i) => {
      const clipOut = path.join(TMP_DIR, `edit_${job.jobId}_${i + 1}_${Date.now()}.mp4`);
      createdTempFiles.push(clipOut);

      const imgPath = resolveSafeStorageFile(sc.imageUrl);
      const clipPath = resolveSafeStorageFile(sc.clipUrl);

      if (clipPath) {
        await normalizeExistingClip({
          inputClipPath: clipPath,
          outClipPath: clipOut,
          durationSeconds: Math.max(3, sc.durationSeconds),
          width,
          height,
          onScreenText: sc.onScreenText,
          brandName: job.businessName,
        });
      } else if (imgPath) {
        await renderMotionClipFromImage({
          imagePath: imgPath,
          outClipPath: clipOut,
          durationSeconds: Math.max(3, sc.durationSeconds),
          width,
          height,
          cameraMotion: sc.cameraMotion,
          onScreenText: sc.onScreenText,
          brandName: job.businessName,
          isFinalScene: i === params.scenes.length - 1,
          ctaText: job.callToAction,
        });
      } else {
        throw new Error(`Scene ${i + 1} is missing visual media.`);
      }
      return clipOut;
    });

    const srtFilename = `captions_${job.jobId}_${Date.now()}.srt`;
    const srtPath = path.join(AUDIO_DIR, srtFilename);
    writeSrtFile(params.scenes, srtPath);

    const voiceoverPath = resolveSafeStorageFile(job.voiceoverUrl);
    let musicPath = resolveSafeStorageFile(job.musicUrl);
    const totalDur = params.scenes.reduce((s, x) => s + Math.max(3, x.durationSeconds), 0);

    if (!musicPath && job.musicMode === 'ambient_bed') {
      musicPath = path.join(TMP_DIR, `edit_bed_${job.jobId}.m4a`);
      createdTempFiles.push(musicPath);
      await generateAmbientMusicBed(totalDur, musicPath);
    }

    const finalFilename = `advrt_${job.jobId}_v${Date.now()}.mp4`;
    const finalPath = path.join(VIDEOS_DIR, finalFilename);
    const thumbFilename = `thumb_${job.jobId}_${Date.now()}.jpg`;
    const thumbPath = path.join(MEDIA_DIR, thumbFilename);

    const actualDur = await assembleFinalMp4({
      job,
      sceneClipPaths,
      voiceoverPath,
      musicPath,
      srtPath,
      finalOutPath: finalPath,
      thumbnailOutPath: thumbPath,
      musicVolume: params.musicVolume,
      voiceVolume: params.voiceVolume,
    });

    const finalVideoUrl = `/api/files/videos/${finalFilename}`;
    const thumbnailUrl = `/api/files/media/${thumbFilename}`;
    const captionsUrl = `/api/files/audio/${srtFilename}`;

    registerFile({
      id: uuidv4(),
      userId: job.userId,
      filename: finalFilename,
      subdir: 'videos',
      mimeType: 'video/mp4',
      bytes: fs.statSync(finalPath).size,
      url: finalVideoUrl,
      createdAt: new Date().toISOString(),
    });

    job.finalVideoUrl = finalVideoUrl;
    job.thumbnailUrl = thumbnailUrl;
    job.captionsUrl = captionsUrl;
    job.actualDurationSeconds = actualDur;
    job.targetDurationSeconds = totalDur;
    job.phase = 'completed';
    job.progress = 100;
    job.statusMessage = `Re-rendered ${Math.round(actualDur)}s edited commercial MP4.`;
    job.updatedAt = new Date().toISOString();
    saveVideoJob(job);
    return job;
  } finally {
    for (const tmp of createdTempFiles) {
      try {
        if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
      } catch {
        // ignore
      }
    }
  }
}
