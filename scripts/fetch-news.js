const Parser = require('rss-parser');
const fs = require('fs');
const path = require('path');

const feeds = [
  { category: '港聞',     url: 'https://rthk.hk/rthk/news/rss/c_expressnews_clocal.xml' },
  { category: '財經',     url: 'https://rthk.hk/rthk/news/rss/c_expressnews_cfinance.xml' },
  { category: '國際',     url: 'https://rthk.hk/rthk/news/rss/c_expressnews_cinternational.xml' },
  { category: '政府公報', url: 'https://www.info.gov.hk/gia/rss/general_zh.xml' }
];

const parser = new Parser({
  timeout: 15000,
  headers: {
    'User-Agent': 'Mozilla/5.0 (compatible; NewsFetcher/1.0)'
  }
});

function cleanSummary(raw) {
  if (!raw) return '';
  let s = String(raw)
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim();
  if (s.length > 180) s = s.substring(0, 180) + '…';
  return s;
}

async function main() {
  const allItems = [];
  const seenTitles = new Set();

  for (const feed of feeds) {
    try {
      console.log(`Fetching ${feed.category}: ${feed.url}`);
      const parsed = await parser.parseURL(feed.url);
      const items = parsed.items || [];

      let kept = 0;
      for (const item of items) {
        if (kept >= 4) break;
        const title = (item.title || '').trim();
        const link = (item.link || '').trim();
        if (!title || !link) continue;
        if (seenTitles.has(title)) continue;

        const rawDesc = item.contentSnippet || item.content || item.summary || item.description || '';
        const summary = cleanSummary(rawDesc);

        seenTitles.add(title);
        allItems.push({
          category: feed.category,
          title: title,
          link: link,
          summary: summary
        });
        kept++;
      }
      console.log(`  → ${items.length} items, kept ${kept}`);
    } catch (err) {
      console.error(`  → Failed for ${feed.category}: ${err.message}`);
    }
  }

  const outDir = path.join(__dirname, '..', 'docs');
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, 'news.json');

  const output = {
    updatedAt: new Date().toISOString(),
    items: allItems
  };

  fs.writeFileSync(outPath, JSON.stringify(output, null, 2));
  console.log(`Wrote ${allItems.length} items to ${outPath}`);
}

main()
  .then(() => process.exit(0))
  .catch(err => {
    console.error('Fatal:', err);
    process.exit(1);
  });
