const DEFAULT_LIMIT = 100;
const MAX_LIMIT = 500;

function getPage(req) {
  const rawLimit = req.query?.limit;
  const rawOffset = req.query?.offset;
  const requestedLimit = Number(rawLimit);
  const requestedOffset = Number(rawOffset);
  const limit = rawLimit !== undefined && Number.isSafeInteger(requestedLimit) && requestedLimit > 0
    ? Math.min(requestedLimit, MAX_LIMIT)
    : DEFAULT_LIMIT;
  const offset = rawOffset !== undefined && Number.isSafeInteger(requestedOffset) && requestedOffset >= 0
    ? requestedOffset
    : 0;
  return { limit, offset };
}

function pageMeta(total, page, hasMore) {
  const more = hasMore ?? (Number.isSafeInteger(total) ? page.offset + page.limit < total : false);
  return {
    total: Number.isSafeInteger(total) && total >= 0 ? total : null,
    limit: page.limit,
    offset: page.offset,
    hasMore: more,
    nextOffset: more ? page.offset + page.limit : null
  };
}

function pageArray(items, page) {
  const source = Array.isArray(items) ? items : [];
  const data = source.slice(page.offset, page.offset + page.limit);
  return {
    data,
    pagination: pageMeta(source.length, page, page.offset + data.length < source.length)
  };
}

function remoteTotal(response) {
  const range = response?.headers?.get('content-range') || '';
  const match = range.match(/\/(\d+)$/);
  return match ? Number(match[1]) : null;
}

function remotePageMeta(response, data, page) {
  const total = remoteTotal(response);
  return pageMeta(total, page, total === null ? data.length === page.limit : page.offset + data.length < total);
}

module.exports = { DEFAULT_LIMIT, MAX_LIMIT, getPage, pageArray, pageMeta, remotePageMeta };
