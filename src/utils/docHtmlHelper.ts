import type { TextBoxItem } from '../types';

const ALLOWED_TAGS = new Set([
  'P',
  'DIV',
  'H1',
  'H2',
  'H3',
  'BR',
  'B',
  'STRONG',
  'SPAN',
  'FONT',
  'UL',
  'OL',
  'LI',
]);

/**
 * Word風エディタのHTMLから危険なタグや位置ズレ原因になる固定pxスタイルを除去して正規化する
 */
export function sanitizeDocHtml(rawHtml: string): string {
  if (!rawHtml || !rawHtml.trim()) return '';
  if (typeof DOMParser === 'undefined') return rawHtml;

  const parser = new DOMParser();
  const doc = parser.parseFromString(rawHtml, 'text/html');

  const cleanNode = (node: Node): void => {
    const children = Array.from(node.childNodes);
    for (const child of children) {
      if (child.nodeType === Node.ELEMENT_NODE) {
        const el = child as HTMLElement;
        if (!ALLOWED_TAGS.has(el.tagName)) {
          // テキスト中身だけ残してタグを剥がす
          while (el.firstChild) {
            node.insertBefore(el.firstChild, el);
          }
          node.removeChild(el);
          continue;
        }

        // <font color="..."> を <span style="color: ..."> に寄せるか安全属性のみ許可
        const colorStyle = el.style?.color || el.getAttribute('color') || '';
        const fontWeight = el.style?.fontWeight || '';

        // 全属性を一度クリアし、安全な色・太字のみ再付与（外部コピペによるfont-size固定ズレを防止）
        for (const attr of Array.from(el.attributes)) {
          el.removeAttribute(attr.name);
        }

        if (colorStyle) {
          el.style.color = colorStyle;
        }
        if (fontWeight === 'bold' || Number(fontWeight) >= 600) {
          el.style.fontWeight = '700';
        }

        cleanNode(el);
      } else if (child.nodeType !== Node.TEXT_NODE) {
        node.removeChild(child);
      }
    }
  };

  cleanNode(doc.body);
  return doc.body.innerHTML;
}

/**
 * HTML文字列から検索・プレビュー用のプレーンテキストを抽出する
 */
export function htmlToPlainText(html?: string): string {
  if (!html) return '';
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|h1|h2|h3|li)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/**
 * 旧 textBoxes データのみを持つページがあった場合に Word風 docHtml へ自然に変換する
 */
export function legacyTextBoxesToHtml(textBoxes?: TextBoxItem[]): string {
  if (!textBoxes || textBoxes.length === 0) return '';
  const sorted = [...textBoxes].sort((a, b) => a.y - b.y || a.x - b.x);
  return sorted
    .filter((tb) => tb.text.trim())
    .map((tb) => {
      const safe = escapeHtml(tb.text).replace(/\n/g, '<br>');
      if (tb.fontSize >= 26) {
        return `<h1>${safe}</h1>`;
      }
      if (tb.fontSize >= 21) {
        return `<p><span style="color: ${tb.color}; font-weight: 700;">${safe}</span></p>`;
      }
      return `<p><span style="color: ${tb.color};">${safe}</span></p>`;
    })
    .join('');
}
