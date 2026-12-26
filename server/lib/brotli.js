const { brotliCompress, constants } = require('node:zlib');

const MIN_BYTES = 512;
const COMPRESSIBLE = /^(?:text\/|application\/(?:json|[^;]+\+json|javascript|xml|x-javascript|wasm|svg\+xml))/i;

function acceptsBrotli(header = '') {
  let wildcard;
  for (const entry of String(header).split(',')) {
    const [rawName, ...params] = entry.trim().toLowerCase().split(';');
    const name = rawName.trim();
    const qParam = params.map(p => p.trim()).find(p => p.startsWith('q='));
    const quality = qParam ? Number(qParam.slice(2)) : 1;
    const validQuality = Number.isFinite(quality) && quality > 0 && quality <= 1;
    if (name === 'br') return validQuality;
    if (name === '*') wildcard = validQuality;
  }
  return Boolean(wildcard);
}

function addVary(res, value) {
  const current = String(res.getHeader('Vary') || '');
  if (current.split(',').some(part => part.trim().toLowerCase() === value.toLowerCase())) return;
  res.setHeader('Vary', current ? `${current}, ${value}` : value);
}

function brotli(req, res, next) {
  addVary(res, 'Accept-Encoding');
  const originalEnd = res.end;
  let finished = false;

  res.end = function endWithBrotli(chunk, encoding, callback) {
    let body = chunk;
    let bodyEncoding = encoding;
    let done = callback;
    if (typeof bodyEncoding === 'function') {
      done = bodyEncoding;
      bodyEncoding = undefined;
    }
    if (typeof done !== 'function' && typeof arguments[2] === 'function') done = arguments[2];

    const contentType = String(res.getHeader('Content-Type') || '');
    const cacheControl = String(res.getHeader('Cache-Control') || '');
    const canCompress = !finished && body != null && req.method !== 'HEAD' &&
      res.statusCode !== 204 && res.statusCode !== 304 && !res.getHeader('Content-Encoding') &&
      !res.hasHeader('Content-Range') && !/no-transform/i.test(cacheControl) &&
      COMPRESSIBLE.test(contentType) && acceptsBrotli(req.headers['accept-encoding']);
    if (!canCompress) return originalEnd.call(this, body, bodyEncoding, done);

    const input = Buffer.isBuffer(body) ? body : Buffer.from(String(body), bodyEncoding || 'utf8');
    if (input.length < MIN_BYTES) return originalEnd.call(this, body, bodyEncoding, done);

    finished = true;
    brotliCompress(input, {
      params: { [constants.BROTLI_PARAM_QUALITY]: 4 }
    }, (error, output) => {
      if (error) return originalEnd.call(res, body, bodyEncoding, done);
      res.removeHeader('Content-Length');
      res.removeHeader('Content-MD5');
      res.removeHeader('ETag');
      res.setHeader('Content-Encoding', 'br');
      originalEnd.call(res, output, done);
    });
    return this;
  };
  next();
}

module.exports = { brotli, acceptsBrotli };
