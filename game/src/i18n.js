/**
 * Minimal i18n layer.
 *  - Source language is German; the German source string IS the key.
 *  - t('Deutscher Text')            -> German or English depending on the selected language
 *  - t('Noch {n} Schuss', { n: 3 }) -> with {placeholders}
 *  - In-world SIGNS are always English (written directly in source, not via t()).
 *  - Static HTML is translated by translateDOM() (matches trimmed text nodes / placeholder / title / aria-label).
 */
import ui from './i18n/en_ui.js';
import interaction from './i18n/en_interaction.js';
import computer from './i18n/en_computer.js';
import sector4 from './i18n/en_sector4.js';

const EN = { ...ui, ...interaction, ...computer, ...sector4 };
const KEY = 'protocol91_lang';
const listeners = new Set();
let lang = 'en';
try {
  const saved = localStorage.getItem(KEY);
  if (saved === 'en' || saved === 'de') lang = saved;
} catch { /* ignore */ }
if (typeof document !== 'undefined' && document.documentElement) {
  document.documentElement.lang = lang;
}

export function getLang() { return lang; }

export function setLang(l) {
  if (l !== 'de' && l !== 'en') return;
  lang = l;
  try { localStorage.setItem(KEY, l); } catch { /* ignore */ }
  document.documentElement.lang = l;
  translateDOM(document.body);
  listeners.forEach((fn) => fn(l));
}

export function onLangChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }

// Wildcard keys: '{*}' in a key matches any text (captured, itself translated) -> value uses {1},{2},...
const PATTERNS = [];
for (const k of Object.keys(EN)) {
  if (!k.includes('{*}')) continue;
  const rx = new RegExp('^' + k.split('{*}').map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('(.+?)') + '$', 's');
  PATTERNS.push([rx, EN[k]]);
}

export function t(de, vars) {
  if (typeof de !== 'string') return de;
  let s = de;
  if (lang === 'en') {
    if (EN[de] !== undefined) s = EN[de];
    else if (PATTERNS.length) {
      for (const [rx, val] of PATTERNS) {
        const m = de.match(rx);
        if (m) { s = val.replace(/\{(\d+)\}/g, (mm, i) => t(m[+i])); break; }
      }
    }
  }
  if (vars) s = s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] !== undefined ? vars[k] : m));
  return s;
}

const orig = new WeakMap(); // Text node / Element -> original German
const ATTRS = ['placeholder', 'title', 'aria-label', 'data-title', 'data-desc'];

export function translateDOM(root = document.body) {
  if (!root) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  let n = walker.currentNode;
  while (n) {
    if (n.nodeType === Node.TEXT_NODE) {
      if (!orig.has(n)) {
        const raw = n.nodeValue.trim().replace(/\s+/g, ' ');
        if (raw && (EN[raw] !== undefined)) orig.set(n, { de: raw, pre: n.nodeValue.match(/^\s*/)[0], post: n.nodeValue.match(/\s*$/)[0] });
      }
      const o = orig.get(n);
      if (o) n.nodeValue = o.pre + t(o.de) + o.post;
    } else if (n.nodeType === Node.ELEMENT_NODE) {
      for (const a of ATTRS) {
        if (!n.hasAttribute(a)) continue;
        let m = orig.get(n);
        if (!m) { m = {}; orig.set(n, m); }
        if (m[a] === undefined) m[a] = n.getAttribute(a);
        n.setAttribute(a, t(m[a]));
      }
    }
    n = walker.nextNode();
  }
}
