import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const CATALOG_PATH = path.join(ROOT, 'src', 'data', 'seedCatalog.ts');
const SOURCES_PATH = path.join(ROOT, 'scripts', 'watch-sources.json');
const STATE_PATH = path.join(ROOT, '.github', 'catalog-watch-state.json');
const REPORT_PATH = path.join(ROOT, 'watch-report.md');

function parseCatalogCards(source) {
  const cards = [];
  const constants = {};
  const constMatches = source.matchAll(
    /const\s+(\w+)\s*=\s*\{\s*validFrom:\s*'([^']+)',\s*validTo:\s*'([^']+)'\s*\};/g,
  );
  for (const m of constMatches) {
    constants[m[1]] = { validFrom: m[2], validTo: m[3] };
  }

  const cardBlockRegex = /\{\s*\n\s*id:\s*'([^']+)',\s*\n\s*name:\s*'([^']+)',\s*\n\s*issuer:\s*'([^']+)',([\s\S]*?)(?=\n    \/\/ \d+\.|\n  \],\s*\n\};)/g;
  for (const m of source.matchAll(cardBlockRegex)) {
    const [, id, name, issuer, body] = m;
    const urlMatch = body.match(/officialUrl:\s*'([^']+)'/);
    const validToDates = new Set();

    for (const vm of body.matchAll(/validity:\s*(\w+)/g)) {
      const resolved = constants[vm[1]];
      if (resolved?.validTo) validToDates.add(resolved.validTo);
    }
    for (const vm of body.matchAll(/validTo:\s*'(\d{4}-\d{2}-\d{2})'/g)) {
      validToDates.add(vm[1]);
    }

    cards.push({
      id,
      name,
      issuer,
      officialUrl: urlMatch?.[1] ?? null,
      validToDates: [...validToDates].sort(),
    });
  }
  return cards;
}

function normalizeHtmlText(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractCardKeywords(text) {
  const matches = text.match(/[\u4e00-\u9fa5A-Za-z0-9@+]{2,16}(?:聯名卡|信用卡|現金回饋卡|御璽卡|無限卡|世界卡|鈦金卡|金融卡)/g);
  return [...new Set(matches ?? [])].slice(0, 60).sort();
}

async function fetchPage(url) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (compatible; WhichCardCatalogWatcher/1.0; +https://github.com/BryantMCCheng/WhichCard)',
        Accept: 'text/html,application/xhtml+xml',
        'Accept-Language': 'zh-TW,zh;q=0.9,en;q=0.8',
      },
    });
    if (!response.ok) {
      return { ok: false, error: `HTTP ${response.status}` };
    }
    const html = await response.text();
    const text = normalizeHtmlText(html);
    if (text.length < 100) {
      return { ok: false, error: '頁面內容過短（可能為純 JS 渲染或防爬蟲頁）' };
    }
    const hash = crypto.createHash('sha256').update(text).digest('hex').slice(0, 16);
    const keywords = extractCardKeywords(text);
    return { ok: true, hash, length: text.length, keywords };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchWithFallbacks(primaryUrl, fallbackUrls = []) {
  const candidates = [primaryUrl, ...fallbackUrls.filter((u) => u && u !== primaryUrl)];
  const attempts = [];
  for (let i = 0; i < candidates.length; i += 1) {
    const url = candidates[i];
    const result = await fetchPage(url);
    if (result.ok) {
      return {
        ok: true,
        activeUrl: url,
        usedFallback: i > 0,
        primaryError: i > 0 ? attempts[0]?.error : undefined,
        ...result,
      };
    }
    attempts.push({ url, error: result.error });
  }
  return {
    ok: false,
    error: attempts.map((a) => `${a.url} (${a.error})`).join('；'),
  };
}

function loadPreviousState() {
  if (!fs.existsSync(STATE_PATH)) {
    return { lastRunDate: null, sources: {} };
  }
  try {
    return JSON.parse(fs.readFileSync(STATE_PATH, 'utf8'));
  } catch {
    return { lastRunDate: null, sources: {} };
  }
}

function daysBetween(fromIsoDate, toIsoDate) {
  const ms = Date.parse(`${toIsoDate}T00:00:00Z`) - Date.parse(`${fromIsoDate}T00:00:00Z`);
  return Math.round(ms / 86400000);
}

async function main() {
  const catalogSource = fs.readFileSync(CATALOG_PATH, 'utf8');
  const sourcesConfig = JSON.parse(fs.readFileSync(SOURCES_PATH, 'utf8'));
  const cards = parseCatalogCards(catalogSource);
  const today = new Date().toISOString().slice(0, 10);
  const prevState = loadPreviousState();
  const isInitialBaseline = !prevState.lastRunDate;

  const warningDays = sourcesConfig.expiryWarningDays ?? 14;
  const expiringCards = [];
  const expiredCards = [];

  for (const card of cards) {
    for (const validTo of card.validToDates) {
      const remaining = daysBetween(today, validTo);
      if (remaining < 0) {
        expiredCards.push({ ...card, validTo, remaining });
      } else if (remaining <= warningDays) {
        expiringCards.push({ ...card, validTo, remaining });
      }
    }
  }

  // Deduplicate URLs to monitor across both bank overviews and card officialUrls.
  const urlMeta = new Map();
  const issuerFallbacks = new Map();
  for (const src of sourcesConfig.bankOverviewSources) {
    const fallbacks = Array.isArray(src.fallbackUrls) ? src.fallbackUrls : [];
    if (fallbacks.length > 0) {
      issuerFallbacks.set(src.issuer, fallbacks);
    }
    urlMeta.set(src.url, {
      url: src.url,
      issuer: src.issuer,
      isOverview: true,
      fallbackUrls: fallbacks,
      cardNames: [],
    });
  }
  for (const card of cards) {
    if (!card.officialUrl) continue;
    const existing = urlMeta.get(card.officialUrl) ?? {
      url: card.officialUrl,
      issuer: card.issuer,
      isOverview: false,
      fallbackUrls: issuerFallbacks.get(card.issuer) ?? [],
      cardNames: [],
    };
    existing.cardNames.push(card.name);
    urlMeta.set(card.officialUrl, existing);
  }

  const nextSources = { ...prevState.sources };
  const changedPages = [];
  const candidateNewCards = [];
  const fallbackSources = [];
  const fetchFailures = [];

  for (const meta of urlMeta.values()) {
    const result = await fetchWithFallbacks(meta.url, meta.fallbackUrls);
    if (!result.ok) {
      fetchFailures.push({ ...meta, error: result.error });
      continue;
    }

    if (result.usedFallback) {
      fallbackSources.push({
        issuer: meta.issuer,
        primaryUrl: meta.url,
        activeUrl: result.activeUrl,
        primaryError: result.primaryError,
      });
    }

    const prev = prevState.sources[meta.url];
    const comparable = prev && prev.activeUrl === result.activeUrl;
    nextSources[meta.url] = {
      hash: result.hash,
      length: result.length,
      keywords: result.keywords,
      activeUrl: result.activeUrl,
      usedFallback: result.usedFallback,
      checkedAt: today,
    };

    if (!isInitialBaseline && comparable && prev.hash !== result.hash) {
      const prevKeywords = new Set(prev.keywords ?? []);
      const addedKeywords = result.keywords.filter((kw) => !prevKeywords.has(kw));
      changedPages.push({
        ...meta,
        activeUrl: result.activeUrl,
        usedFallback: result.usedFallback,
        prevHash: prev.hash,
        newHash: result.hash,
        addedKeywords,
      });
      if (meta.isOverview && addedKeywords.length > 0) {
        for (const kw of addedKeywords) {
          candidateNewCards.push({
            issuer: meta.issuer,
            keyword: kw,
            url: result.activeUrl,
          });
        }
      }
    }
  }

  const nextState = {
    lastRunDate: today,
    cardCount: cards.length,
    sources: nextSources,
  };
  fs.mkdirSync(path.dirname(STATE_PATH), { recursive: true });
  fs.writeFileSync(STATE_PATH, `${JSON.stringify(nextState, null, 2)}\n`, 'utf8');

  const lines = [
    `# WhichCard 每日權益監控報告（${today}）`,
    '',
    `- 目前收錄卡片數：**${cards.length} 張**`,
    `- 監控來源數：**${urlMeta.size} 個網址**（成功：**${urlMeta.size - fetchFailures.length}**／備援生效：**${fallbackSources.length}**／失敗：**${fetchFailures.length}**）`,
    `- 狀態：**${isInitialBaseline ? '已建立基準快照（Baseline）' : '已完成每日比對'}**`,
    '',
  ];

  if (expiredCards.length > 0) {
    lines.push('## 已逾期規則警示');
    for (const c of expiredCards) {
      lines.push(`- **${c.name}**（${c.issuer}）：效期已於 \`${c.validTo}\` 結束（逾期 ${Math.abs(c.remaining)} 天）`);
    }
    lines.push('');
  }

  if (expiringCards.length > 0) {
    lines.push(`## 即將到期規則（${warningDays} 天內）`);
    for (const c of expiringCards) {
      lines.push(`- **${c.name}**（${c.issuer}）：將於 \`${c.validTo}\` 到期（剩餘 ${c.remaining} 天）`);
    }
    lines.push('');
  }

  if (changedPages.length > 0) {
    lines.push('## 偵測到內容異動的官方／備援頁面');
    for (const p of changedPages) {
      const targetLabel = p.cardNames.length > 0 ? p.cardNames.join('、') : `${p.issuer} 信用卡總覽`;
      const sourceNote = p.usedFallback ? '（備援來源）' : '';
      lines.push(`- **${targetLabel}**${sourceNote}：${p.activeUrl}（雜湊 \`${p.prevHash}\` → \`${p.newHash}\`）`);
      if (p.addedKeywords.length > 0) {
        lines.push(`  - 新增關鍵字：${p.addedKeywords.slice(0, 10).join('、')}`);
      }
    }
    lines.push('');
  }

  if (candidateNewCards.length > 0) {
    lines.push('## 疑似新卡候選關鍵字');
    for (const item of candidateNewCards.slice(0, 20)) {
      lines.push(`- **${item.issuer}**：\`${item.keyword}\`（${item.url}）`);
    }
    lines.push('');
  }

  if (fallbackSources.length > 0) {
    lines.push('## 已自動切換至備援來源');
    for (const fb of fallbackSources) {
      lines.push(`- **${fb.issuer}**：主網址無法抓取（${fb.primaryError}），已改用備援 ${fb.activeUrl}`);
    }
    lines.push('');
  }

  if (fetchFailures.length > 0) {
    lines.push('## 無法直接抓取之來源（主備援皆失敗）');
    for (const f of fetchFailures) {
      lines.push(`- ${f.issuer}：${f.error}`);
    }
    lines.push('');
  }

  lines.push('---');
  lines.push('> 依 [ADR-0006](docs/adr/0006-semi-automated-catalog-watcher.md)，本監控僅回報異動與到期提醒，不自動覆寫卡片規則；確認最新銀行公告後更新 `src/data/seedCatalog.ts` 並提升 `CATALOG_VERSION` 即可自動部署上線。');

  const report = `${lines.join('\n')}\n`;
  fs.writeFileSync(REPORT_PATH, report, 'utf8');

  const hasAlerts =
    expiredCards.length > 0 ||
    expiringCards.length > 0 ||
    changedPages.length > 0 ||
    candidateNewCards.length > 0;

  if (process.env.GITHUB_OUTPUT) {
    fs.appendFileSync(process.env.GITHUB_OUTPUT, `has_alerts=${hasAlerts}\n`);
    fs.appendFileSync(process.env.GITHUB_OUTPUT, `is_baseline=${isInitialBaseline}\n`);
    fs.appendFileSync(process.env.GITHUB_OUTPUT, `report_date=${today}\n`);
  }

  console.log(report);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
