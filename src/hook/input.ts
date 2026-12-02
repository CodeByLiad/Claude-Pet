// Reads a stream as UTF-8 text with a size cap. Calls done once: the text, or null on error or overflow.
export function readInput(
  stream: NodeJS.ReadableStream,
  maxBytes: number,
  done: (raw: string | null) => void,
): void {
  let raw = '';
  let size = 0;
  let finished = false;
  const finish = (v: string | null) => { if (!finished) { finished = true; done(v); } };
  stream.setEncoding('utf8');
  stream.on('data', (chunk: string) => {
    if (finished) return;
    size += Buffer.byteLength(chunk);
    if (size > maxBytes) { raw = ''; finish(null); return; }
    raw += chunk;
  });
  stream.on('end', () => finish(raw));
  stream.on('error', () => finish(null));
}
