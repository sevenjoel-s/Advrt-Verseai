import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import fs from 'fs';
import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { v4 as uuidv4 } from 'uuid';
import { AUDIO_DIR, MEDIA_DIR, registerFile } from './store.ts';

const execFileAsync = promisify(execFile);

let cachedAiClient: GoogleGenAI | null = null;

export function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Please configure your Gemini API key in Settings > Secrets.'
    );
  }
  if (!cachedAiClient) {
    cachedAiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedAiClient;
}

export function isGeminiConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 5);
}

export function formatGeminiError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes('PERMISSION_DENIED') || msg.includes('403') || msg.includes('API_KEY_INVALID')) {
    return 'Gemini API permission error. Please verify your GEMINI_API_KEY (or select a billing-enabled key for paid media models) in Settings > Secrets.';
  }
  if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
    return 'Gemini API quota reached or paid-tier key required for this media model. Check Settings > Secrets to use a billing-enabled API key.';
  }
  return msg;
}

export async function probeMediaDuration(filePath: string): Promise<number> {
  try {
    const { stdout } = await execFileAsync('ffprobe', [
      '-v',
      'error',
      '-show_entries',
      'format=duration',
      '-of',
      'default=noprint_wrappers=1:nokey=1',
      filePath,
    ]);
    const val = parseFloat(stdout.trim());
    return Number.isFinite(val) ? Math.round(val * 10) / 10 : 0;
  } catch {
    return 0;
  }
}

export interface GeneratedAdScript {
  headline: string;
  hook: string;
  callToAction: string;
  musicMood: string;
  musicPrompt: string;
  fullVoiceoverScript: string;
  scenes: Array<{
    sceneNumber: number;
    sectionName: string;
    durationSeconds: number;
    visualPrompt: string;
    narration: string;
    onScreenText: string;
    cameraMotion: 'zoom_in' | 'zoom_out' | 'pan_left' | 'pan_right' | 'static';
    transition: 'fade' | 'wipeleft' | 'slideright' | 'dissolve';
  }>;
}

export async function generateAdScript(params: {
  title: string;
  businessName: string;
  productName: string;
  productDescription: string;
  objective: string;
  targetAudience: string;
  country: string;
  language: string;
  durationSeconds: number;
  style: string;
  creationMethod: string;
  mainMessage: string;
  callToAction: string;
  website?: string;
  userScript?: string;
  brandColors?: string;
}): Promise<GeneratedAdScript> {
  const ai = getAiClient();
  const targetDur = Math.max(15, Math.min(180, Math.round(params.durationSeconds)));
  const sceneCount = Math.max(3, Math.round(targetDur / 10));
  const baseSceneDur = Math.floor(targetDur / sceneCount);
  const remainder = targetDur - baseSceneDur * sceneCount;

  const sceneDurations = Array.from({ length: sceneCount }, (_, idx) =>
    idx < remainder ? baseSceneDur + 1 : baseSceneDur
  );

  const systemInstruction =
    'You are an executive commercial film director and senior advertising copywriter. ' +
    'Produce cohesive, high-converting broadcast and digital commercial scripts. ' +
    'Never fabricate fake user testimonials; if testimonials are referenced, frame them as verified brand value statements unless user-supplied.';

  const prompt = `
Create a complete ${targetDur}-second commercial advertising script and storyboard divided into EXACTLY ${sceneCount} scenes.
Exact duration per scene (in order): ${sceneDurations.join(', ')} seconds (sum = ${targetDur} seconds).

Campaign Brief:
- Ad Title: ${params.title}
- Business Name: ${params.businessName}
- Product/Service: ${params.productName}
- Description: ${params.productDescription}
- Objective: ${params.objective}
- Target Audience: ${params.targetAudience}
- Target Market/Country: ${params.country}
- Language: ${params.language}
- Advertising Style: ${params.style}
- Creation Method: ${params.creationMethod}
- Core Message: ${params.mainMessage}
- Call To Action: ${params.callToAction}
- Website/Contact: ${params.website || 'Brand official website'}
- Brand Palette Guidance: ${params.brandColors || 'Deep Blue, Gold, Clean White'}
${params.userScript ? `- User Supplied Script/Outline to Adapt:\n${params.userScript}` : ''}

Requirements:
1. For ${targetDur}s structure: open with a magnetic hook, introduce the brand & customer need, showcase the product and key benefits, present lifestyle/use-case proof, and close with a strong CTA.
2. Each scene's narration should comfortably fit its allocated duration (~2.2 words per second in ${params.language}).
3. Each scene's visualPrompt must be vivid, photorealistic commercial cinematography describing subject, lighting, setting, and camera angle, keeping visual continuity across the whole ad.
4. Keep onScreenText crisp (2 to 6 words max per scene) suitable for commercial lower-thirds or title cards.
5. Set cameraMotion to one of: zoom_in, zoom_out, pan_left, pan_right, static.
6. Set transition to one of: fade, wipeleft, slideright, dissolve.
`;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      systemInstruction,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          headline: { type: Type.STRING },
          hook: { type: Type.STRING },
          callToAction: { type: Type.STRING },
          musicMood: { type: Type.STRING },
          musicPrompt: { type: Type.STRING },
          scenes: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                sceneNumber: { type: Type.INTEGER },
                sectionName: { type: Type.STRING },
                durationSeconds: { type: Type.INTEGER },
                visualPrompt: { type: Type.STRING },
                narration: { type: Type.STRING },
                onScreenText: { type: Type.STRING },
                cameraMotion: { type: Type.STRING },
                transition: { type: Type.STRING },
              },
              required: [
                'sceneNumber',
                'sectionName',
                'durationSeconds',
                'visualPrompt',
                'narration',
                'onScreenText',
                'cameraMotion',
                'transition',
              ],
            },
          },
        },
        required: ['headline', 'hook', 'callToAction', 'musicMood', 'musicPrompt', 'scenes'],
      },
    },
  });

  const parsed = JSON.parse((response.text ?? '{}').trim()) as Omit<
    GeneratedAdScript,
    'fullVoiceoverScript'
  >;

  const validMotions = new Set(['zoom_in', 'zoom_out', 'pan_left', 'pan_right', 'static']);
  const validTransitions = new Set(['fade', 'wipeleft', 'slideright', 'dissolve']);

  const normalizedScenes = (parsed.scenes ?? []).slice(0, sceneCount).map((sc, i) => ({
    sceneNumber: i + 1,
    sectionName: sc.sectionName || `Scene ${i + 1}`,
    durationSeconds: sceneDurations[i] ?? 10,
    visualPrompt: sc.visualPrompt || `${params.style} commercial shot of ${params.productName}`,
    narration: sc.narration || '',
    onScreenText: sc.onScreenText || params.productName,
    cameraMotion: (validMotions.has(sc.cameraMotion) ? sc.cameraMotion : 'zoom_in') as
      | 'zoom_in'
      | 'zoom_out'
      | 'pan_left'
      | 'pan_right'
      | 'static',
    transition: (validTransitions.has(sc.transition) ? sc.transition : 'fade') as
      | 'fade'
      | 'wipeleft'
      | 'slideright'
      | 'dissolve',
  }));

  while (normalizedScenes.length < sceneCount) {
    const idx = normalizedScenes.length;
    normalizedScenes.push({
      sceneNumber: idx + 1,
      sectionName: idx === sceneCount - 1 ? 'Call to Action' : `Showcase ${idx + 1}`,
      durationSeconds: sceneDurations[idx],
      visualPrompt: `Cinematic commercial closing shot for ${params.businessName} featuring ${params.productName}`,
      narration: idx === sceneCount - 1 ? params.callToAction : params.mainMessage,
      onScreenText: idx === sceneCount - 1 ? params.callToAction : params.businessName,
      cameraMotion: 'zoom_in',
      transition: 'fade',
    });
  }

  return {
    headline: parsed.headline || params.title,
    hook: parsed.hook || params.mainMessage,
    callToAction: parsed.callToAction || params.callToAction,
    musicMood: parsed.musicMood || 'Uplifting modern commercial',
    musicPrompt: parsed.musicPrompt || 'Modern uplifting corporate commercial instrumental track',
    fullVoiceoverScript: normalizedScenes.map((s) => s.narration).filter(Boolean).join(' '),
    scenes: normalizedScenes,
  };
}

export async function generateAdImage(params: {
  userId: string;
  prompt: string;
  aspectRatio?: string;
  imageSize?: '1K' | '2K' | '4K';
  referenceImageBase64?: string;
  referenceMimeType?: string;
  brandColors?: string;
}): Promise<{ filename: string; url: string; mimeType: string; bytes: number }> {
  const ai = getAiClient();
  const useHighRes = params.imageSize === '2K' || params.imageSize === '4K';
  const model = useHighRes ? 'gemini-nano-banana-2.1' : 'gemini-3.1-flash-lite-image';

  // Map requested aspect ratios to supported Gemini imageConfig ratios
  const ratioMap: Record<string, string> = {
    '1:1': '1:1',
    '4:5': '3:4',
    '3:4': '3:4',
    '16:9': '16:9',
    '9:16': '9:16',
    '3:2': '4:3',
    '2:3': '3:4',
    '4:3': '4:3',
  };
  const apiAspect = ratioMap[params.aspectRatio ?? '1:1'] ?? '1:1';

  const enrichedPrompt = params.brandColors
    ? `${params.prompt}. Commercial advertising photography, crisp studio lighting, brand palette influence: ${params.brandColors}.`
    : `${params.prompt}. Commercial advertising photography, crisp studio lighting.`;

  const parts: Array<{ text: string } | { inlineData: { data: string; mimeType: string } }> = [];
  if (params.referenceImageBase64 && params.referenceMimeType) {
    parts.push({
      inlineData: {
        data: params.referenceImageBase64,
        mimeType: params.referenceMimeType,
      },
    });
  }
  parts.push({ text: enrichedPrompt });

  const config: Record<string, unknown> = {
    imageConfig: useHighRes
      ? { aspectRatio: apiAspect, imageSize: params.imageSize ?? '2K' }
      : { aspectRatio: apiAspect },
  };

  const response = await ai.models.generateContent({
    model,
    contents: { parts },
    config,
  });

  for (const part of response.candidates?.[0]?.content?.parts ?? []) {
    if (part.inlineData?.data) {
      const mimeType = part.inlineData.mimeType ?? 'image/png';
      const ext = mimeType.includes('jpeg') || mimeType.includes('jpg') ? 'jpg' : 'png';
      const filename = `ad_img_${uuidv4()}.${ext}`;
      const outPath = path.join(MEDIA_DIR, filename);
      const buffer = Buffer.from(part.inlineData.data, 'base64');
      fs.writeFileSync(outPath, buffer);

      const url = `/api/files/media/${filename}`;
      registerFile({
        id: uuidv4(),
        userId: params.userId,
        filename,
        subdir: 'media',
        mimeType,
        bytes: buffer.length,
        url,
        createdAt: new Date().toISOString(),
      });

      return { filename, url, mimeType, bytes: buffer.length };
    }
  }

  throw new Error('The AI image model completed without returning image bytes. Try refining your prompt.');
}

export async function generateVoiceoverAudio(params: {
  userId: string;
  text: string;
  voiceName?: string;
  style?: string;
}): Promise<{ filename: string; url: string; durationSeconds: number; bytes: number }> {
  const ai = getAiClient();
  const allowedVoices = new Set(['Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr']);
  const voiceName = allowedVoices.has(params.voiceName ?? '') ? params.voiceName! : 'Kore';

  const response = await ai.models.generateContent({
    model: 'gemini-3.8-flash-lite-tts',
    contents: [
      {
        role: 'user',
        parts: [
          {
            text: params.text,
            speechMetadata: {
              style: params.style || 'Confident, persuasive commercial voiceover narrator',
            },
          },
        ],
      },
    ],
    config: {
      responseModalities: ['AUDIO'],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: { voiceName },
        },
      },
    },
  });

  const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
  if (!base64Audio) {
    throw new Error('Voiceover model returned empty audio output.');
  }

  const wavBuffer = Buffer.from(base64Audio, 'base64');
  const filename = `vo_${uuidv4()}.wav`;
  const outPath = path.join(AUDIO_DIR, filename);
  fs.writeFileSync(outPath, wavBuffer);

  const durationSeconds = await probeMediaDuration(outPath);
  const url = `/api/files/audio/${filename}`;
  registerFile({
    id: uuidv4(),
    userId: params.userId,
    filename,
    subdir: 'audio',
    mimeType: 'audio/wav',
    bytes: wavBuffer.length,
    url,
    createdAt: new Date().toISOString(),
  });

  return { filename, url, durationSeconds, bytes: wavBuffer.length };
}

export async function generateMusicTrack(params: {
  userId: string;
  prompt: string;
  fullLength?: boolean;
}): Promise<{ filename: string; url: string; lyrics: string; durationSeconds: number; bytes: number }> {
  const ai = getAiClient();
  const model = params.fullLength ? 'lyria-3-pro-preview' : 'lyria-3-clip-preview';

  const stream = await ai.models.generateContentStream({
    model,
    contents: params.prompt,
  });

  const audioChunks: Buffer[] = [];
  let lyrics = '';
  let mimeType = 'audio/mpeg';

  for await (const chunk of stream) {
    const parts = chunk.candidates?.[0]?.content?.parts;
    if (!parts) continue;
    for (const part of parts) {
      if (part.inlineData?.data) {
        if (audioChunks.length === 0 && part.inlineData.mimeType) {
          mimeType = part.inlineData.mimeType;
        }
        audioChunks.push(Buffer.from(part.inlineData.data, 'base64'));
      }
      if (part.text) {
        lyrics += part.text;
      }
    }
  }

  if (audioChunks.length === 0) {
    throw new Error('Music generation completed without returning audio chunks.');
  }

  const audioBuffer = Buffer.concat(audioChunks);
  const ext = mimeType.includes('wav') ? 'wav' : 'mp3';
  const filename = `music_${uuidv4()}.${ext}`;
  const outPath = path.join(AUDIO_DIR, filename);
  fs.writeFileSync(outPath, audioBuffer);

  const durationSeconds = await probeMediaDuration(outPath);
  const url = `/api/files/audio/${filename}`;
  registerFile({
    id: uuidv4(),
    userId: params.userId,
    filename,
    subdir: 'audio',
    mimeType,
    bytes: audioBuffer.length,
    url,
    createdAt: new Date().toISOString(),
  });

  return { filename, url, lyrics: lyrics.trim(), durationSeconds, bytes: audioBuffer.length };
}

export async function generateOmniVideoClip(params: {
  prompt: string;
  aspectRatio: '16:9' | '9:16';
  durationSeconds: number;
  resolution: '720p' | '1080p';
  imagePath?: string;
}): Promise<Buffer> {
  const ai = getAiClient();
  const clampedDur = Math.max(3, Math.min(15, Math.round(params.durationSeconds)));

  let input: string | Array<{ type: string; mime_type?: string; data?: string; text?: string }> =
    params.prompt;

  if (params.imagePath && fs.existsSync(params.imagePath)) {
    const imgBytes = fs.readFileSync(params.imagePath).toString('base64');
    const ext = path.extname(params.imagePath).toLowerCase();
    const mimeType = ext === '.png' ? 'image/png' : 'image/jpeg';
    input = [
      { type: 'image', mime_type: mimeType, data: imgBytes },
      { type: 'text', text: params.prompt },
    ];
  }

  const interaction = await ai.interactions.create(
    {
      model: 'gemini-omni-1.2-flash',
      input: input as never,
      background: false,
      store: false,
      stream: false,
      response_format: {
        type: 'video',
        aspect_ratio: params.aspectRatio,
        duration: `${clampedDur}s`,
        resolution: params.resolution,
      },
    } as never,
    { timeout: 300000 }
  );

  const videoPart = interaction.output_video;
  if (!videoPart?.data) {
    throw new Error('Omni video clip generation returned no video payload.');
  }
  return Buffer.from(videoPart.data, 'base64');
}

export async function analyzeProductPhoto(params: {
  imageBase64: string;
  mimeType: string;
  productName?: string;
  targetAudience?: string;
}): Promise<{
  detectedProduct: string;
  category: string;
  headline: string;
  subheadline: string;
  keyBenefits: string[];
  promotionalCopy: string;
  adImagePrompt: string;
  videoHook: string;
}> {
  const ai = getAiClient();
  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: {
      parts: [
        {
          inlineData: {
            data: params.imageBase64,
            mimeType: params.mimeType,
          },
        },
        {
          text: `Analyze this product photograph and generate complete commercial advertising assets.
Optional context: Product Name = "${params.productName || 'Detect from photo'}", Target Audience = "${params.targetAudience || 'General consumers'}".
Return structured JSON with detectedProduct, category, headline, subheadline, keyBenefits (4 items), promotionalCopy, adImagePrompt (a rich studio backdrop scene prompt that places this exact product in an elevated commercial environment), and videoHook.`,
        },
      ],
    },
    config: {
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          detectedProduct: { type: Type.STRING },
          category: { type: Type.STRING },
          headline: { type: Type.STRING },
          subheadline: { type: Type.STRING },
          keyBenefits: { type: Type.ARRAY, items: { type: Type.STRING } },
          promotionalCopy: { type: Type.STRING },
          adImagePrompt: { type: Type.STRING },
          videoHook: { type: Type.STRING },
        },
        required: [
          'detectedProduct',
          'category',
          'headline',
          'subheadline',
          'keyBenefits',
          'promotionalCopy',
          'adImagePrompt',
          'videoHook',
        ],
      },
    },
  });

  return JSON.parse((response.text ?? '{}').trim());
}

export async function generateMarketingCopy(params: {
  mode: 'assistant' | 'social' | 'logo_concepts';
  prompt: string;
  platform?: string;
  businessName?: string;
  tone?: string;
}): Promise<Record<string, unknown>> {
  const ai = getAiClient();

  if (params.mode === 'social') {
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Generate a high-converting social media advertisement package for ${params.platform || 'Instagram'}.
Brand: ${params.businessName || 'Brand'}.
Brief: ${params.prompt}.
Tone: ${params.tone || 'Bold & persuasive'}.
Return JSON with headline, primaryCaption, callToAction, hashtags (array of 6-8 tags), visualDirection, and recommendedAspectRatio.`,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            headline: { type: Type.STRING },
            primaryCaption: { type: Type.STRING },
            callToAction: { type: Type.STRING },
            hashtags: { type: Type.ARRAY, items: { type: Type.STRING } },
            visualDirection: { type: Type.STRING },
            recommendedAspectRatio: { type: Type.STRING },
          },
          required: [
            'headline',
            'primaryCaption',
            'callToAction',
            'hashtags',
            'visualDirection',
            'recommendedAspectRatio',
          ],
        },
      },
    });
    return JSON.parse((response.text ?? '{}').trim());
  }

  if (params.mode === 'logo_concepts') {
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Design 4 distinct brand identity and logo art-direction concepts for:
${params.prompt}
Return JSON with concepts array (each containing name, style, rationale, symbolIdea, paletteHexes array, imageGenerationPrompt).`,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            concepts: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  name: { type: Type.STRING },
                  style: { type: Type.STRING },
                  rationale: { type: Type.STRING },
                  symbolIdea: { type: Type.STRING },
                  paletteHexes: { type: Type.ARRAY, items: { type: Type.STRING } },
                  imageGenerationPrompt: { type: Type.STRING },
                },
                required: ['name', 'style', 'rationale', 'symbolIdea', 'paletteHexes', 'imageGenerationPrompt'],
              },
            },
          },
          required: ['concepts'],
        },
      },
    });
    return JSON.parse((response.text ?? '{}').trim());
  }

  // Marketing Assistant mode
  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `You are the Advrt Verse AI Senior Marketing Strategist. Respond thoroughly to this marketing request:
Business/Context: ${params.businessName || 'Client Brand'}
Request: ${params.prompt}
Return structured JSON with summary, strategyPillars (array of 3-4 objects with title and detail), campaignIdeas (array of 3 strings), adHeadlines (array of 4 strings), emailSubjectLines (array of 3 strings), and sevenDayCalendar (array of 7 objects with day, channel, topic).`,
    config: {
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          summary: { type: Type.STRING },
          strategyPillars: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                detail: { type: Type.STRING },
              },
              required: ['title', 'detail'],
            },
          },
          campaignIdeas: { type: Type.ARRAY, items: { type: Type.STRING } },
          adHeadlines: { type: Type.ARRAY, items: { type: Type.STRING } },
          emailSubjectLines: { type: Type.ARRAY, items: { type: Type.STRING } },
          sevenDayCalendar: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                day: { type: Type.STRING },
                channel: { type: Type.STRING },
                topic: { type: Type.STRING },
              },
              required: ['day', 'channel', 'topic'],
            },
          },
        },
        required: ['summary', 'strategyPillars', 'campaignIdeas', 'adHeadlines', 'emailSubjectLines', 'sevenDayCalendar'],
      },
    },
  });
  return JSON.parse((response.text ?? '{}').trim());
}
