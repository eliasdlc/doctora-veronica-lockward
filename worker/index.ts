// Worker entry for doctoralockward.do.
// Static assets answer every request except /videos/* (see run_worker_first in
// wrangler.jsonc). Workers static assets ignore the Range header, and Safari on
// iOS refuses to play a <video> whose server does not answer byte ranges with
// 206, so this entry slices the asset for those requests. The only video is
// about 15 MB, well under the Worker memory limit, so it is buffered whole.

interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
}

type ByteRange = { start: number; end: number };

export function parseRange(header: string, size: number): ByteRange | null {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match) return null;
  const [, rawStart, rawEnd] = match;
  if (rawStart === "" && rawEnd === "") return null;
  if (rawStart === "") {
    // Suffix range: the last N bytes.
    const length = Math.min(Number(rawEnd), size);
    if (length === 0) return null;
    return { start: size - length, end: size - 1 };
  }
  const start = Number(rawStart);
  const end = rawEnd === "" ? size - 1 : Math.min(Number(rawEnd), size - 1);
  if (start > end || start >= size) return null;
  return { start, end };
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const asset = await env.ASSETS.fetch(request);
    const rangeHeader = request.headers.get("Range");

    if (asset.status !== 200 || !rangeHeader) {
      const headers = new Headers(asset.headers);
      if (asset.status === 200) headers.set("Accept-Ranges", "bytes");
      return new Response(asset.body, { status: asset.status, headers });
    }

    const bytes = await asset.arrayBuffer();
    const size = bytes.byteLength;
    const range = parseRange(rangeHeader, size);
    if (!range) {
      return new Response(null, {
        status: 416,
        headers: { "Content-Range": `bytes */${size}`, "Accept-Ranges": "bytes" },
      });
    }

    const headers = new Headers(asset.headers);
    headers.delete("Content-Encoding");
    headers.set("Accept-Ranges", "bytes");
    headers.set("Content-Range", `bytes ${range.start}-${range.end}/${size}`);
    headers.set("Content-Length", String(range.end - range.start + 1));
    const body =
      request.method === "HEAD" ? null : bytes.slice(range.start, range.end + 1);
    return new Response(body, { status: 206, headers });
  },
};
