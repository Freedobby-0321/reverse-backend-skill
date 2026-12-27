// secrets.js — read source and config without ever printing a secret value.
//   node secrets.js scan <dir|file>      list probable secrets as file:line + kind (never the value)
//   node secrets.js view <file> [...]    print files with line numbers and secret values masked
// In code files only string literals are masked, so auth logic (jwt.sign(...), algorithms, expiry)
// stays readable. A masked literal keeps a class: placeholder / <32B / >=32B (HMAC key strength).
// When unsure it masks: a needlessly hidden literal is cheap, a printed secret is not.
"use strict";
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const VENDOR = [
  ["AWS", /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g],
  ["Google", /\bAIza[0-9A-Za-z_-]{35}/g],
  ["Google-OAuth", /\bGOCSPX-[0-9A-Za-z_-]{20,}/g],
  ["Stripe", /\b(?:sk|rk)_(?:live|test)_[0-9A-Za-z]{8,}|\bwhsec_[0-9A-Za-z+/=]{8,}/g],
  ["GitHub", /\bgh[pousr]_[0-9A-Za-z]{20,}|\bgithub_pat_[0-9A-Za-z_]{8,}/g],
  ["GitLab", /\bglpat-[0-9A-Za-z_-]{16,}/g],
  ["Slack", /\bxox[a-z]-[0-9A-Za-z-]{8,}|\bxapp-[0-9A-Za-z-]{8,}|hooks\.slack\.com\/services\/[0-9A-Za-z/]+/g],
  ["AI-API", /\bsk-[A-Za-z0-9_-]{8,}/g],
  ["npm", /\bnpm_[0-9A-Za-z]{30,}/g],
  ["SendGrid", /\bSG\.[0-9A-Za-z_-]{16,}\.[0-9A-Za-z_-]{16,}/g],
  ["JWT", /\beyJ[0-9A-Za-z_-]{8,}\.[0-9A-Za-z_-]{8,}\.[0-9A-Za-z_-]*/g],
];
const NAME = "(?:pass(?!port|ed\\b|es\\b|ing\\b|enger)(?:word|wd|phrase|code)?|pwd|secret|token|credential|dsn|salt|" +
  "conn(?:ection)?[-_]?str(?:ing)?|(?:api|access|private|signing|encrypt(?:ion)?|master|auth|jwt|hmac|webhook|account|shared)[-_]?key)";
const NAME_RE = new RegExp(NAME, "i");
const CONFIG_KEY_RE = new RegExp(NAME + "|[-_.]key$|[a-z]Key$|^key$|auth$", "i");
const NOT_SECRET_KEY_RE = /(?:primary|foreign|public|partition|sort|cache|routing|row|idempotency)[-_.]?key$/i;
// Policy numbers such as password_min_length or token_ttl belong in the report; a PIN does not.
const POLICY_KEY_RE = /(?:min|max|len(?:gth)?|ttl|expir\w*|age|timeout|rounds|count|limit|enabled|required|days?|hours?|minutes?|seconds?|secs?|ms|size|attempts|version|port|lifetime|duration|interval|window|bytes|bits|cost|rate|status|code|index|id)$/i;
const CRYPTO_CALL_RE = /\b(?:jwt|jws|jose|JWT)\.\w+\(|createHmac|createSecretKey|createCipher|hmac\.new|HmacSHA|signWith|setSigningKey|verifyWith|SecretKeySpec|SymmetricSecurityKey|hmacShaKeyFor|new \w*(?:Stripe|Client|Credentials)\w*\(|basicAuth|\bauth\s*[:=]\s*[([{]/;
// The literal right after one of these is a lookup name, not a value.
const LOOKUP_RE = /(?:environ|getenv|process\.env|ENV|config|header|query|param|body|data|get|Value|fetch|claim|expect)\w*\s*[([]\s*$/i;
const PLACEHOLDER_RE = /^(?:\.{2,}|x{3,}|\*+|<[^>]*>|(?:your|my|insert|replace)[-_ ].*|.*change[-_]?(?:me|this|it).*|todo|tbd|none|null|test|dev|example|dummy|secret|password|token|default|string|bearer|basic)$/i;
const SAFE_LITERAL_RE = /^(?:|[HREP]S\d{3}|EdDSA|(?:sha|md)-?\d{1,3}|hex|base64(?:url)?|utf-?8|bcrypt|argon2\w*|bearer ?|basic ?|\d{1,4} ?(?:ms|[smhdwy]|sec|min|hours?|days?)|(?:\/[a-z0-9_:{}.*-]{1,30}){1,8}\/?)$/i;
const URL_CREDS_RE = /(:\/\/[^:/@\s"'`]*:)([^@\s"'`]+)(@)/g;
const CONN_PWD_RE = /([;?&"']\s*(?:pwd|password)\s*=\s*)([^;"'\s&]+)/gi;   // inside a connection string or query
const VERSION_RE = /^[\^~<>=]{0,2}\d+(?:\.\d+){1,3}(?:-[\w.]+)?$/;
const PEM_BEGIN = /-----BEGIN [A-Z ]*PRIVATE KEY-----/, PEM_END = /-----END [A-Z ]*PRIVATE KEY-----/;

const KEY_FILE_RE = /(?:^|\/)(?:id_(?:rsa|dsa|ecdsa|ed25519)|[^/]+\.(?:pem|key|p12|pfx|jks|keystore|ppk))$/i;
const ENV_FILE_RE = /(?:^|\/)\.env(?:\.[^/]*)?$|\.env$/i;
const CONFIG_FILE_RE = /\.(?:ya?ml|properties|ini|conf|cfg|toml|json|xml|config|tfvars|tf|sh|bash|gradle)$|(?:^|\/)(?:Dockerfile[^/]*|Procfile|Jenkinsfile|\.npmrc|\.pypirc|credentials)$/i;
// Formats without a key=value shape: what to keep, then the secret. netrc may split "password" and its value over two lines.
const PLAIN_FILES = [
  [/(?:^|\/)[._]netrc$/i, /((?:^|\s)(?:password|account)\s+)("[^"]*"|\S+)/g],
  [/(?:^|\/)\.?pgpass(?:\.conf)?$/i, /(^[ \t]*[^#\s:](?:\\.|[^:\n])*(?::(?:\\.|[^:\n])*){3}:)([^\n]+)/gm],
  [/(?:^|\/)\.?htpasswd$/i, /(^[^#\s:][^:\n]*:)([^\n]+)/gm],
];
const SKIP_DIR = new Set([".git", "node_modules", "vendor", "dist", "build", "target", "out", ".next", ".venv", "venv",
  "__pycache__", ".gradle", ".idea", "coverage", "reverse-backend-report"]);
const SKIP_FILE_RE = /\.(?:png|jpe?g|gif|webp|ico|svg|pdf|zip|gz|jar|class|woff2?|ttf|mp4|lock|map|min\.js)$|(?:^|\/)(?:package-lock\.json|pnpm-lock\.yaml|go\.sum)$/i;

function classify(v) {
  const size = Buffer.byteLength(v, "utf8") < 32 ? "<32B" : ">=32B";
  return !PLACEHOLDER_RE.test(v) ? size : size === "<32B" ? "placeholder" : "placeholder,>=32B";
}
const tag = v => `<MASKED:${classify(v)}>`;

// Mask what is secret wherever it appears, regardless of file type or key name.
function maskAnywhere(line, hit) {
  for (const [kind, re] of VENDOR) line = line.replace(re, () => { hit(kind, ">=32B"); return `<${kind}-KEY>`; });
  line = line.replace(URL_CREDS_RE, (m, a, v, z) => /^\$\{?|^<|^%/.test(v) ? m : (hit("URL-credential", classify(v)), a + tag(v) + z));
  line = line.replace(/(\s-u\s+["']?[\w.@-]+:)([^\s"'$]+)/g, (m, a, v) => (hit("basic-auth-arg", classify(v)), a + tag(v)));
  return line.replace(CONN_PWD_RE, (m, a, v) => /^[$<{%(]/.test(v)
    ? m : (hit("connection-password", classify(v)), a + tag(v)));
}

// A config value: keep ${VAR} references and the fact that a default exists, hide the rest.
function maskValue(v, hit, kind, key = "") {
  const m = v.match(/^(\s*)(["']?)([\s\S]*?)\2(\s*[,;]?\s*)$/);
  const [, pre, q, core, post] = m;
  if (!core || VERSION_RE.test(core) || /^(?:true|false|null|~|\{|\[)$/i.test(core) || (/^\d{1,4}$/.test(core) && (POLICY_KEY_RE.test(key) || (kind === "env-value" && !CONFIG_KEY_RE.test(key)))) || /^<(?:MASKED|[\w-]+-KEY)/.test(core)) return v;
  if (/^\$\{[^}]*\}$|^\$\w+$|^%\w+%$|^\{\{.*\}\}$/.test(core)) {
    return pre + q + core.replace(/^(\$\{[\w.]+)(:-?|-)([^}]+)\}$/, (_, a, sep, d) => { hit(kind + "(default)", classify(d)); return `${a}${sep}${tag(d)}}`; }) + q + post;
  }
  hit(kind, classify(core));
  return pre + q + tag(core) + q + post;
}

// Lists and objects under a secret-named key: mask every scalar until the bracket closes, over
// however many lines. An unclosed bracket masks to the end of the file, which is the safe direction.
// Config masks all scalars; code masks only string literals, so identifiers and calls stay readable.
function maskCollections(text, file, isConfig, isEnv, onHit) {
  const open = isConfig || /\.py$/.test(file) ? "[[{(]" : "[[{]";
  const start = isConfig
    ? new RegExp(`(["']?)([\\w./-]+)\\1\\s*[:=]\\s*(?:[&!]\\S+\\s+)*(?=${open})`, "g")
    : new RegExp(`(["']?)(\\w*${NAME}\\w*)\\1\\]?\\s*(?::[\\w<>\\[\\]|. ]{1,40})?[:=]\\s*(?:new\\s+[\\w<>\\[\\]]+\\s*\\(?|\\w+\\()?(?=${open}|\\w+\\.(?:of|asList)\\()`, "gi");
  const token = /\$\{[^}\n]*\}|"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`|[[\]{}()]|[^\s,[\]{}()"'`$][^\n,[\]{}()"'`]*|[\s\S]/g;
  let out = "", pos = 0, m;
  while ((m = start.exec(text))) {
    if (isConfig && !isEnv && (!CONFIG_KEY_RE.test(m[2]) || NOT_SECRET_KEY_RE.test(m[2]))) continue;
    out += text.slice(pos, start.lastIndex);
    let line = text.slice(0, start.lastIndex).split("\n").length - 1, depth = 0, t;
    token.lastIndex = start.lastIndex;
    while ((t = token.exec(text))) {
      const s = t[0], rest = text.slice(token.lastIndex, token.lastIndex + 40);
      const hit = (k, c) => onHit(line, (VENDOR.find(([, re]) => s.search(re) >= 0) || [k])[0], c);
      const quoted = s.length > 1 && /^["'`]/.test(s);
      if (!depth && /^\w/.test(s)) { out += s; continue; }   // the List.of in front of its bracket
      if (/^[[{(]$/.test(s)) { depth++; out += s; }
      else if (/^[\]})]$/.test(s)) { depth--; out += s; }
      else if (quoted && /^\s*[:=](?![:=])/.test(rest) && !/`/.test(s[0])) out += s;                        // a key
      else if (quoted && !isConfig && (SAFE_LITERAL_RE.test(s.slice(1, -1)) || LOOKUP_RE.test(out.slice(-60)))) out += s;
      else if (quoted) out += maskValue(s, hit, "secret-collection") + "\n".repeat(s.split("\n").length - 1);
      else if (isConfig && s.trim() && !/^["'`,$]$/.test(s)) {
        const [, key, v] = s.match(/^((?:["\w.-]*\s*[:=]\s*)?)([\s\S]*)$/);
        out += key + (v ? maskValue(v, hit, "secret-collection", key.replace(/["\s:=]+$/, "")) : "");
      } else out += s;
      line += s.split("\n").length - 1;
      if (!depth) break;
    }
    pos = t ? token.lastIndex : text.length;
    start.lastIndex = pos;
    if (!t) break;
  }
  return out + text.slice(pos);
}

// XML spreads one secret over several lines: element bodies, CDATA, <property name="password"><value>..., split attributes.
function maskXml(text, onHit) {
  const lineOf = i => text.slice(0, i).split("\n").length - 1;
  const secret = n => n && CONFIG_KEY_RE.test(n) && !NOT_SECRET_KEY_RE.test(n);
  const open = /<([\w.:-]+)((?:\s+[\w.:-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/g;
  let out = "", pos = 0, m;
  while ((m = open.exec(text))) {
    const name = (m[2].match(/\b(?:name|key)\s*=\s*["']([^"']*)/i) || [])[1];
    if (!secret(m[1]) && !secret(name)) continue;
    const hit = off => (k, c) => onHit(lineOf(m.index + off), k, c);
    const tagText = m[0].replace(/(\bvalue\s*=\s*)("[^"]*"|'[^']*')/i, (x, a, v, off) => a + maskValue(v, hit(off), "xml-attribute"));
    out += text.slice(pos, m.index) + tagText;
    pos = open.lastIndex;
    const end = m[3] ? -1 : text.indexOf(`</${m[1]}`, pos);
    if (end < 0) continue;
    const from = pos;
    out += text.slice(pos, end).replace(/<!\[CDATA\[([\s\S]*?)\]\]>|<[^>]*>|[^<]+/g, (x, cdata, off) => {
      if (cdata === undefined && x[0] === "<") return x;
      return (cdata ?? x).split("\n").map((l, i) => l.trim()
        ? maskValue(l, (k, c) => onHit(lineOf(from + off) + i, k, c), "xml-element") : l).join("\n");
    });
    pos = open.lastIndex = end;
  }
  return out + text.slice(pos);
}

function maskConfig(lines, file, isEnv, onHit) {
  const isYaml = /\.ya?ml$/i.test(file), isProps = /\.properties$/i.test(file);
  const indentContinues = isYaml || /\.(?:ini|cfg|conf)$|\.pypirc$/i.test(file);   // a deeper line continues the value
  const slashContinues = v => (isProps ? /(?:^|[^\\])(?:\\\\)*\\\s*$/ : /(?:^|[^\\\s])(?:\\\\)*\\$/).test(v);   // "x \\" in shell ends the value
  let slash = false;
  let block = null;   // {indent}: inside a YAML block scalar / nested map under a secret key
  let quote = null;   // inside a multi-line quoted value
  let named = false;  // after "name: DB_PASSWORD" (Kubernetes, compose) or variable "db_password" { (Terraform)
  return lines.map((raw, i) => {
    const hit = (k, c) => onHit(i, k, c);
    if (slash) { slash = slashContinues(raw); return raw.match(/^\s*/)[0] + "<MASKED:continued>"; }
    if (quote) { if (raw.includes(quote)) quote = null; return "<MASKED:continued>"; }
    const indent = raw.match(/^\s*/)[0].length;
    if (block) {
      if (!raw.trim()) return raw;
      if (indent > block.indent || (indent === block.indent && /^\s*- /.test(raw))) {
        const kv = raw.match(/^(\s*(?:- )?["']?[\w.-]+["']?\s*:\s*)(\S.*)$/);
        if (kv && !block.scalar) return kv[1] + maskValue(kv[2], hit, "nested-under-secret-key", kv[1].replace(/["'\s:]+$/, ""));
        if (/:\s*$/.test(raw) && !block.scalar) return raw;
        hit("secret-block", "<32B");
        return " ".repeat(indent) + "<MASKED:continued>";
      }
      block = null;
    }
    let line = maskAnywhere(raw, hit);
    const decl = line.match(/^\s*(?:- |[{,]\s*)?["']?(?:name|key)["']?\s*[:=]\s*["']?([\w.-]+)["']?\s*,?\s*$|^\s*variable\s+"([^"]+)"|^\s*\?\s+["']?([\w.-]+)["']?\s*$/i);
    const declared = decl && (decl[1] || decl[2] || decl[3]);
    if (declared) named = CONFIG_KEY_RE.test(declared) && !NOT_SECRET_KEY_RE.test(declared);
    const val = named && line.match(/^(\s*(?:["']?(?:value|default)["']?\s*[:=]|:)\s*)(\S.*)$/i);
    if (val) { named = false; return val[1] + maskValue(val[2], hit, "named-value"); }
    line = line.replace(/(\bname["']?\s*:\s*["']?([\w.-]+)["']?\s*,\s*["']?value["']?\s*:\s*)("[^"]*"|'[^']*'|[^,}\s]+)/gi, (m, a, n, v) => CONFIG_KEY_RE.test(n) ? a + maskValue(v, hit, "named-value") : m);
    // XML: <password>x</password>, name="password" value="x", password="x"
    line = line.replace(/(<([\w.:-]+)[^>]*>)([^<]+)(<\/)/g, (m, o, n, v, c) => CONFIG_KEY_RE.test(n) ? o + maskValue(v, hit, "xml-element") + c : m);
    line = line.replace(/((?:name|key)="([^"]*)"[^>]*?\bvalue=")([^"]*)(")/gi, (m, a, n, v, z) => CONFIG_KEY_RE.test(n) ? a + maskValue(v, hit, "xml-attribute") + z : m);
    // several "key": "value" pairs may share one line (JSON, inline maps, XML attributes)
    line = line.replace(/(["']?)([\w.-]+)\1(\s*[:=]\s*)(["'])((?:(?!\4)[^\\]|\\.)*)\4/g, (m, q, k, sep, vq, v, off) =>
      /^key$/i.test(k) && /<[^>]*$/.test(line.slice(0, off)) && /\bvalue\s*=/.test(line.slice(off)) ? m :   // XML: the name, not the secret
      CONFIG_KEY_RE.test(k) && !NOT_SECRET_KEY_RE.test(k) || isEnv ? `${q}${k}${q}${sep}${maskValue(vq + v + vq, hit, isEnv ? "env-value" : "config-value", k)}` : m);
    // unquoted values that share a line: "password": 12345678, {password: x, user: y}
    line = line.replace(/([{,]\s*|^\s*)(["']?)([\w.-]+)\2(\s*:\s*)([^\s"'[{,}<|>&*!#][^,}\n]*)(?=[,}]|\s*$)/g, (m, a, q, k, sep, v) =>
      (q || /[{,]/.test(a)) && CONFIG_KEY_RE.test(k) && !NOT_SECRET_KEY_RE.test(k) ? a + q + k + q + sep + maskValue(v, hit, "config-value", k) : m);
    // NAME=value / name: value / ENV NAME value
    const kv = line.match(/^(\s*(?:#\s*)?(?:- )?(?:export\s+|ENV\s+|ARG\s+|set\s+)?["']?)([\w.\/:@-]*[\w])(["']?\s*(?:[:=]|\s(?=\S))\s*)(.*)$/i);
    if (kv) {
      const [, a, k, sep, v] = kv;
      const assigned = /[:=]/.test(sep) || isProps || /\b(?:ENV|ARG)\s+["']?$/i.test(a);
      if (assigned && (isEnv || (CONFIG_KEY_RE.test(k) && !NOT_SECRET_KEY_RE.test(k)))) {
        const col = a.replace(/["']$/, "").length;   // "- password: x" starts at the key, not at the dash
        const node = isYaml ? v.match(/^((?:[&!]\S*\s*)*)([\s\S]*)$/) : [v, "", v];   // YAML anchor and tag
        if (/^\s*(?:#.*)?$|^[|>][-+\d]*\s*(?:#.*)?$/.test(node[2])) {
          if (!isEnv) block = { indent: col, scalar: /^[|>]/.test(node[2]) };
          return a + k + sep + (node[1] && !block?.scalar ? maskValue(v, hit, "config-value", k) : v);
        }
        const open = v.match(/^\s*(["'])/);
        if (open && v.indexOf(open[1], v.indexOf(open[1]) + 1) < 0) { quote = open[1]; hit("multiline-value", ">=32B"); return a + k + sep + "<MASKED:multiline>"; }
        slash = !isEnv && slashContinues(raw);
        if (indentContinues && !slash && !/^[[{"']/.test(node[2])) block = { indent: col, scalar: true };
        if (!/<MASKED|-KEY>/.test(v) && !/^[[{]/.test(v)) return a + k + sep + maskValue(v, hit, isEnv ? "env-value" : "config-value", k);
      }
    } else if (isEnv && raw.trim() && !raw.trim().startsWith("#")) { hit("env-continuation", "<32B"); return "<MASKED:continued>"; }
    return line;
  });
}

// Code: replace string literals that could be secrets; identifiers, calls and operators stay.
const LITERAL_RE = /"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`/g;
// Strings that span lines, which the per-line pass cannot see: template and raw literals, "\\"-continued
// strings and heredocs, when assigned to a secret name or passed to a crypto call. SQL and markup are kept.
const SPAN_LEAD = `(?:${NAME}\\w*["'\\])]*\\s*(?::\\s*\\w+\\s*)?(?:=|:=?|\\|\\||\\?\\?)|(?:${CRYPTO_CALL_RE.source})[^;\`]{0,200}?[(,])\\s*(?:String\\.raw|\\$\\(\\s*cat\\s*)?`;
const SPAN_RES = [
  new RegExp(`(${SPAN_LEAD}\\s*)(\`)((?:[^\`\\\\]|\\\\[\\s\\S])*\\n(?:[^\`\\\\]|\\\\[\\s\\S])*)(\`)`, "gi"),
  new RegExp(`(${SPAN_LEAD}\\s*)(["'])((?:(?!\\2)[^\\\\\\n]|\\\\[\\s\\S])*\\\\\\n(?:(?!\\2)[^\\\\\\n]|\\\\[\\s\\S])*)(\\2)`, "gi"),
  new RegExp(`(${SPAN_LEAD}\\s*)(<<<?[-~]?\\s*["']?(\\w+)["']?[^\\n]*\\n)([\\s\\S]*?)(\\n?[ \\t]*\\3\\b)`, "gi"),
];
function maskSpans(text, onHit) {
  SPAN_RES.forEach((re, k) => {
    text = text.replace(re, (m, ...g) => {
      const [lead, open, body, close] = k < 2 ? [g.at(-6), g.at(-5), g.at(-4), g.at(-3)] : [g.at(-7), g.at(-6), g.at(-4), g.at(-3)];
      const off = g.at(-2);
      if (!body.trim() || /^\s*(?:select|insert|update|delete|with|create|alter|<|<MASKED)/i.test(body)) return m;
      onHit(text.slice(0, off + lead.length).split("\n").length - 1, "multiline-value", classify(body.trim()));
      return lead + open + body.split("\n").map(l => l.trim() ? l.match(/^\s*/)[0] + "<MASKED:continued>" : l).join("\n") + close;
    });
  });
  return text;
}

const NUMERIC_SECRET_RE = new RegExp(`(^|[^\\w])(\\w*${NAME}\\w*)(["'\\])]*\\s*(?::\\s*\\w+\\s*)?(?:={1,3}|!={1,2}|:=?)\\s*)(\\d{4,})\\b(?!\\s*[*.(])`, "gi");
function maskCode(lines, onHit) {
  let callDepth = 0, tripleQ = null;
  return lines.map((raw, i) => {
    const hit = (k, c) => onHit(i, k, c);
    if (tripleQ) { const end = raw.includes(tripleQ); if (end) tripleQ = null; return "<MASKED:continued>"; }
    let line = maskAnywhere(raw, hit);
    const triple = line.match(new RegExp(`${NAME}\\w*\\s*[:=]\\s*\\w?("""|''')`, "i"));
    if (triple && line.split(triple[1]).length === 2) { tripleQ = triple[1]; hit("multiline-value", ">=32B"); return line.slice(0, line.indexOf(triple[1])) + "<MASKED:multiline>"; }
    line = line.replace(NUMERIC_SECRET_RE, (m, a, key, sep, v) => POLICY_KEY_RE.test(key) ? m : (hit("hardcoded-number", classify(v)), a + key + sep + tag(v)));
    const bare = line.replace(LITERAL_RE, m => NAME_RE.test(m) && m.length < 40 ? m : m[0].repeat(2));
    const crypto = CRYPTO_CALL_RE.test(bare) || callDepth > 0;
    const named = NAME_RE.test(bare);
    if (crypto) {
      const from = callDepth > 0 ? 0 : bare.search(CRYPTO_CALL_RE);
      const seg = bare.slice(from);
      callDepth = Math.max(0, callDepth + seg.split("(").length - seg.split(")").length);
    }
    return line.replace(LITERAL_RE, (lit, off) => {
      const v = lit.slice(1, -1), before = line.slice(0, off), after = line.slice(off + lit.length);
      if (/^<(?:MASKED|[\w-]+-KEY)/.test(v) || SAFE_LITERAL_RE.test(v)) return lit;
      if (/\b(?:from|import|require\()\s*$/.test(before)) return lit;
      const isKey = /^\s*:(?!:)/.test(after) && /(?:^|[{,(])\s*$/.test(before);
      const direct = new RegExp(`${NAME}\\w*["'\`\\])]*\\s*(?::\\s*\\w+\\s*)?(?:=>|={1,3}|!={1,2}|:=?|\\|\\||\\?\\?|\\.equals\\()\\s*(?:\\w{0,2})$|\\bset\\w*${NAME}\\w*\\(\\s*$`, "i").test(before);
      const fallback = /(?:\|\||\?\?|\bor)\s*$|(?:environ\.get|getenv|\.get|env|config)\(\s*(?:"[^"]*"|'[^']*')\s*,\s*(?:default\s*=\s*)?$/i.test(before);
      const mask = kind => { hit(kind, classify(v)); return lit[0] + tag(v) + lit[0]; };
      const spring = v.match(/^\$\{([\w.-]+):([^}]+)\}$/);
      if (spring && NAME_RE.test(spring[1])) { hit("hardcoded-fallback", classify(spring[2])); return `${lit[0]}\${${spring[1]}:${tag(spring[2])}}${lit[0]}`; }
      if (direct && !isKey) return mask("hardcoded-literal");
      if (isKey || (LOOKUP_RE.test(before) && !fallback)) return lit;
      if (fallback && named) return mask("hardcoded-fallback");
      if (crypto && !/\s/.test(v) && v.length >= 4) return mask("crypto-call-literal");
      // unlabelled but secret-looking: long, no spaces, mixes letters and digits
      if (v.length >= 16 && !/^[a-z_]\w*(?:\.[a-z_]\w*)+$/.test(v) && !/[\s/{}$%]/.test(v) && /[A-Za-z]/.test(v) && /\d/.test(v)) return mask("opaque-literal");
      if (named && !/\s/.test(v) && /\d/.test(v) && v.length >= 8 && !/[/{}$%]/.test(v)) return mask("literal-near-secret-name");
      return lit;
    });
  });
}

function maskText(file, text) {
  const hits = [];
  const onHit = (i, kind, cls) => hits.push({ line: i + 1, kind, cls });
  if (KEY_FILE_RE.test(file)) return { masked: ["<KEY FILE: contents not shown>"], hits: [{ line: 1, kind: "key-file", cls: ">=32B" }] };
  const src = text.split(/\r?\n/);
  let inPem = false; const pem = new Set();
  src.forEach((l, i) => {
    if (inPem) { pem.add(i); if (PEM_END.test(l)) inPem = false; return; }
    if (PEM_BEGIN.test(l)) { onHit(i, "private-key", ">=32B"); pem.add(i); inPem = !PEM_END.test(l); }
  });
  const isEnv = ENV_FILE_RE.test(file), isConfig = isEnv || CONFIG_FILE_RE.test(file);
  let body = src.map((l, i) => pem.has(i) ? l.match(/^\s*/)[0] : l).join("\n");
  const plain = PLAIN_FILES.find(([re]) => re.test(file));
  if (plain) {
    body = body.replace(plain[1], (m, a, v, off) => { onHit(body.slice(0, off + a.length).split("\n").length - 1, "credential-file", classify(v)); return a + tag(v); });
    return { masked: body.split("\n"), hits };
  }
  if (/\.(?:xml|config)$/i.test(file)) body = maskXml(body, onHit);
  if (!isEnv && !/\.(?:ya?ml|json|xml|properties)$/i.test(file)) body = maskSpans(body, onHit);
  const input = maskCollections(body, file, isConfig, isEnv, onHit).split("\n");
  const out = isConfig ? maskConfig(input, file, isEnv, onHit) : maskCode(input, onHit);
  pem.forEach(i => { out[i] = src[i].match(/^\s*/)[0] + "<PRIVATE KEY>"; });
  return { masked: out, hits };
}

function walk(root) {
  const own = path.resolve(__dirname, "..");
  const out = [];
  (function rec(p) {
    const st = fs.lstatSync(p);
    if (st.isSymbolicLink()) return;
    if (st.isDirectory()) {
      if (path.resolve(p) === own || (p !== root && SKIP_DIR.has(path.basename(p)))) return;
      for (const e of fs.readdirSync(p).sort()) rec(path.join(p, e));
    } else if (st.isFile() && st.size < 2e6 && !SKIP_FILE_RE.test(p)) out.push(p);
  })(root);
  return out;
}

function trackedSet(dir) {
  try {
    const top = execFileSync("git", ["-C", dir, "rev-parse", "--show-toplevel"], { stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
    const files = execFileSync("git", ["-C", top, "ls-files", "-z"], { maxBuffer: 1e8 }).toString().split("\0").filter(Boolean);
    return new Set(files.map(f => fs.realpathSync.native(top) + path.sep + f));
  } catch { return null; }
}

function scan(target) {
  const root = fs.realpathSync.native(path.resolve(target));
  const isDir = fs.statSync(root).isDirectory();
  const base = isDir ? root : path.dirname(root);
  const tracked = trackedSet(base);
  const rows = [], viewOnly = [];
  for (const f of walk(root)) {
    const buf = fs.readFileSync(f);
    const rel = path.relative(base, f).split(path.sep).join("/");
    const keyFile = KEY_FILE_RE.test(rel);
    if (!keyFile && buf.includes(0)) continue;
    const { hits } = maskText(rel, keyFile ? "" : buf.toString("utf8"));
    if (!hits.length) continue;
    viewOnly.push(rel);
    const git = !tracked ? "git-unknown" : tracked.has(f) ? "TRACKED" : "untracked";
    const seen = new Set();
    for (const h of hits) {
      const id = `${h.line}|${h.kind}`; if (seen.has(id)) continue; seen.add(id);
      rows.push(`${rel}:${h.line}\t${h.kind}\t${h.cls}\t${git}`);
    }
  }
  return { rows, viewOnly };
}

module.exports = { maskText, scan };

if (require.main === module) {
  const [, , cmd, ...args] = process.argv;
  if (cmd === "scan" && args.length === 1) {
    const { rows, viewOnly } = scan(args[0]);
    console.log("location\tkind\tstrength\tgit");
    rows.forEach(r => console.log(r));
    console.log(`\n${rows.length} hit(s) in ${viewOnly.length} file(s). Open these files ONLY with: node secrets.js view <file>`);
  } else if (cmd === "view" && args.length) {
    for (const f of args) {
      console.log(`===== ${f}`);
      const text = KEY_FILE_RE.test(f) ? "" : fs.readFileSync(f, "utf8");
      maskText(f, text).masked.forEach((l, i) => console.log(`${String(i + 1).padStart(5)}\t${l}`));
    }
  } else {
    console.error("usage: node secrets.js scan <dir|file>\n       node secrets.js view <file> [...]");
    process.exit(1);
  }
}
