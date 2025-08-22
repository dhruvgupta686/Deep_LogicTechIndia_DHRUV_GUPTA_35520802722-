const http = require('http');
const https = require('https');

const PORT = process.env.PORT || 3000;
const TIME_URL = 'https://time.com/';

function decodeEntities(str) {
  const map = {
    '&amp;': '&',
    '&lt;': '<',
    '&gt;': '>',
    '&quot;': '"',
    '&#39;': "'",
    '&#8217;': '’',
    '&#8220;': '“',
    '&#8221;': '”',
    '&#8211;': '–',
    '&#8212;': '—',
    '&#8230;': '…',
  };
  return str.replace(/&(?:amp|lt|gt|quot|#39|#8217|#8220|#8221|#8211|#8212|#8230);/g, m => map[m] || m);
}

function cleanText(html) {
  return decodeEntities(
    html
      .replace(/<[^>]*>/g, ' ')      
      .replace(/\s+/g, ' ')           
      .trim()
  );
}

function extractStories(html, max = 6) {
  const results = [];
  const seen = new Set();

  let work = html;
  const marker = /Latest\s*Stories/i;
  const m = html.match(marker);
  if (m) {
    const idx = m.index || 0;
    work = html.slice(idx, idx + 100000);
  }


  const re = /<a[^>]+href="(https?:\/\/time\.com\/\d{4,}[^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;

  let match;
  while ((match = re.exec(work)) && results.length < max * 3) { 
    const link = match[1];
    const title = cleanText(match[2]);

    if (!title) continue;
    const lower = title.toLowerCase();
    if (
      lower === 'read more' ||
      lower === 'watch' ||
      lower === 'listen' ||
      lower === 'play' ||
      lower === 'subscribe'
    ) continue;

    if (seen.has(link)) continue;
    seen.add(link);

    results.push({ title, link });
    if (results.length >= max) break;
  }

  if (results.length < max) {
    const reAll = /<a[^>]+href="(https?:\/\/time\.com\/\d{4,}[^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
    let matchAll;
    while ((matchAll = reAll.exec(html)) && results.length < max) {
      const link = matchAll[1];
      const title = cleanText(matchAll[2]);
      if (!title) continue;
      const lower = title.toLowerCase();
      if (
        lower === 'read more' ||
        lower === 'watch' ||
        lower === 'listen' ||
        lower === 'play' ||
        lower === 'subscribe'
      ) continue;
      if (seen.has(link)) continue;
      seen.add(link);
      results.push({ title, link });
    }
  }

  return results.slice(0, max);
}

function fetchTimeHomepage() {
  return new Promise((resolve, reject) => {
    https.get(TIME_URL, res => {
      if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        https.get(res.headers.location, r2 => {
          collect(r2, resolve, reject);
        }).on('error', reject);
      } else {
        collect(res, resolve, reject);
      }
    }).on('error', reject);
  });

  function collect(stream, resolve, reject) {
    let data = '';
    stream.setEncoding('utf8');
    stream.on('data', chunk => (data += chunk));
    stream.on('end', () => resolve(data));
    stream.on('error', reject);
  }
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'GET' && req.url.split('?')[0] === '/getTimeStories') {
    try {
      const html = await fetchTimeHomepage();

      const normalized = html
        .replace(/[\r\n\t]+/g, ' ')
        .replace(/\s{2,}/g, ' ');

      let stories = extractStories(normalized, 6);

      stories = stories
        .filter(s => s.title && s.link)
        .slice(0, 6);

      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(stories, null, 2));
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: 'Failed to fetch or parse TIME homepage', details: String(err) }));
    }
  } else {
    res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: 'Not Found' }));
  }
});

server.listen(PORT, () => {
  console.log(`Server listening on http://localhost:${PORT}/getTimeStories`);
});
