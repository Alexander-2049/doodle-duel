// Builds a provisional docs/report/report.pdf from report-draft.md: classic layout (A4, Times New Roman 12 pt,
// 1.5 line spacing, margins 30/15/20/20 mm, numbered pages), title page, contents, figures from changes/assets.
// When the TSI template arrives, only the styles and the title page below change; the text stays in Markdown.
// Run: node docs/report/build-report.mjs [--png <dir>]   (no dependencies besides Playwright)
import { chromium } from '@playwright/test'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const md = readFileSync(join(here, 'report-draft.md'), 'utf8').replace(/\r\n/g, '\n')

// ---- A small Markdown converter for the subset the draft uses ------------------------------------------------
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
function inline(s) {
  const code = []
  // Code spans are taken out before escaping and escaped once when put back.
  s = esc(s.replace(/`([^`]+)`/g, (_, c) => `\u0000${code.push(c) - 1}\u0000`))
  s = s
    .replace(/\*\*\[([^\]]+)\]\*\*/g, '<mark>[$1]</mark>') // **[placeholder]**: still to fill in
    .replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, '<a href="$2">$1</a>')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1') // repository-relative links: text only on paper
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*\w])_([^_]+)_(?=[^\w]|$)/g, '$1<em>$2</em>')
    .replace(/(https?:\/\/[^\s<]+[^\s<.,)])/g, (u, _1, off, all) =>
      all[off - 1] === '"' ? u : `<a href="${u}">${u}</a>`,
    )
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${esc(code[Number(i)])}</code>`)
}

function toHtml(src) {
  const lines = src.split('\n')
  const out = []
  const headings = []
  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    if (!line.trim() || line.trim() === '---') {
      i++
      continue
    }
    const h = line.match(/^(#{2,3}) (.*)$/)
    if (h) {
      const level = h[1].length
      const text = h[2]
      const id = `h${headings.length}`
      headings.push({ level, text, id })
      const numbered = /^\d/.test(text) ? '' : ' class="unnumbered"'
      out.push(`<h${level} id="${id}"${level === 2 ? numbered : ''}>${inline(text)}</h${level}>`)
      i++
      continue
    }
    if (line.startsWith('|')) {
      const rows = []
      while (i < lines.length && lines[i].startsWith('|')) rows.push(lines[i++])
      const cells = (r) =>
        r
          .slice(1, -1)
          .split('|')
          .map((c) => c.trim())
      const [head, , ...body] = rows
      out.push(
        `<table><thead><tr>${cells(head)
          .map((c) => `<th>${inline(c)}</th>`)
          .join('')}</tr></thead><tbody>` +
          body
            .map(
              (r) =>
                `<tr>${cells(r)
                  .map((c) => `<td>${inline(c)}</td>`)
                  .join('')}</tr>`,
            )
            .join('') +
          '</tbody></table>',
      )
      continue
    }
    if (/^(\d+\.|-) /.test(line)) {
      // One level of nested "  - " lists; other indented lines continue the item (or sub-item) before them.
      const ordered = /^\d+\./.test(line)
      const items = []
      while (i < lines.length && (/^(\d+\.|-) /.test(lines[i]) || /^ {2,}\S/.test(lines[i]))) {
        const l = lines[i++]
        const last = items[items.length - 1]
        if (/^ {2,}- /.test(l)) last.sub.push(l.replace(/^ +- /, ''))
        else if (/^ {2,}\S/.test(l)) {
          if (last.sub.length) last.sub[last.sub.length - 1] += ' ' + l.trim()
          else last.text += ' ' + l.trim()
        } else items.push({ text: l.replace(/^(\d+\.|-) /, ''), sub: [] })
      }
      const tag = ordered ? 'ol' : 'ul'
      const li = (it) =>
        `<li>${inline(it.text)}${it.sub.length ? `<ul>${it.sub.map((x) => `<li>${inline(x)}</li>`).join('')}</ul>` : ''}</li>`
      out.push(`<${tag}>${items.map(li).join('')}</${tag}>`)
      continue
    }
    const para = []
    while (i < lines.length && lines[i].trim() && !/^(#{2,3} |\||(\d+\.|-) |---$)/.test(lines[i]))
      para.push(lines[i++])
    out.push(`<p>${inline(para.join(' '))}</p>`)
  }
  return { html: out.join('\n'), headings }
}

// ---- The document ----------------------------------------------------------------------------------------------
const body = md.slice(md.indexOf('## Annotation')) // the draft's notes and title-page fields are above it
const { html, headings } = toHtml(body)
const asset = (f) => pathToFileURL(resolve(here, '../../changes/assets', f)).href
const figures = [
  [
    '17-02-rehearsal-drawing-40.png',
    'The projector during a round: live wall, pencil timer, tech HUD (40 participants)',
  ],
  ['04-04-host-lobby-4x3.png', 'The host lobby with the room code and the QR code'],
  ['06-01-phone-drawing.png', 'A phone during the drawing phase', 'phone'],
  ['07-01-phone-duel.png', 'Anonymous duel voting on a phone', 'phone'],
  ['07-06-host-crown-flight.png', 'A rare event: the crown flies to the new leader'],
  ['14-05-host-reveal.png', 'Telephone mode: a chain revealed on the projector'],
  ['15-02-pack-editor.png', 'The theme pack editor'],
  ['11-02-host-final-gallery.png', 'Gallery with stroke-by-stroke replay'],
]
const existing = new Set((await import('node:fs')).readdirSync(resolve(here, '../../changes/assets')))
const figureHtml = figures
  .filter(([f]) => existing.has(f))
  .map(
    ([f, caption, kind], n) =>
      `<figure class="${kind ?? ''}"><img src="${asset(f)}" alt="${esc(caption)}"><figcaption>Figure A.${n + 1}. ${esc(caption)}</figcaption></figure>`,
  )
  .join('\n')

const toc = headings
  .filter((h) => h.level === 2 || /^\d/.test(h.text))
  .map((h) => `<li class="l${h.level}"><a href="#${h.id}">${inline(h.text)}</a></li>`)
  .join('')

const page = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Doodle Duel: course report</title>
<style>
  @page { size: A4; margin: 20mm 15mm 20mm 30mm; }
  body { font-family: 'Times New Roman', Times, serif; font-size: 12pt; line-height: 1.5; color: #000; text-align: justify; hyphens: auto; }
  h2 { font-size: 14pt; text-transform: uppercase; margin: 0 0 12pt; break-before: page; text-align: left; }
  h3 { font-size: 12pt; margin: 14pt 0 6pt; text-align: left; break-after: avoid; }
  p { margin: 0 0 6pt; text-indent: 1.25cm; }
  ul, ol { margin: 0 0 6pt; padding-left: 1.25cm; }
  li ul { margin: 0; padding-left: 0.8cm; list-style: '– '; }
  li { margin: 0; }
  table { width: 100%; border-collapse: collapse; margin: 6pt 0 10pt; font-size: 10.5pt; line-height: 1.25; text-align: left; break-inside: avoid; }
  th, td { border: 0.75pt solid #000; padding: 3pt 5pt; vertical-align: top; }
  th { background: #eee; }
  code { font-family: 'Courier New', monospace; font-size: 10pt; }
  a { color: inherit; text-decoration: none; }
  mark { background: #fff2a8; }
  .title { height: 250mm; display: flex; flex-direction: column; text-align: center; text-indent: 0; }
  .title p { text-indent: 0; margin: 0; }
  .title .inst { font-size: 14pt; font-weight: bold; text-transform: uppercase; }
  .title .mid { margin: auto 0; }
  .title .kind { font-size: 14pt; }
  .title h1 { font-size: 20pt; margin: 10pt 0; }
  .title .people { align-self: flex-end; text-align: left; margin-bottom: 30mm; }
  .toc { break-before: page; }
  .toc h2 { break-before: avoid; }
  .toc ol { list-style: none; padding: 0; }
  .toc .l3 { padding-left: 1cm; }
  figure { margin: 8pt 0 12pt; text-align: center; break-inside: avoid; }
  figure img { max-width: 100%; max-height: 105mm; border: 0.5pt solid #999; }
  figure.phone img { max-height: 120mm; }
  figcaption { font-size: 11pt; margin-top: 4pt; text-align: center; }
  h2 + p, h3 + p { text-indent: 1.25cm; }
</style></head><body>
<section class="title">
  <p class="inst">Transport and Telecommunication Institute</p>
  <p>Faculty of Engineering</p>
  <div class="mid">
    <p class="kind">Course “Web Programming” · Final project report</p>
    <h1>Doodle Duel: a live multiplayer drawing game for a projector and phones</h1>
  </div>
  <div class="people">
    <p>Author: <strong>Aleksandrs Ahiļčenoks</strong></p>
    <p>Lecturer: <mark>[name]</mark></p>
  </div>
  <p>Riga, 2026</p>
</section>
<section class="toc"><h2 class="unnumbered">Contents</h2><ol>${toc}<li class="l2"><a href="#figs">Appendix A. Screenshots</a></li></ol></section>
${html}
<h2 id="figs" class="unnumbered">Appendix A. Screenshots</h2>
${figureHtml}
</body></html>`

const htmlPath = join(here, 'report.html')
writeFileSync(htmlPath, page)
const browser = await chromium.launch()
const tab = await browser.newPage()
await tab.goto(pathToFileURL(htmlPath).href)
await tab.waitForLoadState('networkidle')
const broken = await tab.evaluate(() => [...document.images].filter((i) => !i.naturalWidth).map((i) => i.src))
if (broken.length) throw new Error(`Missing images: ${broken.join(', ')}`)
await tab.pdf({
  path: join(here, 'report.pdf'),
  format: 'A4',
  printBackground: true,
  displayHeaderFooter: true,
  headerTemplate: '<span></span>',
  footerTemplate:
    '<div style="width:100%;text-align:center;font:10pt \'Times New Roman\'"><span class="pageNumber"></span></div>',
  margin: { top: '20mm', bottom: '20mm', left: '30mm', right: '15mm' },
})
const png = process.argv.includes('--png') ? resolve(process.argv[process.argv.indexOf('--png') + 1]) : null
if (png) {
  mkdirSync(png, { recursive: true })
  await tab.setViewportSize({ width: 794, height: 1123 })
  await tab.emulateMedia({ media: 'print' })
  await tab.screenshot({ path: join(png, 'report-full.png'), fullPage: true })
}
console.log('report.pdf written; figures:', figureHtml.split('<figure').length - 1)
await browser.close()
