function spans(text, pattern) {
  return [...text.matchAll(pattern)].map(match => ({
    start: match.index,
    end: match.index + match[0].length,
  }));
}

function overlaps(start, end, ranges) {
  return ranges.some(range => start < range.end && end > range.start);
}

function ignoredSpans(text) {
  return [
    ...spans(text, /(?<!\d)(?:19|20)\d{2}(?!\d)/gu),
    ...spans(text, /(?<!\d)\d{1,2}:\d{2}(?!\d)/gu),
    ...spans(text, /(?<!\d)\d{1,2}[./]\d{1,2}(?:[./]\d{2,4})?(?!\d)/gu),
    ...spans(
      text,
      /(?<!\d)\d{1,2}\s*(?:числа|тис(?:яч)?|тыс(?:яч)?|km|км|hodin|часов)(?!\p{L})/giu,
    ),
  ];
}

function candidates(text, ignored) {
  return [...text.matchAll(/(?<!\d)(1[2-9]|2[0-6])(?!\d)/gu)]
    .map(match => ({
      value: Number(match[1]),
      start: match.index,
      end: match.index + match[1].length,
    }))
    .filter(item => !overlaps(item.start, item.end, ignored));
}

function quotedValues(message, quote, ignored) {
  if (!quote) return [];

  const values = [];
  let from = 0;

  while (from < message.length) {
    const quoteStart = message.indexOf(quote, from);
    if (quoteStart === -1) break;

    for (const item of candidates(quote, [])) {
      if (!overlaps(
        quoteStart + item.start,
        quoteStart + item.end,
        ignored,
      )) {
        values.push(item.value);
      }
    }

    from = quoteStart + 1;
  }

  return values;
}

export function inspectRimDiameter(message, sourceQuote) {
  const text = String(message ?? "");
  const ignored = ignoredSpans(text);
  const strong = new Set();

  const addStrong = pattern => {
    for (const match of text.matchAll(pattern)) {
      const number = match[1];
      const start = match.index + match[0].indexOf(number);

      if (!overlaps(start, start + number.length, ignored)) {
        strong.add(Number(number));
      }
    }
  };

  addStrong(/(?<![\p{L}\d])R\s*(1[2-9]|2[0-6])(?!\d)/giu);
  addStrong(
    /(?<!\d)(1[2-9]|2[0-6])\s*(?:″|”|"|palců|palce|palcový|palcové)(?!\p{L})/giu,
  );
  addStrong(
    /(?:ráfk\p{L}*|disk\p{L}*|диск\p{L}*|průměr|prumer|диаметр)\s*(?:o\s*)?(1[2-9]|2[0-6])(?!\d)/giu,
  );
  addStrong(
    /(?<!\d)(1[2-9]|2[0-6])\s*(?:ráfk\p{L}*|disk\p{L}*|диск\p{L}*)/giu,
  );

  if (strong.size > 1) return { status: "ambiguous" };
  if (strong.size === 1) {
    return { status: "verified", value: [...strong][0] };
  }

  const possible = new Set(candidates(text, ignored).map(item => item.value));

  // «Škoda Octavia 2018, přezout, 17» и «катки 17».
  // Цитата модели здесь не обязательна.
  if (possible.size === 1) {
    return { status: "verified", value: [...possible][0] };
  }

  if (possible.size > 1) {
    const quoted = new Set(quotedValues(text, sourceQuote, ignored));

    if (quoted.size === 1 && possible.has([...quoted][0])) {
      return { status: "verified", value: [...quoted][0] };
    }

    return { status: "ambiguous" };
  }

  // Например, размер написан словами: «семнадцатые».
  return { status: "none" };
}