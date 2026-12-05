import dns from 'dns/promises';
import net from 'net';
import { Type } from '@google/genai';
import { getAiClient } from './ai.ts';

function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    if (
      lower === '::1' ||
      lower === '::' ||
      lower.startsWith('fc') ||
      lower.startsWith('fd') ||
      lower.startsWith('fe80') ||
      lower.startsWith('::ffff:127.') ||
      lower.startsWith('::ffff:10.') ||
      lower.startsWith('::ffff:192.168.') ||
      lower.startsWith('::ffff:169.254.')
    ) {
      return true;
    }
    return false;
  }
  return true;
}

export async function validateSafePublicUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('Please enter a valid full URL starting with https:// or http://');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only HTTP and HTTPS public website URLs are supported.');
  }
  const hostname = parsed.hostname.toLowerCase();
  if (
    !hostname ||
    hostname === 'localhost' ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal')
  ) {
    throw new Error('Private or localhost URLs cannot be audited.');
  }
  if (net.isIP(hostname) && isPrivateIp(hostname)) {
    throw new Error('Private IP addresses cannot be audited.');
  }

  const resolved = await dns.lookup(hostname, { all: true });
  if (!resolved || resolved.length === 0) {
    throw new Error(`Could not resolve DNS host for ${hostname}.`);
  }
  for (const addr of resolved) {
    if (isPrivateIp(addr.address)) {
      throw new Error('Target hostname resolves to a restricted private network range.');
    }
  }
  return parsed;
}

export interface LiveSeoAuditResult {
  auditedUrl: string;
  finalUrl: string;
  statusCode: number;
  responseTimeMs: number;
  isHttps: boolean;
  htmlBytes: number;
  title: string;
  titleLength: number;
  metaDescription: string;
  metaDescriptionLength: number;
  canonicalUrl: string;
  metaRobots: string;
  viewportPresent: boolean;
  h1Count: number;
  h1Texts: string[];
  h2Count: number;
  totalImages: number;
  imagesWithoutAlt: number;
  openGraphTags: number;
  twitterCardPresent: boolean;
  jsonLdCount: number;
  internalLinksCount: number;
  externalLinksCount: number;
  measuredScore: number;
  checks: Array<{
    name: string;
    status: 'pass' | 'warning' | 'fail';
    detail: string;
  }>;
  aiRecommendations?: {
    summary: string;
    priorityFixes: string[];
    improvedTitle: string;
    improvedMetaDescription: string;
  };
}

function matchTagAttr(tag: string, attr: string): string {
  const re = new RegExp(`${attr}\\s*=\\s*["']([^"']*)["']`, 'i');
  const m = tag.match(re);
  return m ? m[1].trim() : '';
}

export async function runLiveTechnicalSeoAudit(
  rawUrl: string,
  includeAiAdvice = true
): Promise<LiveSeoAuditResult> {
  let currentUrl = (await validateSafePublicUrl(rawUrl)).toString();
  const startedAt = Date.now();

  let response: globalThis.Response | null = null;
  for (let hop = 0; hop < 3; hop++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);
    try {
      const res = await fetch(currentUrl, {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': 'AdvrtVerseSEOInspector/1.0 (+https://advrtverse.ai)',
          Accept: 'text/html,application/xhtml+xml',
        },
      });
      clearTimeout(timer);
      if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
        const nextResolved = new URL(res.headers.get('location')!, currentUrl).toString();
        currentUrl = (await validateSafePublicUrl(nextResolved)).toString();
        continue;
      }
      response = res;
      break;
    } catch (err) {
      clearTimeout(timer);
      throw new Error(
        `Failed to fetch website: ${err instanceof Error ? err.message : 'network timeout'}`
      );
    }
  }

  if (!response) {
    throw new Error('Too many HTTP redirects while inspecting target URL.');
  }

  const rawText = (await response.text()).slice(0, 1_500_000);
  const responseTimeMs = Date.now() - startedAt;
  const finalParsed = new URL(currentUrl);
  const isHttps = finalParsed.protocol === 'https:';

  const titleMatch = rawText.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? titleMatch[1].replace(/\s+/g, ' ').trim() : '';

  const metaTags = rawText.match(/<meta\b[^>]*>/gi) || [];
  let metaDescription = '';
  let metaRobots = '';
  let viewportPresent = false;
  let openGraphTags = 0;
  let twitterCardPresent = false;

  for (const tag of metaTags) {
    const name = matchTagAttr(tag, 'name').toLowerCase();
    const prop = matchTagAttr(tag, 'property').toLowerCase();
    const content = matchTagAttr(tag, 'content');
    if (name === 'description') metaDescription = content;
    if (name === 'robots') metaRobots = content;
    if (name === 'viewport') viewportPresent = true;
    if (prop.startsWith('og:')) openGraphTags += 1;
    if (name.startsWith('twitter:')) twitterCardPresent = true;
  }

  const linkTags = rawText.match(/<link\b[^>]*>/gi) || [];
  let canonicalUrl = '';
  for (const tag of linkTags) {
    if (matchTagAttr(tag, 'rel').toLowerCase() === 'canonical') {
      canonicalUrl = matchTagAttr(tag, 'href');
    }
  }

  const h1Matches = [...rawText.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)];
  const h1Texts = h1Matches
    .map((m) => m[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .slice(0, 5);
  const h2Count = (rawText.match(/<h2\b[^>]*>/gi) || []).length;

  const imgTags = rawText.match(/<img\b[^>]*>/gi) || [];
  const totalImages = imgTags.length;
  let imagesWithoutAlt = 0;
  for (const img of imgTags) {
    const alt = matchTagAttr(img, 'alt');
    if (!alt) imagesWithoutAlt += 1;
  }

  const jsonLdCount = (rawText.match(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>/gi) || [])
    .length;

  const anchors = rawText.match(/<a\b[^>]*href=["'][^"']+["'][^>]*>/gi) || [];
  let internalLinksCount = 0;
  let externalLinksCount = 0;
  for (const a of anchors) {
    const href = matchTagAttr(a, 'href');
    if (!href || href.startsWith('#') || href.startsWith('javascript:')) continue;
    try {
      const target = new URL(href, finalParsed.origin);
      if (target.hostname === finalParsed.hostname) internalLinksCount += 1;
      else externalLinksCount += 1;
    } catch {
      internalLinksCount += 1;
    }
  }

  const checks: LiveSeoAuditResult['checks'] = [];
  let points = 0;
  const addCheck = (name: string, status: 'pass' | 'warning' | 'fail', detail: string, weight: number) => {
    checks.push({ name, status, detail });
    if (status === 'pass') points += weight;
    else if (status === 'warning') points += Math.round(weight * 0.5);
  };

  addCheck('HTTPS Security', isHttps ? 'pass' : 'fail', isHttps ? 'SSL/HTTPS active' : 'Missing HTTPS protocol', 15);
  addCheck(
    'Response Latency',
    responseTimeMs < 900 ? 'pass' : responseTimeMs < 2200 ? 'warning' : 'fail',
    `Measured server TTFB/fetch: ${responseTimeMs}ms (HTTP ${response.status})`,
    10
  );
  addCheck(
    'Title Tag',
    title.length >= 25 && title.length <= 65
      ? 'pass'
      : title.length > 0
      ? 'warning'
      : 'fail',
    title ? `${title.length} chars: "${title.slice(0, 70)}"` : 'Missing <title> tag',
    15
  );
  addCheck(
    'Meta Description',
    metaDescription.length >= 90 && metaDescription.length <= 165
      ? 'pass'
      : metaDescription.length > 0
      ? 'warning'
      : 'fail',
    metaDescription ? `${metaDescription.length} chars found` : 'Missing meta description',
    15
  );
  addCheck(
    'H1 Heading Structure',
    h1Matches.length === 1 ? 'pass' : h1Matches.length > 1 ? 'warning' : 'fail',
    `${h1Matches.length} H1 tags detected, ${h2Count} H2 subheadings`,
    10
  );
  addCheck(
    'Canonical Tag',
    canonicalUrl ? 'pass' : 'warning',
    canonicalUrl ? `Canonical points to ${canonicalUrl}` : 'No <link rel="canonical"> found',
    10
  );
  addCheck(
    'Mobile Viewport Meta',
    viewportPresent ? 'pass' : 'fail',
    viewportPresent ? 'Responsive viewport configured' : 'Missing viewport meta tag',
    10
  );
  addCheck(
    'Image Alt Text Coverage',
    totalImages === 0 || imagesWithoutAlt === 0 ? 'pass' : imagesWithoutAlt <= 3 ? 'warning' : 'fail',
    `${totalImages - imagesWithoutAlt}/${totalImages} images include alt text`,
    5
  );
  addCheck(
    'OpenGraph & Social Cards',
    openGraphTags >= 3 && twitterCardPresent ? 'pass' : openGraphTags > 0 ? 'warning' : 'fail',
    `${openGraphTags} og:* tags, Twitter Card: ${twitterCardPresent ? 'Yes' : 'No'}`,
    5
  );
  addCheck(
    'Schema.org Structured Data',
    jsonLdCount > 0 ? 'pass' : 'warning',
    jsonLdCount > 0 ? `${jsonLdCount} JSON-LD block(s) found` : 'No JSON-LD structured data detected',
    5
  );

  const result: LiveSeoAuditResult = {
    auditedUrl: rawUrl,
    finalUrl: currentUrl,
    statusCode: response.status,
    responseTimeMs,
    isHttps,
    htmlBytes: Buffer.byteLength(rawText, 'utf8'),
    title,
    titleLength: title.length,
    metaDescription,
    metaDescriptionLength: metaDescription.length,
    canonicalUrl,
    metaRobots,
    viewportPresent,
    h1Count: h1Matches.length,
    h1Texts,
    h2Count,
    totalImages,
    imagesWithoutAlt,
    openGraphTags,
    twitterCardPresent,
    jsonLdCount,
    internalLinksCount,
    externalLinksCount,
    measuredScore: Math.min(100, Math.max(0, points)),
    checks,
  };

  if (includeAiAdvice && process.env.GEMINI_API_KEY) {
    try {
      const ai = getAiClient();
      const resp = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `You are an expert technical SEO engineer. Review ONLY the measured HTML inspection data below (never invent traffic or keyword rank claims):
URL: ${result.finalUrl}
Title (${result.titleLength} chars): ${result.title || 'None'}
Meta Description (${result.metaDescriptionLength} chars): ${result.metaDescription || 'None'}
H1s (${result.h1Count}): ${result.h1Texts.join(' | ') || 'None'}
Canonical: ${result.canonicalUrl || 'Missing'}
OpenGraph tags: ${result.openGraphTags}, JSON-LD: ${result.jsonLdCount}, Images missing alt: ${result.imagesWithoutAlt}/${result.totalImages}.
Return concise JSON with summary, priorityFixes (4 actionable technical fixes), improvedTitle (50-60 chars), and improvedMetaDescription (140-158 chars).`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              summary: { type: Type.STRING },
              priorityFixes: { type: Type.ARRAY, items: { type: Type.STRING } },
              improvedTitle: { type: Type.STRING },
              improvedMetaDescription: { type: Type.STRING },
            },
            required: ['summary', 'priorityFixes', 'improvedTitle', 'improvedMetaDescription'],
          },
        },
      });
      result.aiRecommendations = JSON.parse((resp.text ?? '{}').trim());
    } catch {
      // Measured audit remains valid even if AI advice call fails
    }
  }

  return result;
}

export async function runSeoAiTool(params: {
  tool:
    | 'keywords'
    | 'meta'
    | 'content'
    | 'schema'
    | 'sitemap_robots'
    | 'aso';
  topicOrUrl: string;
  targetMarket?: string;
  language?: string;
  businessName?: string;
  appPlatform?: 'android' | 'ios' | 'both';
}): Promise<Record<string, unknown>> {
  const ai = getAiClient();

  if (params.tool === 'keywords') {
    const res = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Generate an SEO keyword research & content strategy plan (qualitative intent and difficulty tiers — clearly avoid fabricating exact proprietary search volumes) for:
Topic/URL: ${params.topicOrUrl}
Market: ${params.targetMarket || 'Global'}
Language: ${params.language || 'English'}
Return JSON with primaryKeywords (array of {keyword, intent, competitionTier, contentAngle}), longTailKeywords (array of strings), localSeoQueries (array of strings), and questionIdeas (array of strings).`,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            primaryKeywords: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  keyword: { type: Type.STRING },
                  intent: { type: Type.STRING },
                  competitionTier: { type: Type.STRING },
                  contentAngle: { type: Type.STRING },
                },
                required: ['keyword', 'intent', 'competitionTier', 'contentAngle'],
              },
            },
            longTailKeywords: { type: Type.ARRAY, items: { type: Type.STRING } },
            localSeoQueries: { type: Type.ARRAY, items: { type: Type.STRING } },
            questionIdeas: { type: Type.ARRAY, items: { type: Type.STRING } },
          },
          required: ['primaryKeywords', 'longTailKeywords', 'localSeoQueries', 'questionIdeas'],
        },
      },
    });
    return JSON.parse((res.text ?? '{}').trim());
  }

  if (params.tool === 'meta') {
    const res = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Create SEO metadata and social sharing tags for:
Brand: ${params.businessName || 'Brand'}
Page/Topic/URL: ${params.topicOrUrl}
Return JSON with seoTitle, metaDescription, urlSlug, h1Headline, ogTitle, ogDescription, and secondaryHeadings (array of strings).`,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            seoTitle: { type: Type.STRING },
            metaDescription: { type: Type.STRING },
            urlSlug: { type: Type.STRING },
            h1Headline: { type: Type.STRING },
            ogTitle: { type: Type.STRING },
            ogDescription: { type: Type.STRING },
            secondaryHeadings: { type: Type.ARRAY, items: { type: Type.STRING } },
          },
          required: ['seoTitle', 'metaDescription', 'urlSlug', 'h1Headline', 'ogTitle', 'ogDescription', 'secondaryHeadings'],
        },
      },
    });
    return JSON.parse((res.text ?? '{}').trim());
  }

  if (params.tool === 'content') {
    const res = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Write an SEO-optimized landing page / blog outline and opening draft for "${params.topicOrUrl}" (${params.businessName || 'Brand'}).
Return JSON with headline, introParagraph, sectionOutline (array of {heading, keyPoints}), internalLinkSuggestions (array of strings), faqItems (array of {question, answer}), and readabilityNotes.`,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            headline: { type: Type.STRING },
            introParagraph: { type: Type.STRING },
            sectionOutline: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  heading: { type: Type.STRING },
                  keyPoints: { type: Type.STRING },
                },
                required: ['heading', 'keyPoints'],
              },
            },
            internalLinkSuggestions: { type: Type.ARRAY, items: { type: Type.STRING } },
            faqItems: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  question: { type: Type.STRING },
                  answer: { type: Type.STRING },
                },
                required: ['question', 'answer'],
              },
            },
            readabilityNotes: { type: Type.STRING },
          },
          required: ['headline', 'introParagraph', 'sectionOutline', 'internalLinkSuggestions', 'faqItems', 'readabilityNotes'],
        },
      },
    });
    return JSON.parse((res.text ?? '{}').trim());
  }

  if (params.tool === 'schema') {
    const res = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Generate valid Schema.org JSON-LD markup for "${params.topicOrUrl}" (${params.businessName || 'Organization'}). Return JSON with schemaType and jsonLdString (valid pretty-printed JSON-LD string ready for <script type="application/ld+json">).`,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            schemaType: { type: Type.STRING },
            jsonLdString: { type: Type.STRING },
          },
          required: ['schemaType', 'jsonLdString'],
        },
      },
    });
    return JSON.parse((res.text ?? '{}').trim());
  }

  if (params.tool === 'sitemap_robots') {
    const base = /^https?:\/\//i.test(params.topicOrUrl)
      ? params.topicOrUrl.replace(/\/+$/, '')
      : `https://${params.topicOrUrl.replace(/^\/+|\/+$/g, '')}`;
    const today = new Date().toISOString().split('T')[0];
    const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>${base}/</loc>
    <lastmod>${today}</lastmod>
    <changefreq>daily</changefreq>
    <priority>1.0</priority>
  </url>
  <url>
    <loc>${base}/download</loc>
    <lastmod>${today}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>0.8</priority>
  </url>
</urlset>`;
    const robotsTxt = `User-agent: *
Allow: /
Disallow: /admin
Disallow: /api/

Sitemap: ${base}/sitemap.xml`;
    return { sitemapXml, robotsTxt };
  }

  // ASO (App Store Optimization)
  const res = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `Create complete App Store Optimization (ASO) metadata for Google Play and Apple App Store:
App/Topic: ${params.topicOrUrl}
Brand: ${params.businessName || 'Brand'}
Target Language: ${params.language || 'English'}
Return JSON with googlePlayTitle (<=30 chars), googlePlayShortDesc (<=80 chars), googlePlayFullDesc, iosAppName (<=30 chars), iosSubtitle (<=30 chars), iosKeywordField (comma-separated <=100 chars), promotionalText, and screenshotCaptions (array of 5 strings).`,
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          googlePlayTitle: { type: Type.STRING },
          googlePlayShortDesc: { type: Type.STRING },
          googlePlayFullDesc: { type: Type.STRING },
          iosAppName: { type: Type.STRING },
          iosSubtitle: { type: Type.STRING },
          iosKeywordField: { type: Type.STRING },
          promotionalText: { type: Type.STRING },
          screenshotCaptions: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: [
          'googlePlayTitle',
          'googlePlayShortDesc',
          'googlePlayFullDesc',
          'iosAppName',
          'iosSubtitle',
          'iosKeywordField',
          'promotionalText',
          'screenshotCaptions',
        ],
      },
    },
  });
  return JSON.parse((res.text ?? '{}').trim());
}
