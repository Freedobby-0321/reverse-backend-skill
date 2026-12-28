// Minimal, dependency-free Markdown -> self-contained HTML converter.
// Scope: the subset this skill's generated reports use, NOT full CommonMark.
// Supports: headings, hr, ``` / ~~~ fenced code, GFM tables (pipes in `code`/escaped \| ok),
// nested blockquotes, bullet/numbered/checkbox lists (indent-nested, lazy continuation lines; a different
// marker type at the same indent starts a new list),
// **bold**, *italic*, ~~strike~~, `code`, [text](url), ![alt](url) (rendered as a link, never
// fetched), bare URLs.
// Known limitations (by design — reports rarely hit these): single-backtick code spans only,
// **bold** cannot contain a literal '*', tables need outer pipes, no `_italic_`/`__bold__`
// (underscores are too common in identifiers like `__init__`/`user_id`). Full CommonMark would require vendoring a real
// parser, which the no-dependencies constraint forbids.
// Usable as a module: require(...).convert(mdString, title) -> htmlString
// Or as CLI: node md2html.js <in.md> <out.html> "<title>"
"use strict";
const fs = require("fs");

function esc(s){return s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");}
// esc() leaves '"' alone, so a URL must also go through this before landing inside href="...".
function attrEsc(s){return s.replace(/"/g,"&quot;");}
// Trim trailing sentence punctuation and unbalanced ')' off an autolinked URL,
// returning [href, trailingText]. Keeps balanced parens (e.g. Wikipedia URLs).
function trimUrl(url){
  let trail = "";
  const p = url.match(/[.,;:!?]+$/);
  if(p){ trail = p[0]; url = url.slice(0, p.index); }
  while(url.endsWith(")") && url.split(")").length > url.split("(").length){
    trail = ")" + trail; url = url.slice(0, -1);
  }
  return [url, trail];
}
function emphasis(s){
  s = s.replace(/\*\*([^*]+)\*\*/g, (_,c)=>`<strong>${c}</strong>`);
  // *italic*: opener must follow start/space/open-bracket/quote and hug its text, so globs and
  // wildcards in prose (`/api/*`, `src/*/x`, `a * b`) are left alone.
  s = s.replace(/(?<![^\s(\["'])\*([^*\s](?:[^*]*[^*\s])?)\*/g, (_,c)=>`<em>${c}</em>`);
  return s.replace(/~~([^~]+)~~/g, (_,c)=>`<del>${c}</del>`);
}
function inline(s){
  // Finished HTML (code spans, anchors) is parked in `slots` behind a \x00N\x00 token and restored
  // last, so no later rule can rewrite the inside of an href. URL patterns exclude \x00, so a
  // token can never end up in an href either. Source NULs are dropped so tokens cannot be forged.
  const slots = [];
  const hold = html => `\x00${slots.push(html)-1}\x00`;
  const restore = t => t.replace(/\x00(\d+)\x00/g, (_,i)=>restore(slots[+i]));
  const link = (u,t) => hold(`<a href="${attrEsc(u)}">${t}</a>`);
  s = esc(s.replace(/\x00/g,""));
  s = s.replace(/`([^`]+)`/g, (_,c)=>hold(`<code>${c}</code>`));
  // Images become plain links: a generated report must never make the reader's browser (or the
  // PDF renderer) fetch a remote URL (tracking/exfil via query string).
  s = s.replace(/!\[([^\]]*)\]\((https?:[^)"\s\x00]+)\)/g, (_,t,u)=>link(u, emphasis(t)||u));
  s = s.replace(/\[([^\]]+)\]\((https?:[^)"\x00]+)\)/g, (_,t,u)=>link(u, emphasis(t)));
  // Bare URLs end at whitespace, a quote, a slot token, or an escaped angle bracket (<https://...>).
  s = s.replace(/\bhttps?:\/\/(?:(?!&[lg]t;)[^\s"\x00])+/g, (m)=>{
    const [url, trail] = trimUrl(m);
    return link(url, url) + trail;
  });
  return restore(emphasis(s));
}
function tableHTML(rows){
  // Split a row on unescaped cell-delimiter pipes only. Pipes inside inline code
  // (`a|b`) and escaped pipes (\|) must NOT split the cell. Protect both, split, restore.
  const cells = r => {
    r = r.replace(/\\\|/g, "\x01");                     // escaped pipe -> placeholder
    r = r.replace(/`[^`]*`/g, m => m.replace(/\|/g, "\x01")); // pipe inside inline code -> placeholder
    return r.replace(/^\||\|$/g, "").split("|")
            .map(c => c.trim().replace(/\x01/g, "|"));   // restore literal pipes inside cells
  };
  const head = cells(rows[0]);
  const body = rows.slice(2).map(cells);
  let t = "<table><thead><tr>";
  head.forEach(h=>t+=`<th>${inline(h)}</th>`);
  t+="</tr></thead><tbody>";
  body.forEach(r=>{t+="<tr>";r.forEach(c=>t+=`<td>${inline(c)}</td>`);t+="</tr>";});
  return t+"</tbody></table>";
}
const LI=/^[ \t]*([-*]|\d+\.)[ \t]+/;
const BLOCK_START=/^\s*(#{1,6}\s|(`{3,}|~{3,})|>|\||---+\s*$)/;
const liIndent=l=>l.match(/^[ \t]*/)[0].replace(/\t/g,"    ").length;
const isOrdered=l=>/^\s*\d+\./.test(l);
const FENCE=/^([ \t]*)(`{3,}|~{3,})\s*([\w+-]*)\s*$/;
// Remove up to `width` columns of indentation, a tab counting as 4 like in liIndent. A tab that is only
// partly used up leaves spaces, so tab- and space-indented lines keep their alignment.
function dedent(line,width){
  let col=0, k=0;
  while(col<width&&(line[k]===" "||line[k]==="\t")){ col+=line[k]==="\t"?4:1; k++; }
  return " ".repeat(Math.max(0,col-width))+line.slice(k);
}
// Fenced code at lines[i], emitted verbatim. An indented fence (inside a list item) loses its own
// indent from every line, so relative indentation in the code survives. Returns [html, nextIndex].
function fenceHTML(lines,i){
  const [,,marks,lang]=lines[i].match(FENCE); const buf=[]; i++;
  const width=liIndent(lines[i-1]);
  const close=new RegExp("^[ \\t]*"+marks[0]+"{"+marks.length+",}\\s*$");
  const closes=l=>close.test(l)&&liIndent(l)<=width+3;
  while(i<lines.length&&!closes(lines[i])){ buf.push(dedent(lines[i],width)); i++; }
  if(i<lines.length) i++; // consume closing fence
  return [`<pre><code${lang?` class="lang-${lang}"`:""}>${esc(buf.join("\n"))}</code></pre>`, i];
}
// Render one list starting at lines[i] whose items sit at `indent`. Deeper-indented list lines
// nest inside the preceding item; non-list lines right after an item are lazy continuations of
// it; indented code fences and paragraphs belong to the item above; a blank line only ends the
// list if no further list line follows. Returns [html, nextIndex].
function listHTML(lines,i,indent){
  const ordered=isOrdered(lines[i]); const items=[];
  const first=ordered?Number(lines[i].match(/\d+/)[0]):1; // a list resumed after other content keeps its number
  while(i<lines.length){
    if(/^\s*$/.test(lines[i])){
      let j=i; while(j<lines.length&&/^\s*$/.test(lines[j])) j++;
      if(j<lines.length&&LI.test(lines[j])&&(liIndent(lines[j])>indent||(liIndent(lines[j])===indent&&isOrdered(lines[j])===ordered))){ i=j; continue; }
      break;
    }
    if(!LI.test(lines[i])||liIndent(lines[i])!==indent||isOrdered(lines[i])!==ordered) break;
    let it=lines[i].replace(LI,""); i++;
    while(i<lines.length&&!/^\s*$/.test(lines[i])&&!LI.test(lines[i])&&!BLOCK_START.test(lines[i])){ it+=" "+lines[i].trim(); i++; }
    // Extract a task-list checkbox and emit its HTML OUTSIDE inline(), so esc() does not
    // turn it into literal &lt;input&gt; text.
    let box=""; const cb=it.match(/^\[( |x|X)\]\s+/);
    if(cb){ box=`<input type="checkbox"${cb[1].toLowerCase()==="x"?" checked":""} disabled> `; it=it.slice(cb[0].length); }
    let nested="";
    for(let j=i; j<lines.length;){
      if(/^\s*$/.test(lines[j])){ j++; continue; }
      if(LI.test(lines[j])&&liIndent(lines[j])>indent){
        const [h,n]=listHTML(lines,j,liIndent(lines[j])); nested+=h; i=n; j=n; continue;
      }
      if(FENCE.test(lines[j])&&liIndent(lines[j])>indent){
        const [h,n]=fenceHTML(lines,j); nested+=h; i=n; j=n; continue;
      }
      if(liIndent(lines[j])>=indent+2&&!LI.test(lines[j])&&!BLOCK_START.test(lines[j])){
        const buf=[]; while(j<lines.length&&!/^\s*$/.test(lines[j])&&!LI.test(lines[j])&&!BLOCK_START.test(lines[j])){ buf.push(lines[j].trim()); j++; }
        nested+=`<p>${inline(buf.join(" "))}</p>`; i=j; continue;
      }
      break;
    }
    items.push(`<li>${box}${inline(it)}${nested}</li>`);
  }
  const tag=ordered?"ol":"ul";
  return [`<${tag}${first!==1?` start="${first}"`:""}>${items.join("")}</${tag}>`, i];
}
function blocks(lines){
  const out=[]; let i=0;
  while(i<lines.length){
    const line=lines[i];
    if(/^\s*$/.test(line)){i++;continue;}
    if(FENCE.test(line)){
      const [html,next]=fenceHTML(lines,i);
      out.push(html); i=next; continue;
    }
    if(/^\|.*\|/.test(line) && i+1<lines.length && /^\|[\s:|-]+\|/.test(lines[i+1])){
      const rows=[];while(i<lines.length&&/^\|.*\|/.test(lines[i])){rows.push(lines[i]);i++;}
      out.push(tableHTML(rows));continue;
    }
    let m;
    if((m=line.match(/^(#{1,6})\s+(.*)$/))){out.push(`<h${m[1].length}>${inline(m[2])}</h${m[1].length}>`);i++;continue;}
    if(/^---+$/.test(line)){out.push("<hr>");i++;continue;}
    if(/^>\s?/.test(line)){
      const buf=[];while(i<lines.length&&/^>\s?/.test(lines[i])){buf.push(lines[i].replace(/^>\s?/,""));i++;}
      out.push(`<blockquote>${blocks(buf)}</blockquote>`);continue;
    }
    if(LI.test(line)){
      const [html,next]=listHTML(lines,i,liIndent(line));
      out.push(html); i=next; continue;
    }
    const buf=[line];i++;
    while(i<lines.length&&!/^\s*$/.test(lines[i])&&!/^[#>|-]/.test(lines[i])&&!/^(```|~~~)/.test(lines[i])&&!FENCE.test(lines[i])&&!LI.test(lines[i])){buf.push(lines[i]);i++;}
    out.push(`<p>${inline(buf.join(" "))}</p>`);
  }
  return out.join("\n");
}
const CSS = `
:root{--fg:#1a1d21;--muted:#5b6470;--line:#e3e7ec;--accent:#2b6cb0;--bg:#fff;--codebg:#f4f6f8;--th:#f7f9fb;}
*{box-sizing:border-box;}
body{font-family:-apple-system,"Segoe UI","Malgun Gothic","Apple SD Gothic Neo",Roboto,sans-serif;color:var(--fg);background:var(--bg);line-height:1.65;max-width:900px;margin:0 auto;padding:48px 40px;font-size:14.5px;-webkit-print-color-adjust:exact;print-color-adjust:exact;}
h1{font-size:26px;border-bottom:3px solid var(--accent);padding-bottom:12px;margin:0 0 8px;}
h2{font-size:20px;margin:34px 0 12px;padding-bottom:6px;border-bottom:1px solid var(--line);}
h3{font-size:16px;margin:22px 0 8px;color:#2d3540;}
p{margin:8px 0;} a{color:var(--accent);text-decoration:none;}
code{background:var(--codebg);padding:1.5px 5px;border-radius:4px;font-family:"SFMono-Regular",Consolas,monospace;font-size:0.88em;}
pre{background:var(--codebg);border:1px solid var(--line);border-radius:6px;padding:12px 14px;margin:14px 0;overflow-x:auto;line-height:1.5;}
pre code{background:none;padding:0;border-radius:0;font-size:0.86em;white-space:pre;}
hr{border:none;border-top:1px solid var(--line);margin:26px 0;}
blockquote{background:#fff8f0;border:1px solid #f0d9b8;border-left:4px solid #e08a2b;border-radius:6px;padding:12px 18px;margin:16px 0;}
blockquote p{margin:6px 0;}
table{border-collapse:collapse;width:100%;margin:14px 0;font-size:13px;}
th,td{border:1px solid var(--line);padding:7px 10px;text-align:left;vertical-align:top;}
/* Korean text: wrap at spaces, not between syllables; long code/paths may still break so one wide cell cannot starve its neighbours */
body{word-break:keep-all;overflow-wrap:anywhere;}
code{overflow-wrap:anywhere;}
th,td{min-width:5em;}
pre,pre code{word-break:normal;overflow-wrap:normal;}
th{background:var(--th);font-weight:600;} tbody tr:nth-child(even){background:#fafbfc;}
ul,ol{margin:8px 0 8px 4px;padding-left:22px;} li{margin:3px 0;}
input[type=checkbox]{margin-right:6px;}
@page{margin:16mm 14mm;}
@media print{body{padding:0;max-width:none;}h2,h3,h4{page-break-after:avoid;}blockquote,pre{page-break-inside:avoid;}table{page-break-inside:auto;}tr{page-break-inside:avoid;}thead{display:table-header-group;}pre{white-space:pre-wrap;}}
`;
// Reports quote untrusted source code. They need no script, network or form, so forbid all of it:
// even if an escaping bug slips through, injected markup cannot execute.
const CSP = "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'";
function convert(md, title){
  // Windows files: a BOM hides the first heading, and a trailing CR breaks headings, rules and tables.
  const body = blocks(md.replace(/^\uFEFF/,"").replace(/\r\n?/g,"\n").split("\n"));
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${CSP}"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title||"Report")}</title><style>${CSS}</style></head><body>${body}</body></html>`;
}
module.exports = { convert };

if(require.main === module){
  const [,, inPath, outPath, title] = process.argv;
  if(!inPath||!outPath){console.error('usage: node md2html.js <in.md> <out.html> "<title>"');process.exit(1);}
  const html = convert(fs.readFileSync(inPath,"utf8"), title);
  fs.writeFileSync(outPath, html);
  console.log("wrote", outPath, `(${html.length} bytes)`);
}
