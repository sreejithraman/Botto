import { sanitizeIcon, IconRejected } from './sanitize.js';
const ok = [
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 10.5 12 4l8 6.5V19a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 19Z"/><circle cx="12" cy="15" r="1" fill="currentColor"/></svg>',
  '<svg viewBox="0 0 24 24"><g><line x1="3" y1="3" x2="21" y2="21"/><polyline points="3,5 7,9 11,5"/></g><rect x="4" y="4" width="16" height="16" rx="2.5"/></svg>',
];
const bad = {
  script: '<svg viewBox="0 0 24 24"><script>alert(1)</script></svg>',
  onload: '<svg viewBox="0 0 24 24" ><path d="M0 0" onload="alert(1)"/></svg>',
  href: '<svg viewBox="0 0 24 24"><use href="#a"/></svg>',
  xlink: '<svg viewBox="0 0 24 24"><path d="M0 0" xlink:href="http://x"/></svg>',
  foreign: '<svg viewBox="0 0 24 24"><foreignObject><div/></foreignObject></svg>',
  style: '<svg viewBox="0 0 24 24"><path d="M0 0" style="fill:url(http://x)"/></svg>',
  styleEl: '<svg viewBox="0 0 24 24"><style>*{}</style></svg>',
  filter: '<svg viewBox="0 0 24 24"><path d="M0 0" filter="url(#f)"/></svg>',
  hexFill: '<svg viewBox="0 0 24 24"><path d="M0 0" fill="#f00"/></svg>',
  urlFill: '<svg viewBox="0 0 24 24"><path d="M0 0" fill="url(http://evil)"/></svg>',
  dLetters: '<svg viewBox="0 0 24 24"><path d="M0 0 javascript:alert(1)"/></svg>',
  entity: '<svg viewBox="0 0 24 24"><path d="M0&#32;0"/></svg>',
  comment: '<svg viewBox="0 0 24 24"><!-- x --><path d="M0 0"/></svg>',
  cdata: '<svg viewBox="0 0 24 24"><![CDATA[x]]></svg>',
  viewBox: '<svg viewBox="0 0 512 512"><path d="M0 0"/></svg>',
  text: '<svg viewBox="0 0 24 24">hi<path d="M0 0"/></svg>',
  textEl: '<svg viewBox="0 0 24 24"><text>A</text></svg>',
  unquoted: '<svg viewBox="0 0 24 24"><path d=M0/></svg>',
  singleQuote: "<svg viewBox=\"0 0 24 24\"><path d='M0 0'/></svg>",
  nested: '<svg viewBox="0 0 24 24"><g><g><path d="M0 0"/></g></g></svg>',
  inShape: '<svg viewBox="0 0 24 24"><path d="M0 0"><circle cx="1" cy="1" r="1"/></path></svg>',
  huge: '<svg viewBox="0 0 24 24"><path d="' + 'M0 0 '.repeat(500) + '"/></svg>',
  many: '<svg viewBox="0 0 24 24">' + '<circle cx="1" cy="1" r="1"/>'.repeat(13) + '</svg>',
  after: '<svg viewBox="0 0 24 24"><path d="M0 0"/></svg><script/>',
  empty: '<svg viewBox="0 0 24 24"></svg>',
  strokeW: '<svg viewBox="0 0 24 24"><path d="M0 0" stroke-width="9"/></svg>',
  noGeom: '<svg viewBox="0 0 24 24"><circle cx="1"/></svg>',
  html: '<img src=x onerror=alert(1)>',
  animate: '<svg viewBox="0 0 24 24"><animate attributeName="d"/></svg>',
};
let fail = 0;
for (const s of ok) { try { const out = sanitizeIcon(s); console.log('ok  ', out.length, 'bytes'); } catch (e) { fail++; console.log('FAIL ok-case rejected:', e.message); } }
for (const [k, s] of Object.entries(bad)) {
  try { sanitizeIcon(s); fail++; console.log('FAIL accepted', k); }
  catch (e) { if (!(e instanceof IconRejected)) { fail++; console.log('FAIL threw non-reject', k, e); } else console.log('rej ', k.padEnd(12), e.message); }
}
console.log(fail ? `${fail} FAILED` : 'all pass'); process.exit(fail ? 1 : 0);
