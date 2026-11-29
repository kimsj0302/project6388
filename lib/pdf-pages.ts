import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

function extractDictionaries(text: string): string[] {
  const dicts: string[] = [];
  let i = 0;

  while (i < text.length - 1) {
    if (text[i] === "<" && text[i + 1] === "<") {
      const start = i;
      let depth = 1;
      i += 2;
      let inString = false;
      let parenDepth = 0;

      while (i < text.length && depth > 0) {
        const ch = text[i];

        if (inString) {
          if (ch === "\\") {
            i += 2;
            continue;
          }
          if (ch === "(") {
            parenDepth += 1;
          } else if (ch === ")") {
            parenDepth -= 1;
            if (parenDepth === 0) {
              inString = false;
            }
          }
          i += 1;
          continue;
        }

        if (ch === "(") {
          inString = true;
          parenDepth = 1;
          i += 1;
        } else if (ch === "<" && text[i + 1] === "<") {
          depth += 1;
          i += 2;
        } else if (ch === ">" && text[i + 1] === ">") {
          depth -= 1;
          i += 2;
        } else {
          i += 1;
        }
      }

      if (depth === 0) {
        dicts.push(text.slice(start, i));
      }
    } else {
      i += 1;
    }
  }

  return dicts;
}

function inflateObjStreams(buffer: Buffer, raw: string): string[] {
  const inflated: string[] = [];
  const streamRe = /<<([\s\S]*?)>>\s*stream(?:\r\n|\n|\r)/g;
  let match: RegExpExecArray | null;

  while ((match = streamRe.exec(raw)) !== null) {
    const dict = match[1];
    if (!/\/Type\s*\/ObjStm\b/.test(dict)) {
      continue;
    }

    const start = match.index + match[0].length;
    const directLenMatch = dict.match(/\/Length\s+(\d+)(?!\s+\d+\s+R\b)/);
    let end = directLenMatch
      ? start + Number(directLenMatch[1])
      : raw.indexOf("endstream", start);

    if (end <= start || end > buffer.length) {
      end = raw.indexOf("endstream", start);
    }
    if (end <= start) {
      continue;
    }

    let slice = buffer.subarray(start, end);
    const isFlate =
      /\/Filter\s*\/FlateDecode\b|\/Filter\s*\[\s*\/FlateDecode\b/.test(dict);

    if (isFlate) {
      try {
        slice = zlib.inflateSync(slice);
      } catch {
        // Trim trailing CR/LF before endstream if length was inferred
        let trimmedEnd = slice.length;
        while (
          trimmedEnd > 0 &&
          (slice[trimmedEnd - 1] === 0x0a || slice[trimmedEnd - 1] === 0x0d)
        ) {
          trimmedEnd -= 1;
        }
        try {
          slice = zlib.inflateSync(slice.subarray(0, trimmedEnd));
        } catch {
          continue;
        }
      }
    }

    inflated.push(slice.toString("latin1"));
  }

  return inflated;
}

export function countPdfPagesFromBuffer(buffer: Buffer): number | null {
  const raw = buffer.toString("latin1");
  const sources = [raw, ...inflateObjStreams(buffer, raw)];

  let rootCount: number | null = null;
  let maxPagesCount = 0;

  for (const source of sources) {
    for (const dict of extractDictionaries(source)) {
      if (!/\/Type\s*\/Pages\b/.test(dict)) {
        continue;
      }

      const countMatch = dict.match(/\/Count\s+(\d+)/);
      if (!countMatch) {
        continue;
      }

      const count = Number(countMatch[1]);
      if (count <= 0) {
        continue;
      }

      if (!/\/Parent\b/.test(dict)) {
        rootCount = count;
      }
      if (count > maxPagesCount) {
        maxPagesCount = count;
      }
    }
  }

  if (rootCount !== null) {
    return rootCount;
  }
  if (maxPagesCount > 0) {
    return maxPagesCount;
  }

  const leafMatches = sources.join("\n").match(/\/Type\s*\/Page\b(?!s)/g);
  return leafMatches && leafMatches.length > 0 ? leafMatches.length : null;
}

export function getPublicPdfPageCount(publicUrl: string): number | null {
  const relativePath = publicUrl.replace(/^\/+/, "");
  const publicDir = path.resolve(process.cwd(), "public");
  const filePath = path.resolve(publicDir, relativePath);

  if (!filePath.startsWith(`${publicDir}${path.sep}`)) {
    return null;
  }

  try {
    const buffer = fs.readFileSync(filePath);
    return countPdfPagesFromBuffer(buffer);
  } catch {
    return null;
  }
}
