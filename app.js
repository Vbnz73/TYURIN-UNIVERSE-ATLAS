const SVG_NS = 'http://www.w3.org/2000/svg';
const DATA_URL = 'data/locations.json';

const TYPE_LABELS = {
  celestial_body: 'Небесное тело',
  settlement_or_zone: 'Поселение / зона',
  station_or_ship: 'Станция / корабль',
  sector_or_cluster: 'Сектор / кластер',
  network_or_psychic_object: 'Сетевой / психический объект',
  plan_or_hypothesis: 'План / гипотеза'
};

const TYPE_COLORS = {
  celestial_body: 'var(--type-celestial)',
  settlement_or_zone: 'var(--type-settlement)',
  station_or_ship: 'var(--type-station)',
  sector_or_cluster: 'var(--type-sector)',
  network_or_psychic_object: 'var(--type-network)',
  plan_or_hypothesis: 'var(--type-plan)'
};

const STATUS_LABELS = {
  'VERIFIED SOURCE FACT': 'Подтверждённый факт источника',
  'PARTIALLY VERIFIED': 'Подтверждено частично',
  'CHARACTER CLAIM / TESTIMONY': 'Утверждение / свидетельство персонажа',
  'INTERPRETATION / HYPOTHESIS': 'Интерпретация / гипотеза',
  'UNVERIFIED / OPEN': 'Не установлено / открытый вопрос',
  'ADAPTATION': 'Предложение для адаптации, не канон'
};

const STATUS_DESCRIPTIONS = {
  'VERIFIED SOURCE FACT': 'Сведения прямо заданы в романе.',
  'PARTIALLY VERIFIED': 'Подтверждено частично — часть деталей требует уточнения.',
  'CHARACTER CLAIM / TESTIMONY': 'Информация зависит от свидетельства персонажа.',
  'INTERPRETATION / HYPOTHESIS': 'Интерпретация или гипотеза, не подтверждённая как факт.',
  'UNVERIFIED / OPEN': 'Не установлено — не достраивается выдумкой.',
  'ADAPTATION': 'Предложение для адаптации, не канон.'
};

const STATUS_COLORS = {
  'VERIFIED SOURCE FACT': 'var(--status-verified)',
  'PARTIALLY VERIFIED': 'var(--status-partial)',
  'CHARACTER CLAIM / TESTIMONY': 'var(--status-testimony)',
  'INTERPRETATION / HYPOTHESIS': 'var(--status-hypothesis)',
  'UNVERIFIED / OPEN': 'var(--status-unverified)',
  'ADAPTATION': 'var(--status-adaptation)'
};

let locations = [];
let byId = {};
let currentView = 'solar_system';
let selectedId = null;
let searchQuery = '';
let activeTypes = new Set();
let mapViewport = null;
let mapScale = 1;
let mapX = 0;
let mapY = 0;
let panPointer = null;
let suppressMapClick = false;

const els = {
  svg: document.getElementById('mapSvg'),
  viewTitle: document.getElementById('viewTitle'),
  viewNotice: document.getElementById('viewNotice'),
  list: document.getElementById('listLocations'),
  emptyList: document.getElementById('emptyList'),
  cardWrap: document.getElementById('cardWrap'),
  cardEmpty: document.getElementById('cardEmpty'),
  card: document.getElementById('card'),
  btnBack: document.getElementById('btnBack'),
  btnCloseCard: document.getElementById('btnCloseCard'),
  inpSearch: document.getElementById('inpSearch'),
  chipFilter: document.getElementById('chipFilter'),
  btnClearFilter: document.getElementById('btnClearFilter'),
  btnZoomIn: document.getElementById('btnZoomIn'),
  btnZoomOut: document.getElementById('btnZoomOut'),
  btnZoomReset: document.getElementById('btnZoomReset')
};

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text === null || text === undefined ? '' : String(text);
  return div.innerHTML;
}

function loadData() {
  const embedded = document.getElementById('embedded-locations');
  const embeddedData = embedded ? JSON.parse(embedded.textContent) : null;

  return fetch(DATA_URL)
    .then((response) => {
      if (!response.ok) throw new Error('HTTP ' + response.status);
      return response.json();
    })
    .catch((err) => {
      // fetch к file:// не работает в некоторых браузерах (CORS).
      // Резервный вариант — встроенные данные в index.html.
      if (embeddedData) {
        console.warn('Не удалось загрузить data/locations.json (' + err.message + '), используются встроенные данные.');
        return embeddedData;
      }
      throw err;
    })
    .then((data) => {
      locations = data.locations || [];
      byId = {};
      locations.forEach((loc) => { byId[loc.id] = loc; });
      buildFilters();
      renderAll();
    })
    .catch((err) => {
      console.error(err);
      const wrap = document.getElementById('mapWrap');
      wrap.insertAdjacentHTML('beforeend', `<div class="empty error" style="padding:14px">${escapeHtml(err.message)}</div>`);
    });
}

function init() {
  // Единый обработчик на SVG: выбор работает при нажатии на маркер,
  // его фигуру, подпись или прозрачную область попадания.
  const activateMarkerFromEvent = (event) => {
    let node = event.target;
    while (node && node !== els.svg) {
      if (node.classList && node.classList.contains('marker') && node.dataset.id) {
        selectLocation(node.dataset.id);
        return true;
      }
      node = node.parentNode;
    }

    // Запасной способ: ищем ближайший маркер по экранным координатам.
    // Это помогает, если браузер отдаёт событие не тому SVG-подэлементу.
    const markers = [...els.svg.querySelectorAll('g.marker')];
    let nearest = null;
    let nearestDistance = Infinity;
    markers.forEach((marker) => {
      const rect = marker.getBoundingClientRect();
      const x = Math.max(rect.left, Math.min(event.clientX, rect.right));
      const y = Math.max(rect.top, Math.min(event.clientY, rect.bottom));
      const distance = Math.hypot(event.clientX - x, event.clientY - y);
      if (distance < nearestDistance) {
        nearestDistance = distance;
        nearest = marker;
      }
    });
    if (nearest && nearestDistance <= 28 && nearest.dataset.id) {
      selectLocation(nearest.dataset.id);
      return true;
    }
    return false;
  };

  els.svg.addEventListener('click', (event) => {
    if (suppressMapClick) {
      suppressMapClick = false;
      event.preventDefault();
      return;
    }
    activateMarkerFromEvent(event);
  });

  // Перемещение карты начинается только на свободном фоне, не на маркере.
  els.svg.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || (event.target.closest && event.target.closest('.marker'))) return;
    const point = svgPointFromEvent(event);
    if (!point) return;
    panPointer = { id: event.pointerId, x: point.x, y: point.y, moved: false };
    els.svg.setPointerCapture(event.pointerId);
  });
  els.svg.addEventListener('pointermove', (event) => {
    if (!panPointer || panPointer.id !== event.pointerId) return;
    const point = svgPointFromEvent(event);
    if (!point) return;
    const dx = point.x - panPointer.x;
    const dy = point.y - panPointer.y;
    if (Math.abs(dx) + Math.abs(dy) > 1) panPointer.moved = true;
    mapX += dx;
    mapY += dy;
    panPointer.x = point.x;
    panPointer.y = point.y;
    applyMapTransform();
  });
  const finishPan = (event) => {
    if (!panPointer || panPointer.id !== event.pointerId) return;
    if (panPointer.moved) suppressMapClick = true;
    panPointer = null;
  };
  els.svg.addEventListener('pointerup', finishPan);
  els.svg.addEventListener('pointercancel', finishPan);
  els.svg.addEventListener('wheel', (event) => {
    event.preventDefault();
    zoomAt(event.deltaY < 0 ? 1.15 : 1 / 1.15, event);
  }, { passive: false });

  els.btnZoomIn.addEventListener('click', () => zoomAt(1.25));
  els.btnZoomOut.addEventListener('click', () => zoomAt(1 / 1.25));
  els.btnZoomReset.addEventListener('click', resetMapView);
  loadData();
}

function buildFilters() {
  const types = [...new Set(locations.map((l) => l.type))].sort();
  const group = els.chipFilter;
  types.forEach((t) => {
    const inputId = 'filt-' + t;
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.id = inputId;
    input.value = t;
    input.addEventListener('change', () => {
      const allInputs = group.querySelectorAll('input');
      allInputs.forEach((inp) => {
        const label = inp.nextElementSibling;
        if (label && label.classList.contains('chip')) {
          label.classList.toggle('chip-active', inp.checked);
        }
      });
      activeTypes = new Set([...group.querySelectorAll('input:checked')].map((i) => i.value));
      renderAll();
    });
    const label = document.createElement('label');
    label.htmlFor = inputId;
    label.className = 'chip';
    label.textContent = TYPE_LABELS[t] || t;
    group.appendChild(input);
    group.appendChild(label);
  });

  els.inpSearch.addEventListener('input', (e) => {
    searchQuery = e.target.value.toLowerCase();
    renderAll();
  });

  els.btnClearFilter.addEventListener('click', () => {
    group.querySelectorAll('input').forEach((i) => {
      i.checked = false;
      const label = i.nextElementSibling;
      if (label && label.classList.contains('chip')) {
        label.classList.remove('chip-active');
      }
    });
    activeTypes = new Set();
    renderAll();
  });

  els.btnBack.addEventListener('click', () => {
    currentView = 'solar_system';
    selectedId = null;
    renderMap('solar_system');
    renderList();
    showCardEmpty();
  });

  els.btnCloseCard.addEventListener('click', () => {
    selectedId = null;
    renderList();
    renderMap(currentView);
    showCardEmpty();
  });
}

function matchesFilters(loc) {
  const haystack = (loc.name + ' ' + (loc.region || '') + ' ' + (loc.summary || '')).toLowerCase();
  const textMatch = !searchQuery || haystack.includes(searchQuery);
  const typeMatch = activeTypes.size === 0 || activeTypes.has(loc.type);
  return textMatch && typeMatch;
}

function visibleLocations() {
  return locations.filter(matchesFilters);
}

function renderAll() {
  renderList();
  renderMap(currentView);
  if (selectedId && byId[selectedId]) {
    renderCard(byId[selectedId]);
  } else {
    showCardEmpty();
  }
}

function renderList() {
  const items = visibleLocations().sort((a, b) => {
    const ra = (a.region || '').localeCompare(b.region || '');
    if (ra !== 0) return ra;
    return a.name.localeCompare(b.name);
  });

  els.list.innerHTML = '';
  if (items.length === 0) {
    els.emptyList.hidden = false;
    return;
  }
  els.emptyList.hidden = true;

  items.forEach((loc) => {
    const li = document.createElement('li');
    li.className = 'loc-item' + (selectedId === loc.id ? ' selected' : '');
    li.dataset.id = loc.id;
    li.tabIndex = 0;
    li.setAttribute('role', 'option');
    li.setAttribute('aria-selected', selectedId === loc.id ? 'true' : 'false');
    li.innerHTML =
      '<span class="loc-marker" style="--c:' + (TYPE_COLORS[loc.type] || 'var(--text-2)') + '"></span>' +
      '<div class="loc-info">' +
      '<div class="loc-name">' + escapeHtml(loc.name) + '</div>' +
      '<div class="loc-meta">' + escapeHtml(loc.region || '') + ' · ' + escapeHtml(TYPE_LABELS[loc.type] || loc.type) + '</div>' +
      '</div>';
    li.addEventListener('click', () => selectLocation(loc.id));
    li.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') selectLocation(loc.id);
    });
    els.list.appendChild(li);
  });
}

function renderMap(view) {
  const changedView = currentView !== view;
  currentView = view;
  if (changedView) resetMapView();
  els.svg.innerHTML = '';
  els.svg.setAttribute('viewBox', view === 'jupiter' ? '0 0 1000 700' : '0 0 1200 760');
  mapViewport = document.createElementNS(SVG_NS, 'g');
  mapViewport.setAttribute('id', 'mapViewport');
  els.svg.appendChild(mapViewport);
  els.viewTitle.textContent = view === 'jupiter' ? 'Увеличенная схема — система Юпитера' : 'Схема Солнечной системы';
  els.viewNotice.textContent = 'Схема условная, не в масштабе. Положение объектов — ориентировочное. Используйте колесо мыши для масштаба и перетаскивание для перемещения.';

  if (view === 'solar_system') drawSolarSystem(mapViewport);
  else if (view === 'jupiter') drawJupiter(mapViewport);
  applyMapTransform();
}

function svgPointFromEvent(event) {
  const matrix = els.svg.getScreenCTM();
  if (!matrix) return null;
  const point = els.svg.createSVGPoint();
  point.x = event.clientX;
  point.y = event.clientY;
  return point.matrixTransform(matrix.inverse());
}

function applyMapTransform() {
  if (mapViewport) mapViewport.setAttribute('transform', `translate(${mapX} ${mapY}) scale(${mapScale})`);
  els.svg.style.cursor = panPointer ? 'grabbing' : 'grab';
}

function zoomAt(factor, event = null) {
  if (!mapViewport) return;
  const point = event ? svgPointFromEvent(event) : {
    x: els.svg.viewBox.baseVal.x + els.svg.viewBox.baseVal.width / 2,
    y: els.svg.viewBox.baseVal.y + els.svg.viewBox.baseVal.height / 2
  };
  if (!point) return;
  const next = Math.max(0.55, Math.min(4, mapScale * factor));
  const ratio = next / mapScale;
  mapX = point.x - (point.x - mapX) * ratio;
  mapY = point.y - (point.y - mapY) * ratio;
  mapScale = next;
  applyMapTransform();
}

function resetMapView() {
  mapScale = 1;
  mapX = 0;
  mapY = 0;
  applyMapTransform();
}

function drawSolarSystem(svg) {
  const cx = 600, cy = 380;

  const sun = document.createElementNS(SVG_NS, 'circle');
  sun.setAttribute('cx', cx);
  sun.setAttribute('cy', cy);
  sun.setAttribute('r', 25);
  sun.setAttribute('class', 'sun');
  svg.appendChild(sun);

  const sunLabel = document.createElementNS(SVG_NS, 'text');
  sunLabel.setAttribute('x', cx);
  sunLabel.setAttribute('y', cy - 38);
  sunLabel.setAttribute('text-anchor', 'middle');
  sunLabel.style.setProperty('fill', 'var(--text-2)');
  sunLabel.style.setProperty('font-size', '18');
  sunLabel.style.setProperty('font-weight', '700');
  sunLabel.textContent = 'Солнце';
  svg.appendChild(sunLabel);

  [105, 145, 185, 275, 375, 485].forEach((r) => {
    const ring = document.createElementNS(SVG_NS, 'ellipse');
    ring.setAttribute('cx', cx);
    ring.setAttribute('cy', cy);
    ring.setAttribute('rx', r);
    ring.setAttribute('ry', r * 0.52);
    ring.setAttribute('fill', 'none');
    ring.setAttribute('stroke', 'var(--border)');
    ring.setAttribute('stroke-dasharray', '3,3');
    ring.setAttribute('stroke-width', '1');
    svg.appendChild(ring);
  });

  drawMapText(svg, 150, 610, 'Меркурий', false);
  drawMapText(svg, 290, 610, 'Марс', false);
  drawMapText(svg, 480, 120, 'Астероидный пояс', false);
  drawMapText(svg, 700, 610, 'Юпитер', false);
  drawMapText(svg, 880, 610, 'Сатурн', false);
  drawMapText(svg, 1040, 120, 'Сетевые и психические области', false);

  visibleLocations()
    .filter((l) => l.map && l.map.view === 'solar_system')
    .forEach((l) => drawMarker(svg, l));
}

function drawJupiter(svg) {
  const cx = 500, cy = 350;

  const jupiter = document.createElementNS(SVG_NS, 'circle');
  jupiter.setAttribute('cx', cx);
  jupiter.setAttribute('cy', cy);
  jupiter.setAttribute('r', 72);
  jupiter.style.setProperty('fill', 'var(--type-celestial)');
  jupiter.style.setProperty('opacity', '0.85');
  svg.appendChild(jupiter);

  const jLabel = document.createElementNS(SVG_NS, 'text');
  jLabel.setAttribute('x', cx);
  jLabel.setAttribute('y', cy + 4);
  jLabel.setAttribute('text-anchor', 'middle');
  jLabel.style.setProperty('fill', '#ffffff');
  jLabel.style.setProperty('font-size', '14');
  jLabel.style.setProperty('font-weight', '700');
  jLabel.textContent = 'Юпитер';
  svg.appendChild(jLabel);

  [150, 285, 420].forEach((r) => {
    const ring = document.createElementNS(SVG_NS, 'ellipse');
    ring.setAttribute('cx', cx);
    ring.setAttribute('cy', cy);
    ring.setAttribute('rx', r);
    ring.setAttribute('ry', r * 0.55);
    ring.setAttribute('fill', 'none');
    ring.setAttribute('stroke', 'var(--border)');
    ring.setAttribute('stroke-dasharray', '3,3');
    ring.setAttribute('stroke-width', '1');
    svg.appendChild(ring);
  });

  drawMapText(svg, 500, 660, 'Положение станции «Медузы» условное — точка в романе не установлена', true);

  visibleLocations()
    .filter((l) => l.map && l.map.view === 'jupiter')
    .forEach((l) => drawMarker(svg, l));
}

function drawMapText(svg, x, y, text, small = false) {
  const t = document.createElementNS(SVG_NS, 'text');
  t.setAttribute('x', x);
  t.setAttribute('y', y);
  t.setAttribute('text-anchor', 'middle');
  t.style.setProperty('fill', 'var(--text-2)');
  t.style.setProperty('font-size', small ? '13' : '17');
  t.style.setProperty('font-weight', '600');
  t.textContent = text;
  svg.appendChild(t);
}

function drawMarker(svg, loc) {
  const box = els.svg.viewBox.baseVal;
  const cx = loc.map.position.x * box.width;
  const cy = loc.map.position.y * box.height;

  const g = document.createElementNS(SVG_NS, 'g');
  g.setAttribute('transform', 'translate(' + cx + ',' + cy + ')');
  g.classList.add('marker');
  g.setAttribute('pointer-events', 'all');
  g.dataset.id = loc.id;
  if (selectedId === loc.id) g.classList.add('selected');
  if (!matchesFilters(loc)) g.classList.add('faded');

  // Увеличенная прозрачная область нажатия: маркер удобно выбирать мышью и касанием.
  const hitArea = document.createElementNS(SVG_NS, 'circle');
  hitArea.setAttribute('cx', '0');
  hitArea.setAttribute('cy', '0');
  hitArea.setAttribute('r', '25');
  hitArea.setAttribute('fill', 'rgba(255,255,255,0.001)');
  hitArea.setAttribute('pointer-events', 'all');
  g.appendChild(hitArea);

  const typeColor = TYPE_COLORS[loc.type] || 'var(--text-2)';
  const shape = document.createElementNS(SVG_NS, 'path');
  let d = '';
  let fill = typeColor;
  let stroke = '#000000';
  let strokeWidth = '1';
  let dash = null;

  switch (loc.type) {
    case 'celestial_body':
      d = 'M0,-13 A13,13 0 1,1 0,13 A13,13 0 1,1 0,-13';
      break;
    case 'settlement_or_zone':
      d = 'M-12,-12 L12,-12 L12,12 L-12,12 Z';
      break;
    case 'station_or_ship':
      d = 'M0,-13 L13,0 L0,13 L-13,0 Z';
      break;
    case 'sector_or_cluster':
      d = 'M0,-13 L11,-6.5 L11,6.5 L0,13 L-11,6.5 L-11,-6.5 Z';
      break;
    case 'network_or_psychic_object':
      d = 'M0,-13 A13,13 0 1,1 0,13 A13,13 0 1,1 0,-13';
      fill = 'none';
      stroke = typeColor;
      strokeWidth = '1.6';
      dash = '4,2';
      break;
    case 'plan_or_hypothesis':
      d = 'M0,-14 A14,14 0 1,1 0,14 A14,14 0 1,1 0,-14';
      fill = 'none';
      stroke = typeColor;
      strokeWidth = '2';
      dash = '6,3';
      break;
    default:
      d = 'M-7,-7 L7,-7 L7,7 L-7,7 Z';
  }

  shape.setAttribute('d', d);
  shape.style.setProperty('fill', fill);
  shape.style.setProperty('stroke', stroke);
  shape.style.setProperty('stroke-width', strokeWidth);
  if (dash) shape.setAttribute('stroke-dasharray', dash);
  g.appendChild(shape);

  const label = document.createElementNS(SVG_NS, 'text');
  label.setAttribute('x', 0);
  label.setAttribute('y', loc.type === 'celestial_body' ? 32 : 28);
  label.setAttribute('text-anchor', 'middle');
  label.style.setProperty('fill', 'var(--text)');
  label.style.setProperty('font-size', '15');
  label.style.setProperty('font-weight', '700');
  label.textContent = loc.name;
  g.appendChild(label);

  g.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') selectLocation(loc.id);
  });
  g.setAttribute('tabindex', '0');
  g.setAttribute('role', 'button');
  g.setAttribute('aria-label', loc.name + ', ' + (TYPE_LABELS[loc.type] || loc.type));

  svg.appendChild(g);
}

function selectLocation(id) {
  const loc = byId[id];
  if (!loc) return;

  if (loc.map && loc.map.view && loc.map.view !== currentView) {
    currentView = loc.map.view;
    renderMap(currentView);
  }

  selectedId = id;
  renderList();
  renderMap(currentView);
  renderCard(byId[id]);

  els.cardWrap.hidden = false;
  els.cardEmpty.hidden = true;
  els.btnBack.hidden = currentView === 'solar_system';
}

function showCardEmpty() {
  els.cardWrap.hidden = false;
  els.cardEmpty.hidden = false;
  els.card.classList.add('hidden');
  els.btnBack.hidden = currentView === 'solar_system';
}

function renderCard(loc) {
  const statusRu = STATUS_LABELS[loc.status] || loc.status;
  const statusColor = STATUS_COLORS[loc.status] || 'var(--text-2)';
  const parentHtml = loc.parentId && byId[loc.parentId]
    ? '<span class="card-parent-link" data-id="' + escapeHtml(loc.parentId) + '">' + escapeHtml(byId[loc.parentId].name) + '</span>'
    : '—';

  let html =
    '<div class="card-head">' +
    '<h2>' + escapeHtml(loc.name) + '</h2>' +
    '<div class="badges">' +
    '<span class="badge type">' + escapeHtml(TYPE_LABELS[loc.type] || loc.type) + '</span>' +
    (loc.status ? '<span class="badge status" style="--s:' + statusColor + '">' + escapeHtml(statusRu) + '</span>' : '') +
    '</div>' +
    '</div>' +
    '<div class="card-body">';

  html += '<div class="card-row"><span class="label">Родительская область:</span>' + parentHtml + '</div>';
  if (loc.region) {
    html += '<div class="card-row"><span class="label">Регион:</span>' + escapeHtml(loc.region) + '</div>';
  }

  if (loc.summary) html += '<div class="card-section"><h3>Описание</h3><p>' + escapeHtml(loc.summary) + '</p></div>';

  if (loc.facts && loc.facts.length) {
    html += '<div class="card-section"><h3>Подтверждённые сведения</h3>';
    loc.facts.forEach((f) => {
      const fs = STATUS_LABELS[f.status] || f.status;
      const fc = STATUS_COLORS[f.status] || 'var(--text-2)';
      html += '<div class="fact"><p>' + escapeHtml(f.text) + '</p>';
      html += '<span class="fact-status" style="color:' + fc + '">' + escapeHtml(fs) + '</span>';
      if (f.pages && f.pages.length) html += '<span class="sources">Страницы PDF: ' + f.pages.join(', ') + '</span>';
      if (f.evidenceIds && f.evidenceIds.length) html += '<span class="sources">EV: ' + f.evidenceIds.join(', ') + '</span>';
      html += '</div>';
    });
    html += '</div>';
  }

  if (loc.social) {
    html += '<div class="card-section"><h3>Социальная среда и инфраструктура</h3><p>' + escapeHtml(loc.social) + '</p></div>';
  }

  if (loc.relations && loc.relations.length) {
    html += '<div class="card-section"><h3>Сюжетные связи</h3><div class="relations">';
    loc.relations.forEach((r) => {
      const target = byId[r.targetId];
      html += '<button class="btn-relation" data-id="' + escapeHtml(r.targetId) + '">' +
        escapeHtml(r.label) + ' → ' + escapeHtml(target ? target.name : r.targetId) + '</button>';
    });
    html += '</div></div>';
  }

  if (loc.unknowns && loc.unknowns.length) {
    html += '<div class="card-section"><h3>Ограничения / что не установлено</h3><ul class="unknowns">';
    loc.unknowns.forEach((u) => { html += '<li>' + escapeHtml(u) + '</li>'; });
    html += '</ul></div>';
  }

  const pages = [...new Set((loc.facts || []).flatMap((f) => f.pages || []))].sort((a, b) => a - b);
  const evs = [...new Set((loc.facts || []).flatMap((f) => f.evidenceIds || []))];
  if (pages.length || evs.length) {
    html += '<div class="card-section"><h3>Источники</h3><div class="sources">';
    if (pages.length) html += 'PDF с. ' + pages.join(', ');
    if (pages.length && evs.length) html += ' · ';
    if (evs.length) html += 'EV: ' + evs.join(', ');
    html += '</div></div>';
  }

  if (loc.status) html += '<div class="card-note"><b>Статус:</b> ' + escapeHtml(statusRu) +
    ' — ' + escapeHtml(STATUS_DESCRIPTIONS[loc.status] || '') + '</div>';
  html += '</div>';

  els.card.innerHTML = html;
  els.card.classList.remove('hidden');

  els.card.querySelectorAll('.card-parent-link, .btn-relation').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      selectLocation(btn.dataset.id);
    });
  });
}

document.addEventListener('DOMContentLoaded', init);
