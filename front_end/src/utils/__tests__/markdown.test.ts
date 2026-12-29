import {
  isAllowedIframeSrc,
  isSafeInlineStyle,
  replaceEmbedsWithLinks,
  sanitizeHtmlContent,
} from "../markdown";

const ORIGIN = "https://www.metaculus.com";

describe("replaceEmbedsWithLinks", () => {
  it("turns embedded questions into absolute question URLs", () => {
    expect(
      replaceEmbedsWithLinks(
        'Before\n\n<EmbeddedQuestion id={123} />\n\n<EmbeddedQuestion id="456" />',
        ORIGIN
      )
    ).toBe(
      "Before\n\nhttps://www.metaculus.com/questions/123/\n\nhttps://www.metaculus.com/questions/456/"
    );
  });

  it("turns tweet embeds into tweet URLs", () => {
    expect(replaceEmbedsWithLinks('<Tweet id="789" />', ORIGIN)).toBe(
      "https://x.com/i/status/789"
    );
  });

  it("accepts single-quoted ids", () => {
    expect(
      replaceEmbedsWithLinks(
        "<EmbeddedQuestion id='123' />\n\n<Tweet id='789' />",
        ORIGIN
      )
    ).toBe(
      "https://www.metaculus.com/questions/123/\n\nhttps://x.com/i/status/789"
    );
  });

  it("leaves malformed embeds untouched", () => {
    const markdown = '<EmbeddedQuestion id={1" onload="alert(1)} />';

    expect(replaceEmbedsWithLinks(markdown, ORIGIN)).toBe(markdown);
  });
});

describe("isAllowedIframeSrc", () => {
  it.each([
    "https://ourworldindata.org/grapher/life-expectancy",
    "https://fred.stlouisfed.org/graph/graph-landing.php?g=1",
    "https://datawrapper.dwcdn.net/abc12/1/",
    "https://www.google.com/maps/d/u/0/embed?mid=1",
    "https://www.google.com/maps/embed/v1/place?q=x",
    "https://docs.google.com/spreadsheets/d/e/2PACX-1/pubhtml",
    "https://tradingeconomics.com/embed/?s=usgg10yr",
    "https://www.metaculus.com/questions/embed/123/",
    "https://metaculus.com/questions/embed/123/",
    "/questions/embed/123/?theme=dark",
    "/experiments/embed/elections/",
  ])("allows %s", (src) => {
    expect(isAllowedIframeSrc(src)).toBe(true);
  });

  it.each([
    "https://attacker.invalid/login",
    "https://ourworldindata.org.attacker.invalid/",
    "https://attacker.invalid/?https://ourworldindata.org/",
    "http://ourworldindata.org/grapher/life-expectancy",
    "//attacker.invalid/login",
    "data:text/html,<h1>hi</h1>",
    "javascript:alert(1)",
    // Only the embed area of a path-limited site
    "https://www.google.com/search?q=x",
    "https://www.google.com/maps",
    "https://www.google.com/maps/../forms/d/e/1/viewform",
    "https://www.google.com/maps/%2e%2e/forms/d/e/1/viewform",
    "https://docs.google.com/forms/d/e/1/viewform",
    "https://docs.google.com/spreadsheets/d/e/../../../forms/d/e/1/viewform",
    "https://tradingeconomics.com/login",
    // Only the embed pages of this site, on any host
    "/",
    "",
    "/questions/123/",
    "/about/",
    "/questions/embed/../../about/",
    "/questions/embed/%2e%2e/%2e%2e/about/",
    "https://www.metaculus.com/questions/123/",
    "https://metaculus.com/about/",
    "https://www.metaculus.com/questions/embed/../123/",
  ])("rejects %s", (src) => {
    expect(isAllowedIframeSrc(src)).toBe(false);
  });
});

describe("isSafeInlineStyle", () => {
  it.each([
    "color: red",
    "width: 100%; height: 600px; border: 0px none;",
    "position: relative",
    "position: static",
  ])("allows %s", (style) => {
    expect(isSafeInlineStyle(style)).toBe(true);
  });

  it.each([
    "position: fixed; top: 0; left: 0",
    "color: red; POSITION : FIXED",
    "position: sticky",
    "position: absolute; inset: 0",
    "position: var(--x, fixed)",
    "--p: fixed; position: var(--p)",
  ])("rejects %s", (style) => {
    expect(isSafeInlineStyle(style)).toBe(false);
  });
});

describe("sanitizeHtmlContent", () => {
  const parse = (html: string) =>
    new DOMParser().parseFromString(sanitizeHtmlContent(html), "text/html");

  it("keeps attribute values when it adds rel", () => {
    const doc = parse('<a target="_blank" title="a>b">x</a>');

    expect(doc.querySelector("a")?.getAttribute("title")).toBe("a>b");
    expect(doc.querySelector("a")?.getAttribute("rel")).toBe(
      "noopener noreferrer"
    );
  });

  it("adds rel to links that open a new tab", () => {
    expect(
      sanitizeHtmlContent('<a href="https://example.com" target="_blank">x</a>')
    ).toBe(
      '<a href="https://example.com" target="_blank" rel="noopener noreferrer">x</a>'
    );
  });

  it.each([
    '<a href="https://example.com" target="_blank" rel="nofollow">x</a>',
    '<a href="https://example.com">x</a>',
  ])("leaves %s untouched", (html) => {
    expect(sanitizeHtmlContent(html)).toBe(html);
  });

  it.each([
    ['<iframe src="https://example.com/a"/>', "https://example.com/a"],
    ['<iframe \n src="https://example.com/a"  />', "https://example.com/a"],
    ['<iframe title="a<b" src="/a/b/" />', "/a/b/"],
  ])("closes the self-closing iframe %j", (html, src) => {
    const doc = parse(`${html}<p>after</p>`);

    expect(doc.querySelector("iframe")?.getAttribute("src")).toBe(src);
    expect(doc.querySelector("iframe + p")?.textContent).toBe("after");
  });

  it.each([
    ["spaces", `<iframe${" ".repeat(4096)}`],
    ["repeated tags", "<iframe ".repeat(18_000)],
  ])("handles long input quickly (%s)", (_name, html) => {
    const start = performance.now();
    sanitizeHtmlContent(html);

    expect(performance.now() - start).toBeLessThan(500);
  });

  it("removes forms and their controls but keeps the text", () => {
    const doc = parse(
      '<form action="/x"><input name="a"><button formaction="/y">Open</button><select><option>One</option></select><textarea>Note</textarea></form><p form="f">after</p>'
    );

    expect(
      doc.querySelector(
        "form, input, button, select, textarea, [form], [formaction]"
      )
    ).toBeNull();
    expect(doc.body.textContent).toBe("OpenOneNoteafter");
  });
});
