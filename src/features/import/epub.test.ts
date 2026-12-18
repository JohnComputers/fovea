// @vitest-environment jsdom
import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { parseEpub } from "./epub";

const filler = (n: number, tag: string): string => Array.from({ length: n }, (_, i) => `${tag}${i}`).join(" ");
const xhtml = (body: string): string =>
  `<?xml version="1.0"?><html xmlns="http://www.w3.org/1999/xhtml"><head><title>t</title><style>p{}</style></head><body>${body}</body></html>`;
const CONTAINER = `<?xml version="1.0"?><container xmlns="urn:oasis:names:tc:opendocument:xmlns:container" version="1.0"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`;

function build(extra: Record<string, string | Uint8Array>): Blob {
  const files: Record<string, Uint8Array> = { mimetype: strToU8("application/epub+zip") };
  for (const [name, value] of Object.entries(extra)) files[name] = typeof value === "string" ? strToU8(value) : value;
  return new Blob([zipSync(files) as BlobPart]);
}

const chapterFile = (n: number): string =>
  xhtml(`<h1>${["", "One", "Two", "Three"][n]}</h1><p>First ${filler(5, `c${n}p`)}</p><div>Div text ${n}<script>bad()</script></div><ul><li>Item ${n}</li></ul>`);

const COVER_BYTES = new Uint8Array([137, 80, 78, 71]);

describe("parseEpub", () => {
  it("refuses an archive that claims to unpack past the size limit, before inflating it", async () => {
    // Stored entries, because fflate itself rejects deflated ones that claim over 1032x their packed size.
    const bytes = zipSync({ mimetype: [strToU8("application/epub+zip"), { level: 0 }], "META-INF/container.xml": [strToU8(CONTAINER), { level: 0 }] });
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    // Claim 2 GB per entry in the central directory, as a zip bomb does.
    for (let i = 0; i + 28 <= bytes.length; i++) if (view.getUint32(i, true) === 0x02014b50) view.setUint32(i + 24, 0x7fffffff, true);
    await expect(parseEpub(new Blob([bytes]))).rejects.toMatchObject({ code: "invalid-file", message: expect.stringContaining("more than 300 MB") });
  });

  it("reads an EPUB3 with nav, three chapters and a cover", async () => {
    const opf = `<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
      <dc:title>Test Book</dc:title><dc:creator>Ann A</dc:creator><dc:creator>Bob B</dc:creator><dc:language>en-GB</dc:language>
      <dc:publisher>Pub</dc:publisher><dc:date>2001-02-03T00:00:00Z</dc:date><dc:identifier>urn:isbn:0-306-40615-2</dc:identifier>
      <dc:description>&lt;p&gt;A &lt;b&gt;fine&lt;/b&gt; book&lt;/p&gt;</dc:description></metadata>
      <manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
      <item id="cov" href="images/cover.png" media-type="image/png" properties="cover-image"/>
      <item id="c1" href="text/c%201.xhtml" media-type="application/xhtml+xml"/>
      <item id="c2" href="text/c2.xhtml" media-type="application/xhtml+xml"/>
      <item id="c2b" href="text/c2b.xhtml" media-type="application/xhtml+xml"/>
      <item id="c3" href="text/c3.xhtml" media-type="application/xhtml+xml"/></manifest>
      <spine><itemref idref="nav" linear="no"/><itemref idref="c1"/><itemref idref="c2"/><itemref idref="c2b"/><itemref idref="c3"/></spine></package>`;
    const nav = xhtml(`<nav xmlns:epub="http://www.idpf.org/2007/ops" epub:type="toc"><ol><li><a href="text/c%201.xhtml">One</a></li><li><a href="text/c2.xhtml">Two</a></li><li><a href="text/c3.xhtml#x">Three</a></li></ol></nav>`);
    const book = await parseEpub(
      build({
        "META-INF/container.xml": CONTAINER,
        "OEBPS/content.opf": opf,
        "OEBPS/nav.xhtml": nav,
        "OEBPS/images/cover.png": COVER_BYTES,
        "OEBPS/text/c 1.xhtml": chapterFile(1),
        "OEBPS/text/c2.xhtml": chapterFile(2),
        "OEBPS/text/c2b.xhtml": xhtml(`<p>Merged ${filler(3, "m")}</p>`),
        "OEBPS/text/c3.xhtml": chapterFile(3),
      }),
    );
    expect(book.metadata).toMatchObject({
      title: "Test Book",
      authors: ["Ann A", "Bob B"],
      language: "en",
      publisher: "Pub",
      publishedDate: "2001-02-03",
      isbn13: "9780306406157",
      description: "A fine book",
    });
    expect(book.chapters.map((c) => c.title)).toEqual(["One", "Two", "Three"]);
    expect(book.chapters[0].paragraphs).toEqual([`First ${filler(5, "c1p")}`, "Div text 1", "Item 1"]);
    expect(book.chapters[1].paragraphs.at(-1)).toBe(`Merged ${filler(3, "m")}`);
    expect(book.cover?.type).toBe("image/png");
    expect(book.cover?.size).toBe(4);
  });

  it("reads an EPUB2 with toc.ncx and falls back to headings for untitled spine items", async () => {
    const opf = `<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="2.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:opf="http://www.idpf.org/2007/opf">
      <dc:title>Old Book</dc:title><meta name="cover" content="img"/></metadata>
      <manifest><item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/><item id="img" href="c.jpg" media-type="image/jpeg"/>
      <item id="a" href="a.html" media-type="application/xhtml+xml"/><item id="b" href="b.html" media-type="application/xhtml+xml"/></manifest>
      <spine toc="ncx"><itemref idref="a"/><itemref idref="b"/></spine></package>`;
    const ncx = `<?xml version="1.0"?><ncx xmlns="http://www.daisy.org/z3986/2005/ncx/"><navMap>
      <navPoint id="1"><navLabel><text>Alpha</text></navLabel><content src="a.html"/></navPoint>
      <navPoint id="2"><navLabel><text>Beta</text></navLabel><content src="b.html"/></navPoint></navMap></ncx>`;
    const book = await parseEpub(
      build({
        "META-INF/container.xml": CONTAINER.replace("OEBPS/", ""),
        "content.opf": opf,
        "toc.ncx": ncx,
        "c.jpg": COVER_BYTES,
        "a.html": xhtml(`<h2>Alpha</h2><p>${filler(20, "a")}</p>`),
        "b.html": xhtml(`<p>${filler(20, "b")}</p>`),
      }),
    );
    expect(book.chapters.map((c) => c.title)).toEqual(["Alpha", "Beta"]);
    expect(book.chapters[0].paragraphs).toEqual([filler(20, "a")]);
    expect(book.cover?.type).toBe("image/jpeg");
  });

  it("rejects DRM-protected books", async () => {
    const enc = `<?xml version="1.0"?><encryption xmlns="urn:oasis:names:tc:opendocument:xmlns:container" xmlns:enc="http://www.w3.org/2001/04/xmlenc#"><enc:EncryptedData><enc:EncryptionMethod Algorithm="http://www.w3.org/2001/04/xmlenc#aes128-cbc"/></enc:EncryptedData></encryption>`;
    await expect(parseEpub(build({ "META-INF/container.xml": CONTAINER, "META-INF/encryption.xml": enc }))).rejects.toMatchObject({ code: "drm" });
    await expect(parseEpub(build({ "META-INF/rights.xml": "<rights/>" }))).rejects.toMatchObject({ code: "drm" });
  });

  it("allows font obfuscation, but then reports a missing container", async () => {
    const enc = `<encryption xmlns="urn:oasis:names:tc:opendocument:xmlns:container" xmlns:enc="http://www.w3.org/2001/04/xmlenc#"><enc:EncryptedData><enc:EncryptionMethod Algorithm="http://www.idpf.org/2008/embedding"/></enc:EncryptedData></encryption>`;
    await expect(parseEpub(build({ "META-INF/encryption.xml": enc }))).rejects.toMatchObject({ code: "invalid-file" });
  });

  it("rejects files that are not zips", async () => {
    await expect(parseEpub(new Blob(["definitely not a zip"]))).rejects.toMatchObject({ code: "invalid-file" });
    await expect(parseEpub(new Blob([new Uint8Array([0x50, 0x4b, 1, 2, 3, 4, 5])]))).rejects.toMatchObject({ code: "invalid-file" });
  });

  it("honours an aborted signal", async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(parseEpub(new Blob(["x"]), { signal: controller.signal })).rejects.toMatchObject({ code: "aborted" });
  });
});
