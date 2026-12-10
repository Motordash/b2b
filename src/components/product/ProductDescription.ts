import { defineComponent, h, type VNodeChild } from 'vue';

// Product descriptions can contain imported HTML. Rebuild only presentation elements,
// without copying scripts, inline handlers or the source page's styles into the portal.
const formatting = new Set([
  'p',
  'div',
  'span',
  'br',
  'b',
  'strong',
  'i',
  'em',
  'u',
  's',
  'small',
  'sub',
  'sup',
  'ul',
  'ol',
  'li',
  'dl',
  'dt',
  'dd',
  'blockquote',
  'table',
  'thead',
  'tbody',
  'tfoot',
  'th',
  'td',
  'tr',
  'caption',
  'pre',
  'code',
  'hr',
]);
const excluded = new Set([
  'script',
  'style',
  'iframe',
  'embed',
  'object',
  'svg',
  'math',
  'form',
  'template',
]);

// Work in an inert fragment. The editor never mounts markup or loads embedded images.
export function descriptionText(content: string) {
  const template = document.createElement('template');
  template.innerHTML = content;
  const fragment = template.content;
  fragment.querySelectorAll([...excluded].join(',')).forEach((node) => node.remove());
  fragment
    .querySelectorAll('p,div,h1,h2,h3,h4,h5,h6,li,tr,br,hr,blockquote,dt,dd')
    .forEach((node) => {
      node.after('\n');
    });
  fragment.querySelectorAll('td,th').forEach((node) => node.after(' '));
  return (fragment.textContent ?? '')
    .replace(/\u00a0/g, ' ')
    .replace(/ *\n\s*/g, '\n')
    .trim();
}

function webUrl(value: string | null) {
  if (!value) return;
  try {
    const url = new URL(value, document.baseURI);
    if (url.protocol === 'https:' || url.protocol === 'http:') return url.href;
  } catch {
    // Invalid source URLs are omitted while their accompanying text remains visible.
  }
}

function renderContent(node: Node): VNodeChild {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent;
  if (!(node instanceof Element)) return null;
  const tag = node.localName;
  if (excluded.has(tag)) return null;
  const children = Array.from(node.childNodes, renderContent);
  if (formatting.has(tag)) return h(tag, children);
  if (/^h[1-6]$/.test(tag)) return h('p', [h('strong', children)]);
  if (tag === 'a') {
    const href = webUrl(node.getAttribute('href'));
    if (href) return h('a', { href, class: 'underline underline-offset-2' }, children);
  }
  if (tag === 'img') {
    const src = webUrl(node.getAttribute('src'));
    if (src) return h('img', { src, alt: node.getAttribute('alt') || '', loading: 'lazy' });
  }
  return children;
}

export default defineComponent({
  name: 'ProductDescription',
  props: { content: { type: String, required: true } },
  setup(props) {
    return () => {
      const template = document.createElement('template');
      template.innerHTML = props.content;
      return h('div', Array.from(template.content.childNodes, renderContent));
    };
  },
});
