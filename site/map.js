// 地圖層：MapLibre GL JS + OpenFreeMap（免費、免 key）。
import * as maplibregl from './vendor/maplibre/maplibre-gl.mjs';
import { OPERATORS, STATUS, circlePolygon } from './logic.js';

const STYLE = 'https://tiles.openfreemap.org/styles/liberty';
const HIDDEN = /one_way|oneway|building-3d|shield|ne2_shaded|natural_earth/;
const COLORS = {
  background: ['background-color', '#f4f5f3'],
  water: ['fill-color', '#a8d5e8'],
  building: ['fill-color', '#e6e7e6'],
  park: ['fill-color', '#cdeaca'],
};
const empty = { type: 'FeatureCollection', features: [] };
const point = (p, properties = {}) => ({ type: 'Feature', properties, geometry: { type: 'Point', coordinates: [p.lng, p.lat] } });
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

async function loadStyle() {
  const res = await fetch(STYLE);
  if (!res.ok) throw new Error(`底圖樣式 HTTP ${res.status}`);
  const style = await res.json();
  style.layers = style.layers.filter((l) => !HIDDEN.test(l.id));
  for (const layer of style.layers) {
    if (COLORS[layer.id]) layer.paint = { ...layer.paint, [COLORS[layer.id][0]]: COLORS[layer.id][1] };
    if (JSON.stringify(layer.layout?.['text-field'] ?? '').includes('name')) {
      layer.layout['text-field'] = ['coalesce', ['get', 'name:zh-Hant'], ['get', 'name'], ['get', 'name_en']];
    }
  }
  return style;
}

function pinImage(color) {
  const canvas = document.createElement('canvas');
  canvas.width = 80; canvas.height = 96;
  const c = canvas.getContext('2d');
  c.scale(2, 2);
  c.shadowColor = '#0005'; c.shadowBlur = 5; c.shadowOffsetY = 2;
  c.fillStyle = '#fff';
  const shape = (inset) => {
    c.beginPath(); c.arc(20, 19, 16 - inset, Math.PI * 0.83, Math.PI * 0.17); c.lineTo(20, 44 - inset * 1.6); c.closePath(); c.fill();
  };
  shape(0);
  c.shadowColor = 'transparent'; c.fillStyle = color;
  shape(2.2);
  c.fillStyle = '#fff'; c.font = '700 18px system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillText('P', 20, 19.5);
  return c.getImageData(0, 0, 80, 96);
}

export async function createMap(container, center, { popupFor, onPopup }) {
  const map = new maplibregl.Map({
    container, style: await loadStyle(), center, zoom: 14.5, maxZoom: 19, dragRotate: false, pitchWithRotate: false, touchPitch: false,
    attributionControl: { compact: true },
    locale: { 'NavigationControl.ZoomIn': '放大', 'NavigationControl.ZoomOut': '縮小', 'Popup.Close': '關閉' },
  });
  // 版權文字預設收起，點 i 才展開；圖資授權要求保留這個入口
  const credit = container.querySelector('.maplibregl-ctrl-attrib');
  let creditOpened = false;
  credit.addEventListener('click', () => { creditOpened = true; }, { capture: true });
  new MutationObserver(() => {
    if (!creditOpened && credit.classList.contains('maplibregl-compact-show')) credit.classList.remove('maplibregl-compact-show');
    if (!creditOpened) credit.removeAttribute('open');
  }).observe(credit, { attributes: true, attributeFilter: ['class'] });
  credit.classList.remove('maplibregl-compact-show');
  map.touchZoomRotate.disableRotation();
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-right');
  await new Promise((resolve, reject) => {
    map.once('style.load', resolve);
    setTimeout(() => reject(new Error('底圖載入逾時')), 15000);
  });

  for (const [status, { color }] of Object.entries(STATUS)) map.addImage(`pin-${status}`, pinImage(color), { pixelRatio: 2 });
  for (const [op, { color }] of Object.entries(OPERATORS)) map.addImage(`pin-${op}`, pinImage(color), { pixelRatio: 2 });
  map.addSource('range', { type: 'geojson', data: empty });
  map.addSource('lots', { type: 'geojson', data: empty, cluster: true, clusterRadius: 46, clusterMaxZoom: 13 });
  map.addLayer({ id: 'range-fill', type: 'fill', source: 'range', paint: { 'fill-color': '#1a73e8', 'fill-opacity': 0.06 } });
  map.addLayer({ id: 'range-line', type: 'line', source: 'range', paint: { 'line-color': '#1a73e8', 'line-width': 1.5, 'line-opacity': 0.6 } });
  map.addLayer({ id: 'clusters', type: 'circle', source: 'lots', filter: ['has', 'point_count'], paint: {
    'circle-color': '#2f4a54', 'circle-radius': ['step', ['get', 'point_count'], 17, 10, 21, 30, 26],
    'circle-stroke-width': 5, 'circle-stroke-color': '#2f4a54', 'circle-stroke-opacity': 0.25 } });
  map.addLayer({ id: 'cluster-count', type: 'symbol', source: 'lots', filter: ['has', 'point_count'],
    layout: { 'text-field': ['get', 'point_count_abbreviated'], 'text-font': ['Noto Sans Bold'], 'text-size': 14, 'text-allow-overlap': true }, paint: { 'text-color': '#fff' } });
  map.addLayer({ id: 'pins', type: 'symbol', source: 'lots', filter: ['!', ['has', 'point_count']],
    layout: {
      'icon-image': ['concat', 'pin-', ['get', 'pin']], 'icon-anchor': 'bottom', 'icon-allow-overlap': true,
      'text-field': ['get', 'name'], 'text-font': ['Noto Sans Bold'], 'text-size': 13, 'text-anchor': 'top', 'text-offset': [0, 0.1], 'text-optional': true,
    },
    paint: { 'text-color': ['match', ['get', 'pin'], ...Object.entries({ ...STATUS, ...OPERATORS }).flatMap(([k, v]) => [k, v.color]), '#333'], 'text-halo-color': '#fff', 'text-halo-width': 2 } });

  let lots = new Map();
  let popup = null;
  const dot = document.createElement('div');
  dot.className = 'place-dot';
  const label = dot.appendChild(document.createElement('span'));
  const marker = new maplibregl.Marker({ element: dot });

  function openPopup(lot) {
    popup?.remove();
    const opened = new maplibregl.Popup({ offset: 44, maxWidth: '280px', focusAfterOpen: false }).setLngLat(lot).setDOMContent(popupFor(lot)).addTo(map);
    popup = opened;
    onPopup(lot.id);
    opened.on('close', () => { if (popup === opened) { popup = null; onPopup(null); } });
  }
  function focus(lot) {
    openPopup(lot);
    map.easeTo({ center: lot, zoom: Math.max(map.getZoom(), 15.5), offset: [0, innerWidth <= 760 ? Math.min(map.getContainer().clientHeight * 0.42, 200) : map.getContainer().clientHeight * 0.14], duration: calm ? 0 : 500 });
  }

  map.on('click', 'pins', (e) => focus(lots.get(e.features[0].properties.id)));
  map.on('click', 'clusters', async (e) => {
    const [feature] = e.features;
    const zoom = await map.getSource('lots').getClusterExpansionZoom(feature.properties.cluster_id);
    map.easeTo({ center: feature.geometry.coordinates, zoom: zoom + 0.3, duration: calm ? 0 : 500 });
  });
  for (const id of ['pins', 'clusters']) {
    map.on('mouseenter', id, () => { map.getCanvas().style.cursor = 'pointer'; });
    map.on('mouseleave', id, () => { map.getCanvas().style.cursor = ''; });
  }

  return {
    focus,
    getCenter: () => map.getCenter(),
    setLots(list) {
      popup?.remove();
      lots = new Map(list.map((l) => [l.id, l]));
      map.getSource('lots').setData({ type: 'FeatureCollection', features: list.map((l) => point(l, { id: l.id, name: l.name, pin: l.status === 'ok' ? l.op : l.status })) });
    },
    setPlace(place, name, radius) {
      map.getSource('range').setData(place ? circlePolygon(place, radius) : empty);
      if (!place) return marker.remove();
      label.textContent = name;
      marker.setLngLat(place).addTo(map);
    },
    fit(points) {
        const narrow = innerWidth <= 760;
      const bounds = new maplibregl.LngLatBounds();
      points.forEach((p) => bounds.extend(p));
      map.fitBounds(bounds, { padding: { top: narrow ? 175 : 110, bottom: narrow ? 60 : 50, left: 50, right: 50 }, maxZoom: 15.5, duration: calm ? 0 : 700 });
    },
  };
}
