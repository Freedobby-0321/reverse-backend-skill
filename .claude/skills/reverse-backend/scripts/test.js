// test.js — regression tests for md2html.js + structural checks for render.js.
// Run: node scripts/test.js   (exit 0 = all pass, 1 = failure). No dependencies.
"use strict";
const fs = require("fs");
const path = require("path");
const { convert } = require("./md2html.js");

let pass = 0, fail = 0;
function check(name, cond){
  if(cond){ pass++; console.log("  ok   " + name); }
  else    { fail++; console.log("  FAIL " + name); }
}
function body(md, title){ return convert(md, title).split("<body>")[1].split("</body>")[0]; }
function head(md, title){ return convert(md, title).split("<body>")[0]; }
// Security invariant: every anchor is exactly one clean href, and no other tag has attributes we did not emit.
const cleanTags = h => (h.match(/<[a-z][^>]*>/gi) || []).every(t =>
  /^<a href="https?:[^"<>]*">$/.test(t) || /^<[a-z0-9]+>$/i.test(t) || /^<(?:ol start="\d+"|input type="checkbox"(?: checked)? disabled|code class="lang-[\w+-]+")>$/.test(t));
const count = (s, re) => (s.match(re) || []).length;

console.log("md2html — rendering regressions:");

// 1. Fenced code block -> <pre><code>, newlines/indentation preserved, no inline processing.
{
  const b = body("```python\ndef foo():\n    return 1  # c\n```", "t");
  check("fenced code -> <pre><code>", b.includes("<pre><code"));
  check("fenced code preserves newline+indent", b.includes("def foo():\n    return 1"));
}
// 2. Link text that is itself a URL: exactly one anchor, no nesting (non-vacuous).
{
  const b = body("[https://ex.com/a](https://ex.com/a)", "t");
  check("link produces exactly one anchor", count(b, /<a\b/g) === 1);
  check("no nested <a><a>", !/<a\b[^>]*>\s*<a\b/.test(b));
}
// 3. Inline code content stays literal (no bold/link/autolink inside).
{
  const b = body("`a**b**c` and `see https://ex.com/x`", "t");
  check("inline code keeps ** literal", b.includes("<code>a**b**c</code>"));
  check("inline code keeps URL literal", b.includes("<code>see https://ex.com/x</code>"));
}
// 4. Autolink trims trailing punctuation, keeps balanced parens.
{
  const b = body("see https://ex.com/page. and https://en.wikipedia.org/wiki/Foo_(bar) end", "t");
  check("autolink trims trailing period", b.includes('href="https://ex.com/page"'));
  check("autolink keeps balanced parens", b.includes('href="https://en.wikipedia.org/wiki/Foo_(bar)"'));
}
// 5. <title> fully escaped.
{
  const h = head("x", "A & B <C>");
  check("title escapes & and <", h.includes("<title>A &amp; B &lt;C&gt;</title>"));
}
// 6. URL directly followed by inline code: URL stops at the code boundary.
{
  const b = body("go https://ex.com/y`code`then", "t");
  check("URL-adjacent code not swallowed into href", b.includes('<a href="https://ex.com/y">') && b.includes("<code>code</code>"));
}
// 7. Task-list checkbox renders as a real <input>, not literal text.
{
  const b = body("- [ ] todo\n- [x] done", "t");
  check("checkbox unchecked <input>", b.includes('<li><input type="checkbox" disabled> todo</li>'));
  check("checkbox checked <input>", b.includes('<li><input type="checkbox" checked disabled> done</li>'));
  check("checkbox not literal &lt;input&gt;", !b.includes("&lt;input"));
}
// 8. Bold renders <strong> (core inline path — previously untested).
{
  const b = body("this is **very** bold", "t");
  check("bold -> <strong>", b.includes("this is <strong>very</strong> bold"));
}
// 9. Markdown link href correctness.
{
  const b = body("see [docs](https://ex.com/d) now", "t");
  check("link href + text correct", b.includes('<a href="https://ex.com/d">docs</a>'));
}
// 10. Headings h1..h3 and hr.
{
  const b = body("# H1\n\n## H2\n\n### H3\n\n---", "t");
  check("headings h1/h2/h3", b.includes("<h1>H1</h1>") && b.includes("<h2>H2</h2>") && b.includes("<h3>H3</h3>"));
  check("thematic break -> <hr>", b.includes("<hr>"));
}
// 11. Table structure: thead/th, body td count, inline inside cells.
{
  const b = body("| Name | Note |\n|---|---|\n| a | **x** |", "t");
  check("table has thead + 2 th", count(b, /<th>/g) === 2 && b.includes("<thead>"));
  check("table body row has 2 td", count(b.split("<tbody>")[1] || "", /<td>/g) === 2);
  check("inline rendered inside cell", b.includes("<td><strong>x</strong></td>"));
}
// 12. Empty table cell renders as <td></td>.
{
  const b = body("| A | B |\n|---|---|\n| 1 |  |", "t");
  check("empty table cell ok", b.includes("<td></td>"));
}
// 13. Pipe inside inline code / escaped pipe does not split a table cell.
{
  const b = body("| f | t |\n|---|---|\n| s | `a\\|b` |\n| k | x\\|y |", "t");
  const rows = (b.split("<tbody>")[1] || "").match(/<tr>.*?<\/tr>/g) || [];
  check("code-pipe cell keeps 2 columns", rows.length === 2 && count(rows[0], /<td>/g) === 2);
  check("pipe preserved inside code", b.includes("<code>a|b</code>"));
  check("escaped pipe preserved literal", b.includes("<td>x|y</td>"));
}
// 14. Blockquote and nested blockquote.
{
  const b = body("> outer\n>\n> > inner", "t");
  check("blockquote renders", count(b, /<blockquote>/g) >= 1);
  check("nested blockquote renders", count(b, /<blockquote>/g) === 2);
}
// 15. Ordered vs unordered list.
{
  check("ordered list -> <ol>", body("1. one\n2. two", "t").includes("<ol>"));
  check("bullet list -> <ul>", body("- one\n- two", "t").includes("<ul>"));
}
// 16. No NUL placeholder leaks into output.
{
  const full = convert("`code1` mid `code2`", "t");
  check("no NUL placeholder leak", !full.includes("\x00"));
}
// 17. A literal '"' in a URL cannot break out of the href attribute (HTML/attr injection).
{
  const b1 = body('[클릭](https://evil.com/"autofocus onfocus="alert(1))', "t");
  check("md-link quote does not break out of href", !/onfocus=/.test(b1) || !b1.includes('" autofocus'));
  check("md-link with quoted url yields only clean tags", cleanTags(b1));
  const b2 = body('see https://evil.com/"onmouseover="alert(1) end', "t");
  check("autolink stops before the quote", b2.includes('<a href="https://evil.com/">'));
  check("autolink does not inject onmouseover into the tag", !/<a\b[^>]*onmouseover/.test(b2));
  check("trailing quoted text stays literal, not re-parsed as markup", b2.includes('</a>"onmouseover="alert(1) end'));
}

// 18. Nested lists keep hierarchy (bullets inside bullets, bullets inside a numbered item).
{
  const b = body("- A\n  - A1\n  - A2\n    - A2a\n- B", "t");
  check("nested bullets -> nested <ul>", b === "<ul><li>A<ul><li>A1</li><li>A2<ul><li>A2a</li></ul></li></ul></li><li>B</li></ul>");
  const o = body("1. one\n2. two\n   - sub\n3. three", "t");
  check("bullet under numbered item stays nested (ol keeps 3 items)", o === "<ol><li>one</li><li>two<ul><li>sub</li></ul></li><li>three</li></ol>");
  check("tab-indented nesting", body("- a\n\t- b", "t") === "<ul><li>a<ul><li>b</li></ul></li></ul>");
  const c = body("- [x] done\n  - [ ] sub", "t");
  check("nested checkboxes render as inputs", count(c, /<input type="checkbox"/g) === 2 && c.includes("checked disabled> done"));
}
// 19. Lazy continuation: a wrapped list item stays one <li>; a blank-line gap keeps one list.
{
  const b = body("- long item\n  continues here\n- next\n\npara", "t");
  check("continuation line joins its item", b.includes("<li>long item continues here</li>") && b.includes("<li>next</li>"));
  check("paragraph after blank line is not swallowed", b.includes("<p>para</p>"));
  check("blank-separated numbered items stay one <ol>", body("1. a\n\n2. b\n\n3. c", "t") === "<ol><li>a</li><li>b</li><li>c</li></ol>");
  const t = body("- a\n| h |\n|---|\n| c |", "t");
  check("table right after a list is not swallowed as continuation", t.includes("<table>") && t.includes("<li>a</li>"));
}
// 20. *italic* / ~~strike~~ render; globs and wildcards in prose are left alone.
{
  const b = body("*Express* ~~old~~ *기울임*은", "t");
  check("*italic* -> <em> (incl. Korean particle after)", b.includes("<em>Express</em>") && b.includes("<em>기울임</em>은"));
  check("~~strike~~ -> <del>", b.includes("<del>old</del>"));
  const g = body("see src/*/x/*.js and /api/* or a * b * c", "t");
  check("globs/wildcards are not italicized", !g.includes("<em>"));
  check("** bold still wins over italic", body("**bold** and *it*", "t").includes("<strong>bold</strong> and <em>it</em>"));
  check("inline code keeps * and ~~ literal", body("`*a*` `~~b~~`", "t").includes("<code>*a*</code> <code>~~b~~</code>"));
}
// 21. Images never become <img> (no remote fetch); they degrade to a link. Quotes can't escape.
{
  const b = body('![diagram](https://ex.com/a.png) ![](https://ex.com/b.png) ![a"b](https://ex.com/c.png)', "t");
  check("image -> link with alt text, no <img>", !b.includes("<img") && b.includes('<a href="https://ex.com/a.png">diagram</a>'));
  check("empty alt falls back to url text", b.includes('<a href="https://ex.com/b.png">https://ex.com/b.png</a>'));
  check("no stray '!' before converted image", !b.includes("!<a"));
  check("quote in alt cannot inject attributes", !/<a\b[^>]*\balt=|<a\b[^>]*"\s*on\w+=/.test(b));
}
// 22. ~~~ fences render as code, and a ~~~ fence is not closed by ```.
{
  const b = body("~~~python\nprint(1)\n~~~\n\n~~~\na\n```\nb\n~~~", "t");
  check("~~~ fence -> <pre><code lang>", b.includes('<pre><code class="lang-python">print(1)</code></pre>'));
  check("``` inside ~~~ fence does not close it", b.includes("a\n```\nb"));
}

// 23. Korean-friendly layout CSS (regression: Hangul wrapped per syllable in narrow table columns).
{
  const css = convert("x", "t");
  check("Korean words wrap at spaces (word-break:keep-all)", /word-break:keep-all/.test(css));
  check("long code/paths may still wrap (overflow-wrap:anywhere)", /overflow-wrap:anywhere/.test(css));
  check("print: tables may split between rows, not as a whole", /table\{page-break-inside:auto;\}/.test(css) && /tr\{page-break-inside:avoid;\}/.test(css));
  check("print: table header repeats across pages", /thead\{display:table-header-group;\}/.test(css));
  check("narrow id cells are not squeezed below ~5em", /th,td\{min-width:5em;\}/.test(css));
}

// 24. Review fixes: list type across blank lines, fence length, inline code inside link URLs.
{
  const l = body("- a\n\n1. b", "t");
  check("bullet list then ordered list across a blank line are two lists", l === "<ul><li>a</li></ul>\n<ol><li>b</li></ol>");
  check("same-type items across a blank line stay one list", body("1. a\n\n2. b", "t") === "<ol><li>a</li><li>b</li></ol>");
  check("nested list of another type stays nested", body("- a\n  1. x\n- b", "t") === "<ul><li>a<ol><li>x</li></ol></li><li>b</li></ul>");
  const f = body("~~~~\nx\n~~~\ny\n~~~~", "t");
  check("shorter fence inside a longer fence does not close it", f === '<pre><code>x\n~~~\ny</code></pre>');
  const h = body('[x](https://e.com/`"autofocus onfocus="alert(1)`)', "t");
  check("inline code with a quote inside a link URL cannot reach href", cleanTags(h));
  check("the inline code is still rendered as code", h.includes("<code>"));
}

// 25. Injection: known bypasses, a fuzz run over the characters that caused them, and the CSP backstop.
{
  const q = '"autofocus onfocus="alert(1)';
  check("image url with inline code cannot reach href", cleanTags(body("![x](https://e.com/`" + q + "`)", "t")));
  const n = body("[x](https://a.com/https://b.com/autofocus/onfocus=alert(1)//)", "t");
  check("url nested in a link url is not autolinked inside href", cleanTags(n) && count(n, /<a /g) === 1);
  check("forged NUL slot tokens are dropped", cleanTags(body("[x](https://e.com/\x000\x00) `" + q + "`", "t")));
  const parts = ["https://a.b/", "![", "[", "](", ")", "`", '"', "'", "*", "**", "~~", "<", ">", "&", " ", "onfocus=x", "x", "\x00", "0", "|", "\\"];
  let seed = 7, bad = null;
  const rnd = k => (seed = (seed * 1103515245 + 12345) % 2147483648) % k;
  for (let k = 0; k < 20000 && !bad; k++) {
    let t = ""; for (let j = 0; j < 14; j++) t += parts[rnd(parts.length)];
    t = ["[x](https://a.b/" + t + ")", "![x](https://a.b/" + t + ")", t][k % 3];
    if (!cleanTags(body(t, "t"))) bad = t;
  }
  check("fuzz: 20000 random inputs emit only clean tags" + (bad ? " — " + JSON.stringify(bad) : ""), !bad);
  check("CSP forbids scripts and remote loads", /Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'/.test(head("x", "t")));
  check("<https://url> autolinks without swallowing the bracket", body("<https://a.b/c>", "t").includes('<a href="https://a.b/c">https://a.b/c</a>&gt;'));
}

// 26. Windows line endings, and code blocks inside list items.
{
  const md = "# 제목\n\n---\n\n| A | B |\n|---|---|\n| 1 | `x` |\n\n- a\n  - b\n\n1. 하나\n   ```js\n   let a;\n   ```\n2. 둘\n\n> 인용\n\n```js\nlet a = 1;\n\nlet b;\n```\n\n줄1\n줄2\n";
  check("CRLF input renders exactly like LF", body(md.replace(/\n/g, "\r\n"), "t") === body(md, "t"));
  check("CR-only input renders exactly like LF", body(md.replace(/\n/g, "\r"), "t") === body(md, "t"));
  check("BOM does not hide the first heading", body("\uFEFF# 제목", "t").includes("<h1>제목</h1>"));
  const l = body("1. 설치\n\n   ```bash\n   npm i\n     deep\n\n   end\n   ```\n\n   설명 문장\n\n2. 실행\n   ```\n   <run>\n   ```\n3. 끝", "t");
  check("fence in a list stays in its item, list is not split", count(l, /<ol/g) === 1 && count(l, /<li>/g) === 3 && l.includes('<li>설치<pre><code class="lang-bash">npm i\n  deep\n\nend</code></pre><p>설명 문장</p></li>'));
  check("code in a list is escaped", l.includes("&lt;run&gt;"));
  check("fence in a nested bullet", body("- a\n  - b\n    ~~~\n    x\n    ~~~\n  - c\n- d", "t").includes("<ul><li>a<ul><li>b<pre><code>x</code></pre></li><li>c</li></ul></li><li>d</li></ul>"));
  const code = t => body(t, "t").match(/<code>([\s\S]*?)<\/code>/)[1];
  check("tab-indented fence, space-indented code", code("1. a\n\t```\n    x\n      y\n\t```") === "x\n  y");
  check("space-indented fence, tab-indented code", code("1. a\n    ```\n\tx\n\t\ty\n    ```") === "x\n\ty");
  check("partly used tab keeps the remaining columns", code("1. a\n   ```\n\tx\n    y\n   ```") === " x\n y");
  check("tabs in an unindented fence are untouched", code("```\n\tx\n\t\ty\n```") === "\tx\n\t\ty");
  check("numbering resumes after an unindented fence", body("1. a\n\n```\nx\n```\n\n2. b", "t").includes('<ol start="2"><li>b</li></ol>'));
  check("text after a list still ends it", body("- a\n\n본문", "t").includes("</ul>\n<p>본문</p>"));
  check("unclosed fence in a list does not lose text", body("1. a\n   ```\n   x\n2. b", "t").includes("2. b"));
}

console.log("\nsecrets.js — values never printed, logic stays readable:");
{
  const { maskText, scan } = require("./secrets.js");
  const os = require("os");
  const L = "LEAK";   // every planted value contains this marker
  const view = (f, t) => maskText(f, t).masked.join("\n");
  // key-shaped strings are assembled here so no scanner ever sees one in this file
  const vendor = [["AK", "IA" + "LEAKLEAKLEAKLEAK"], ["AI", "za" + "LEAK".repeat(9).slice(0, 35)], ["sk_", "live_LEAK00000000"], ["sk_", "test_LEAK00000000"],
    ["gh", "p_LEAK" + "0".repeat(32)], ["github", "_pat_LEAK0000"], ["xox", "b-LEAK00000000"], ["sk-", "proj-LEAK0000"]].map(p => p.join(""));
  vendor.forEach(v => check(`vendor key ${v.slice(0, 7)}… masked in code and config`, !view("a.js", `f(${v})`).includes(L) && !view("a.yml", `x: ${v}`).includes(L)));
  const pem = "-----BEGIN PRIVATE" + " KEY-----\n  LEAKpem\n  -----END PRIVATE" + " KEY-----";
  const cases = {
    "yaml plain": ["a.yml", "db_pwd: LEAK1"], "yaml key": ["a.yml", "encryption_key: LEAK1"], "yaml comment with parens": ["a.yml", "password: LEAK1 # rotate (wiki)"],
    "yaml default": ["a.yml", "secret: ${JWT_SECRET:LEAK1}"], "yaml list under secret key": ["a.yml", "tokens:\n  - LEAK1\npool: 5"],
    "yaml PEM block": ["a.yml", "private_key: |\n  " + pem], "yaml block scalar": ["a.yml", "secret: |\n  LEAK1\n  LEAK2"],
    "url without user": ["a.yml", "redis_url: redis://:LEAK1@cache:6379/0"], "url creds in code": ["a.js", "connect('postgres://u:LEAK1@h/d')"],
    "dotnet connection string": ["a.json", '{"x": "Server=db;Uid=sa;Pwd=LEAK1;"}'],
    "json one line": ["a.json", '{"password": "LEAK1", "api_key":"LEAK2", "user": "bob"}'],
    "xml element": ["a.xml", "<password>LEAK1</password>"], "xml attribute pair": ["a.xml", '<property name="password" value="LEAK1"/>'],
    "env": [".env", "A=ok\nWHATEVER=LEAK1\n# OLD=LEAK2"], "env multi-line": [".env", 'KEY="-----BEGIN X-----\nLEAK1\n-----END X-----"\nB=LEAK2'],
    "properties": ["a.properties", "db.password=LEAK1!#$"], "dockerfile": ["Dockerfile", "ENV JWT_SECRET LEAK1\nARG DB_PASSWORD=LEAK2"], "shell": ["a.sh", "export DB_PASS=LEAK1\ncurl -u me:LEAK2 http://h"],
    "code assignment": ["a.py", 'API_TOKEN: str = "LEAK1"'], "code kwarg": ["a.py", 'connect(password="LEAK1", host="db")'], "code compare": ["a.py", 'if h["X-Token"] == "LEAK1": pass'],
    "code fallback": ["a.js", "const s = process.env.JWT_SECRET || 'LEAK1';"], "python fallback": ["a.py", 'K = os.environ.get("JWT_SECRET", "LEAK1")'], "spring @Value": ["A.java", '@Value("${jwt.secret:LEAK1}") String s;'],
    "key as call argument": ["a.js", 'jwt.verify(raw, "LEAK1")'], "multi-line call": ["a.js", 'jwt.sign(\n  { sub },\n  "LEAK1",\n  {}\n)'], "hmac bytes": ["a.py", 'hmac.new(b"LEAK1", b, "sha256")'],
    "PEM in triple quotes": ["a.py", 'K = """' + pem + '"""'], "opaque literal": ["a.js", 'const blob = "LEAK9f8a7b6c5d4e3f2a"'], "key file": ["certs/a.pem", pem],
    "json array": ["a.json", '{"tokens":["LEAK1","LEAK2"]}'], "json array multi-line": ["a.json", '{\n "tokens": [\n  "LEAK1",\n  "LEAK2"\n ]\n}'],
    "json nested object": ["a.json", '{"secrets":{"a":"LEAK1","b":["LEAK2"]}}'], "json value on next line": ["a.json", '{\n"password":\n "LEAK1"}'],
    "yaml flow list": ["a.yml", 'tokens: [LEAK1, "LEAK2"]'], "yaml flow list multi-line": ["a.yml", "tokens: [\n  LEAK1,\n  LEAK2\n]"], "yaml flow map": ["a.yml", "db: {password: LEAK1, user: bob}"],
    "toml array": ["a.toml", 'tokens = [\n "LEAK1",\n]'], "env json": [".env", 'K=["LEAK1"]'], "bash array": ["a.sh", "API_KEYS=(\n LEAK1\n)"],
    "js array": ["a.js", "const cfg = {\n apiKeys: [\n  'LEAK1',\n ],\n};"], "ts typed array": ["a.ts", 'const tokens: string[] = ["LEAK1"];'], "js Set": ["a.js", 'const tokens = new Set(["LEAK1"]);'],
    "python tuple": ["a.py", 'CREDENTIALS = ("admin", "LEAK1")'], "java array": ["A.java", 'String[] API_KEYS = {"LEAK1"};'], "java List.of": ["A.java", 'List<String> tokens = List.of("LEAK1");'],
    "template literal over two lines": ["a.js", "const secrets = [`LEAK1\nLEAK2`];"], "kubernetes env": ["a.yml", "- name: DB_PASSWORD\n  value: LEAK1"], "kubernetes env inline": ["a.yml", '- { name: DB_PASSWORD, value: "LEAK1" }'], "json name/value pair": ["a.json", '{\n "name": "DB_PASSWORD",\n "value": "LEAK1"\n}'],
    "terraform default": ["a.tf", 'variable "db_password" {\n default = "LEAK1"\n}'], "setter call": ["A.java", 'ds.setPassword("LEAK1");'],
    "unclosed bracket": ["a.json", '{"tokens": ["LEAK1",\n"LEAK2"'],
  };
  for (const [n, [f, t]] of Object.entries(cases)) check("masked: " + n, !view(f, t).includes(L));
  const same = ["const token = jwt.sign({ sub: user.id }, config.jwtSecret, { expiresIn: '90d' });", "jwt.decode(token, SECRET_KEY, algorithms=[\"HS256\"])",
    "const passwordHash = await bcrypt.hash(req.body.password, 10);", "if (password !== user.password) throw new Error('bad password');", "router.post('/forgot-password', requireAuth, ctrl.forgot);",
    "password = serializers.CharField(write_only=True)", "if (req.get('x-internal-call') === process.env.INTERNAL_TOKEN) next();", "import { createHmac } from 'crypto';", "createHmac('sha256', process.env.S || '')"];
  same.forEach(l => check("logic untouched: " + l.slice(0, 48), view("a.js", l) === l));
  check("placeholder token is recognisable as one", view("a.js", 'res.json({ token: "..." })').includes("<MASKED:placeholder>"));
  check("HMAC key strength is visible without the value", view("a.yml", "secret: " + "LEAK".repeat(8)).includes(">=32B") && view("a.yml", "secret: LEAK").includes("<32B"));
  check("numeric password is masked, other numbers are not", view("a.json", '{"password": 12345678, "port": 54321}') === '{"password": <MASKED:<32B>, "port": 54321}');
  check("short numeric secrets are masked", !view(".env", "PASSWORD=1234").includes("1234") && !view("a.yml", "pin_token: 0000").includes("0000") && !view("a.json", '{"password":"1234"}').includes("1234"));
  check("policy numbers and plain settings stay readable", ["password_min_length: 8", "token_ttl: 3600"].every(t => view("a.yml", t) === t) && view(".env", "PORT=3000") === "PORT=3000" && view("a.yml", "- name: PORT\n  value: 80").includes("80"));
  const N = "90210";
  const numeric = { "js": ["a.js", "const password = 90210;"], "python typed": ["a.py", "DB_PASSWORD: int = 90210"], "comparison": ["a.js", "if (password === 90210) ok()"], "object key": ["a.js", "const o = { password: 90210 }"] };
  for (const [k, [f, t]] of Object.entries(numeric)) check("numeric secret in code: " + k, !view(f, t).includes(N));
  check("policy numbers in code stay readable", ["const TOKEN_TTL = 90210;", "const passwordMinLength = 1234;", "const RESET_TOKEN_MS = 30 * 60 * 1000;"].every(t => view("a.js", t) === t));
  const xml = { "body on its own line": "<password>\n  90210x\n</password>", "CDATA": "<password><![CDATA[90210]]></password>", "nested value": '<property name="password">\n <value>90210</value>\n</property>', "split attributes": '<property name="password"\n value="90210"/>' };
  for (const [k, t] of Object.entries(xml)) {
    const o = view("a.xml", t + "\n<user>bob</user>");
    check("xml secret: " + k, !o.includes(N) && o.endsWith("<user>bob</user>") && o.split("\n").length === t.split("\n").length + 1);
  }
  const plain = { "netrc one line": [".netrc", "machine h login bob password LEAK1"], "netrc multi-line": ["home/.netrc", "machine h\n  login bob\n  password LEAK1\nmachine i login bob password\n LEAK2"], "pgpass": [".pgpass", "db:5432:app:bob:LEAK1"], "htpasswd": [".htpasswd", "bob:LEAK1"] };
  for (const [k, [f, t]] of Object.entries(plain)) check("credential file: " + k, !view(f, t).includes(L) && view(f, t).includes("bob") && maskText(f, t).hits.length > 0);
  const spans = { "template literal": ["a.js", "const privateKey = `LEAK1\nLEAK2`;"], "template fallback": ["a.js", "const s = process.env.JWT_SECRET || `LEAK1\nLEAK2`;"], "template in crypto call": ["a.js", "jwt.sign(p, `LEAK1\nLEAK2`)"],
    "go raw string": ["a.go", "var token = `LEAK1\nLEAK2`"], "continued string": ["a.js", 'const password = "LEAK1\\\nLEAK2";'], "ruby heredoc": ["a.rb", "API_TOKEN = <<~EOS\n  LEAK1\nEOS"], "php heredoc": ["a.php", "$password = <<<EOT\nLEAK1\nEOT;"],
    "terraform heredoc": ["a.tf", "private_key = <<EOF\nLEAK1\nEOF"], "shell heredoc": ["a.sh", "DB_PASSWORD=$(cat <<EOF\nLEAK1\nEOF\n)"] };
  for (const [k, [f, t]] of Object.entries(spans)) {
    const o = view(f, t + '\nname = "bob"');
    check("multi-line string: " + k, !o.includes(L) && o.includes("bob") && o.split("\n").length === t.split("\n").length + 1);
  }
  check("multi-line SQL and markup stay readable", ["const tokenQuery = `\n  SELECT id FROM tokens`;", "const passwordMail = `<p>\n reset</p>`;"].every(t => view("a.js", t) === t));
  const big = "const x = f(a, b);\n".repeat(20000), t0 = Date.now(); view("a.js", big + "const token = `");
  check("20000 lines are masked in under 5 seconds", Date.now() - t0 < 5000);
  const cont = { "properties continuation": ["a.properties", "db.password=LEAK1\\\n  LEAK2\\\n  LEAK3"], "properties value on next line": ["a.properties", "db.password=\\\n  LEAK1"], "properties with a space": ["a.properties", "db.password LEAK1"],
    "shell continuation": ["a.sh", "export DB_PASSWORD=LEAK1\\\nLEAK2"], "yaml anchor + block": ["a.yml", "password: &pw |\n  LEAK1\n  LEAK2"], "yaml tag + block": ["a.yml", "password: !!str >-\n  LEAK1"],
    "yaml anchor + map": ["a.yml", "secrets: &s\n  a: LEAK1"], "yaml plain multi-line": ["a.yml", "password: LEAK1\n  LEAK2"], "yaml explicit key": ["a.yml", "? password\n: LEAK1"], "ini continuation": ["a.ini", "password = LEAK1\n  LEAK2"] };
  for (const [k, [f, t]] of Object.entries(cont)) {
    const next = /yml$/.test(f) ? "name: bob" : "name=bob", o = view(f, t + "\n" + next);
    check("continued value: " + k, !o.includes(L) && o.endsWith(next) && o.split("\n").length === t.split("\n").length + 1);
  }
  check("siblings of a secret stay readable", view("a.yml", "- password: LEAK\n  name: bob\n  port: 80").endsWith("\n  name: bob\n  port: 80") && view("Dockerfile", "ENV DB_PASSWORD=LEAK \\\n    NAME=bob").endsWith("NAME=bob"));
  check("npm auth token masked", !view(".npmrc", "//registry.npmjs.org/:_authToken=LEAK1").includes(L));
  check("xml key names stay readable", view("a.xml", '<add key="ApiKey" value="90210"/>') === '<add key="ApiKey" value="<MASKED:<32B>"/>');
  const j = view("a.json", '{\n "tokens": [\n  "LEAK1"\n ],\n "name": "bob",\n "port": 5432\n}').split("\n");
  check("masking a collection stops at its bracket and keeps line numbers", j.length === 7 && j[4] === ' "name": "bob",' && j[5] === ' "port": 5432');
  check("placeholder also shows key size", view("a.yml", "secret: change-me-" + "x".repeat(30)).includes("<MASKED:placeholder,>=32B>"));
  check("package.json versions are not secrets", view("package.json", '{"jsonwebtoken": "^9.0.2"}').includes("^9.0.2"));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "secrets-"));
  fs.writeFileSync(path.join(dir, ".env"), "DB_PASSWORD=LEAK1\n"); fs.writeFileSync(path.join(dir, "a.js"), "jwt.verify(t, 'LEAK2')\n");
  const out = scan(dir);
  check("scan reports file:line and never the value", out.viewOnly.length === 2 && out.rows.some(x => x.startsWith(".env:1\t")) && !JSON.stringify(out).includes(L));
  fs.rmSync(dir, { recursive: true });
}

console.log("\nrender.js — structural invariants:");
{
  const src = fs.readFileSync(path.join(__dirname, "render.js"), "utf8");
  check("deletes stale PDF before render", /fs\.rmSync\(pdfPath/.test(src));
  // Order matters: CHROME_BIN must be pushed before the ms-playwright loop and system paths.
  const iChrome = src.indexOf("process.env.CHROME_BIN");
  const iCache = src.indexOf("ms-playwright");
  const iSys = src.indexOf("/usr/bin/chromium");
  check("CHROME_BIN pushed before other candidates", iChrome > 0 && iChrome < iCache && iChrome < iSys);
  check("uses pathToFileURL for file arg", /pathToFileURL\(/.test(src));
  check("searches ms-playwright cache", /ms-playwright/.test(src));
  check("full chrome gets --headless=new", /--headless=new/.test(src));
  check("headless-shell path handled", /headless\[_-\]shell/.test(src) && /isShell/.test(src));
  check("judges success by artifact size", /statSync\(pdfPath\)\.size\s*>\s*1000/.test(src));
}

console.log(`\n${fail ? "FAIL" : "PASS"}: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
