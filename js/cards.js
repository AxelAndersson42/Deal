// Card and small-element drawing. All text goes through textContent, never innerHTML.
import { CARDS, DISTRICTS, ACTIONS } from './engine.js';

export function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'style') el.style.cssText = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(9).filter((x) => x != null && x !== false));
  return el;
}

// 24x24 line drawings.
const ICONS = {
  tea: 'M4 9h13v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zM17 10h2a2 2 0 0 1 0 5h-2M8 3v3M12 3v3',
  noodle: 'M3 12h18a9 9 0 0 1-6 8H9a9 9 0 0 1-6-8zM8 12V4M12 12V4M16 3l-3 9',
  petal: 'M12 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM12 10c-3-3-2-7 0-7s3 4 0 7M12 14c-3 3-2 7 0 7s3-4 0-7M10 12c-3-3-7-2-7 0s4 3 7 0M14 12c3-3 7-2 7 0s-4 3-7 0',
  tinker: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 3v5M12 16v5M3 12h5M16 12h5M6 6l3 3M15 15l3 3M18 6l-3 3M9 15l-3 3',
  spice: 'M15 6c4 5-2 14-11 14 6-3 5-9 8-13M12 7c1-2 4-2 5 0M14 6c0-2 1-3 3-3',
  silk: 'M7 4h10M7 20h10M9 4v16M15 4v16M9 8l6 2M9 12l6 2M9 16l6 2',
  gem: 'M7 4h10l4 6-9 10L3 10zM3 10h18M9 10l3 10 3-10M9 10l3-6 3 6',
  moon: 'M18 14A8 8 0 1 1 10 4a7 7 0 0 0 8 10zM18 4v4M16 6h4',
  ferry: 'M3 15h18l-3 5H6zM7 15V9h9l2 6M10 9V4h3v5',
  wick: 'M12 3c4 5 5 7 5 10a5 5 0 0 1-10 0c0-3 1-5 5-10zM12 12c2 2 1 4 0 4s-2-2 0-4M8 21h8',
  takeover: 'M4 20V9l8-5 8 5v11zM9 20v-6h6v6M8 10h8',
  shutter: 'M4 4h16v16H4zM4 8h16M4 12h16M4 16h16M12 16v2',
  pinch: 'M8 12V5a1.500 1.500 0 0 1 3 0v6M11 11V4a1.500 1.500 0 0 1 3 0v7M14 11V6a1.500 1.500 0 0 1 3 0v8a7 7 0 0 1-12 5l-2-5c1-1 3-1 5 1',
  swap: 'M4 8h14l-4-4M20 16H6l4 4',
  debt: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6',
  festival: 'M4 20l5-13 8 8zM14 4v2M19 5l-2 2M20 11h-2M9 7c3 0 8 5 8 8',
  delivery: 'M4 8l8-4 8 4v9l-8 4-8-4zM4 8l8 4 8-4M12 12v9',
  lantern: 'M12 2v3M8 5h8M8 17h8M12 17v4M8 5c-4 4-4 8 0 12M16 5c4 4 4 8 0 12M12 5v12',
  stage: 'M9 18V5l10-2v13M9 18a2.500 2.500 0 1 1-5 0 2.500 2.500 0 0 1 5 0zM19 16a2.500 2.500 0 1 1-5 0 2.500 2.500 0 0 1 5 0z',
  rush: 'M13 2L5 14h6l-1 8 9-13h-6z',
  dues: 'M4 10h16l-2 10H6zM8 10a4 4 0 0 1 8 0M12 13v4M10 15h4',
  coin: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 9l3 3-3 3-3-3z',
  any: 'M12 3l2.500 6 6.500.500-5 4 1.500 6.500L12 16.500 6.500 20 8 13.500l-5-4L9.500 9z',
};
export function icon(name) {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(NS, 'path');
  path.setAttribute('d', ICONS[name]);
  svg.append(path);
  return svg;
}

const tint = (color) => `var(--${color})`;
const stripes = (colors) => {
  const step = 100 / colors.length;
  return `linear-gradient(100deg, ${colors.map((c, i) => `${tint(c)} ${i * step}% ${(i + 1) * step}%`).join(', ')})`;
};

export function describe(id) {
  const c = CARDS[id];
  if (c.type === 'coin') return `Worth ${c.value} in your bank.`;
  if (c.type === 'dues') {
    return c.any ? 'Collect dues for any one of your districts.'
      : `Collect dues for your ${c.colors.map((k) => DISTRICTS[k].name).join(' or ')}.`;
  }
  if (c.type === 'action') return ACTIONS[c.kind].text;
  if (c.any) return "Fits any district. Has no value, so it can't be used to pay. Needs a proper stall beside it to count.";
  if (c.wild) return `Belongs to ${c.colors.map((k) => DISTRICTS[k].name).join(' or ')}. Move it for free on your turn.`;
  const d = DISTRICTS[c.colors[0]];
  return `${d.name}. Dues by number of stalls: ${d.dues.join(', ')}.`;
}

export function cardEl(id, { as, small, selected, onclick, disabled } = {}) {
  const c = CARDS[id];
  const pic = c.type === 'coin' ? 'coin' : c.type === 'dues' ? 'dues' : c.type === 'action' ? c.kind : c.any ? 'any' : as ?? c.colors[0];
  const bg = c.type === 'stall' || c.type === 'dues' ? (c.colors.length === 1 ? tint(c.colors[0]) : stripes(as && c.wild && !c.any ? [as, ...c.colors.filter((k) => k !== as)] : c.colors)) : null;
  let foot = null;
  if (c.type === 'stall' && !c.any) {
    const k = as ?? c.colors[0];
    foot = c.wild
      ? h('span', { class: 'foot' }, c.colors.map((x) => DISTRICTS[x].name).join(' / '))
      : h('span', { class: 'foot' }, DISTRICTS[k].name, h('b', { class: 'steps' }, DISTRICTS[k].dues.join(' · ')));
  } else if (c.type === 'dues') {
    foot = h('span', { class: 'foot' }, c.any ? 'Any district' : c.colors.map((x) => DISTRICTS[x].name).join(' / '));
  } else if (c.any) foot = h('span', { class: 'foot' }, 'Any district');
  return h(onclick ? 'button' : 'div', {
    class: `card ${c.type}${small ? ' small' : ''}${selected ? ' selected' : ''}`,
    type: onclick && 'button', onclick, disabled,
    'aria-pressed': selected == null ? null : String(selected),
    title: `${c.name}. ${describe(id)}`, 'data-card': id,
  },
  h('span', { class: 'awning', style: bg && `background:${bg}` }, icon(pic)),
  h('span', { class: 'value' }, c.type === 'coin' ? '' : String(c.value)),
  h('span', { class: 'name' }, c.type === 'coin' ? h('b', { class: 'big' }, String(c.value)) : c.name),
  foot);
}
