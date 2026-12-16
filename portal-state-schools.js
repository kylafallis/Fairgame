/* ================================================================
   FairGame - portal-state-schools.js
   The Schools & Clubs tab of the state portal.

   A regional fair director (or state director, or admin) pins every
   school and student science club on a map, records its fair status
   and a contact email, and sends it a one-time invitation link:
     - a school's contact becomes a teacher account, pre-approved;
     - a student club's leader becomes a club leader account, after
       proving they are 13 or older and, under 18, a parent's permission.
   Grade rules (fair_grade_rules, migration 21) are shown as soon as a
   pin lands in a county that has one - NEOSEF takes 7th grade and up -
   and they travel inside the invitation.

   Reads and writes go through fg_region_schools / fg_save_school /
   fg_delete_school and fgCreateInvite({ school_id }). The database
   limits a regional fair director to their own region.

   Uses SP, esc, ck, lc, stateName, fmtDate from portal-state.js.
   Address lookup uses OpenStreetMap's Nominatim, one request per click.
   ================================================================ */

'use strict';

const FAIR_STATUS = [
  ['unknown',    'Not sure yet',           '#9ca3af'],
  ['no_fair',    'No fair yet',            '#dc2626'],
  ['interested', 'Interested',             '#f59e0b'],
  ['planning',   'Planning a fair',        '#3b82f6'],
  ['scheduled',  'Fair scheduled',         '#16a34a'],
  ['annual',     'Runs a fair every year', '#14532d'],
  ['paused',     'Paused',                 '#6b7280'],
];
const FS = Object.fromEntries(FAIR_STATUS.map(([k, l, c]) => [k, { label: l, color: c }]));
const SC_INVITE = {
  none:              ['chip-pending',    'Not invited'],
  open:              ['chip-interest',   'Invited'],
  awaiting_guardian: ['chip-unverified', 'Waiting on parent'],
  accepted:          ['chip-active',     'Joined'],
  expired:           ['chip-inactive',   'Expired'],
  revoked:           ['chip-declined',   'Withdrawn'],
};
const GRADE_NAMES = ['K', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12'];
const gradeLabel = g => (g === 0 || g === '0') ? 'K' : (g == null || g === '' ? '' : String(g));

const SC = { schools: [], rules: [], map: null, layer: null, pick: null, marker: null, editing: null, kind: 'school', loaded: false };

const DEMO_SCHOOLS = [
  { id: 's1', kind: 'school', name: 'Lakewood High School', city: 'Lakewood', county: 'Cuyahoga', latitude: 41.4737, longitude: -81.7985, grade_min: 9, grade_max: 12, fair_status: 'annual', contact_name: 'Ms. Patel', contact_email: 'patel@example.org', invite: { status: 'accepted', notices: [{ short_name: 'NEOSEF' }] } },
  { id: 's2', kind: 'school', name: 'Harding Elementary', city: 'Lakewood', county: 'Cuyahoga', latitude: 41.4802, longitude: -81.8101, grade_min: 0, grade_max: 5, fair_status: 'no_fair', contact_email: 'office@example.org', invite: null },
  { id: 's3', kind: 'student_club', name: 'Lima Senior High School', city: 'Lima', county: 'Allen', latitude: 40.7424, longitude: -84.1052, grade_min: 9, grade_max: 12, fair_status: 'interested', contact_name: 'Jordan R.', contact_email: 'jordan@example.org', invite: { status: 'awaiting_guardian' } },
  { id: 's4', kind: 'school', name: 'Shawnee Middle School', city: 'Lima', county: 'Allen', latitude: 40.7095, longitude: -84.1477, grade_min: 6, grade_max: 8, fair_status: 'planning', contact_email: 'science@example.org', invite: { status: 'open', created_at: '2026-11-18T12:00:00Z', expires_at: '2026-12-18T12:00:00Z' } },
];
const DEMO_RULES = [{ state_code: 'OH', short_name: 'NEOSEF', fair_name: 'Northeast Ohio Science and Engineering Fair', counties: ['Cuyahoga', 'Geauga', 'Lake', 'Lorain', 'Medina', 'Portage', 'Summit'], grade_min: 7, grade_max: 12, message: 'Your school is in the NEOSEF region (Northeast Ohio Science and Engineering Fair). NEOSEF only accepts students in 7th grade and above. Students in 6th grade and below can still take part in your school fair, but cannot advance to NEOSEF.', url: 'https://www.neosef.org' }];

function inviteStatus(s) { return s.invite?.status || 'none'; }
function rulesFor(county) {
  const k = ck(county);
  if (!k) return [];
  return SC.rules.filter(r => (r.counties || []).some(c => ck(c) === k));
}
function canWriteSchools() {
  // Everyone who reaches this page may manage schools in their own area;
  // a coordinator whose region was deleted has nothing to manage.
  return !SP.data?.no_region;
}

/* ── Load ──────────────────────────────────────────────────────── */
async function loadSchools() {
  const tb = document.getElementById('schoolsTbody');
  fillStaticSelects();
  try {
    if (!sb) {
      SC.schools = JSON.parse(JSON.stringify(DEMO_SCHOOLS));
      SC.rules = DEMO_RULES;
    } else {
      const [sres, rres] = await Promise.all([
        sb.rpc('fg_region_schools', { p_state: SP.state, p_region: SP.region }),
        SC.loaded ? { data: SC.rules } : sb.from('fair_grade_rules').select('*').eq('state_code', SP.state).eq('active', true),
      ]);
      if (sres.error) {
        throw new Error(/function .* does not exist|schema cache/i.test(sres.error.message)
          ? 'Run migration 21 first (supabase/migrations/21_schools_clubs_onboarding.sql).' : sres.error.message);
      }
      SC.schools = sres.data || [];
      SC.rules = rres.data || [];
    }
    SC.loaded = true;
  } catch (e) {
    tb.innerHTML = `<tr><td colspan="6"><div class="empty-state"><p>${esc(e.message || 'Could not load schools.')} <button class="btn-xs" type="button" onclick="loadSchools()">Try again</button></p></div></td></tr>`;
    return;
  }
  const region = SP.data?.region;
  document.getElementById('schoolsSub').textContent = region
    ? `Pin every school and student science club in ${region.name}. Each one gets a one-time invitation link sent to its contact email.`
    : `Pin every school and student science club in ${stateName(SP.state)}. Each one gets a one-time invitation link sent to its contact email.`;
  renderSchools();
  drawSchoolMap();
}
window.loadSchools = loadSchools;

function fillStaticSelects() {
  const f = document.getElementById('schoolStatusF');
  if (f.options.length <= 1) f.innerHTML += FAIR_STATUS.map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join('');
  const s = document.getElementById('sc_fair_status');
  if (!s.options.length) s.innerHTML = FAIR_STATUS.map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join('');
  ['sc_grade_min', 'sc_grade_max'].forEach(id => {
    const el = document.getElementById(id);
    if (!el.options.length) el.innerHTML = '<option value="">–</option>' + GRADE_NAMES.map((g, i) => `<option value="${i}">${g === 'K' ? 'Kindergarten' : 'Grade ' + g}</option>`).join('');
  });
  document.getElementById('schoolLegend').innerHTML = FAIR_STATUS.map(([, l, c]) => `<span><i style="background:${c};"></i>${esc(l)}</span>`).join('');
}

/* ── List ──────────────────────────────────────────────────────── */
function renderSchools() {
  const tb = document.getElementById('schoolsTbody');
  const q = lc(document.getElementById('schoolSearch').value);
  const kf = document.getElementById('schoolKindF').value;
  const sf = document.getElementById('schoolStatusF').value;
  const inf = document.getElementById('schoolInviteF').value;
  const rows = SC.schools.filter(s => {
    if (kf && s.kind !== kf) return false;
    if (sf && s.fair_status !== sf) return false;
    const st = inviteStatus(s);
    if (inf === 'expired' ? !['expired', 'revoked'].includes(st) : inf && st !== inf) return false;
    if (q && !lc([s.name, s.city, s.county, s.contact_name, s.contact_email].join(' ')).includes(q)) return false;
    return true;
  });
  if (!rows.length) {
    fgEmpty(tb, SC.schools.length ? 'No schools match.' : 'No schools yet. Press "+ Add a school" to pin the first one.');
    return;
  }
  tb.innerHTML = rows.map(s => {
    const st = inviteStatus(s);
    const [cls, label] = SC_INVITE[st] || SC_INVITE.none;
    const fs = FS[s.fair_status] || FS.unknown;
    const rules = rulesFor(s.county);
    const told = new Set((s.invite?.notices || []).map(n => n.short_name));
    const ruleChips = rules.map(r => `<div class="sc-rule-chip" title="${esc(r.message)}">${esc(r.short_name)}: grades ${esc(gradeLabel(r.grade_min))}+${told.has(r.short_name) ? ' · notified' : ''}</div>`).join(' ');
    const grades = s.grade_min != null || s.grade_max != null ? `${gradeLabel(s.grade_min) || '?'}–${gradeLabel(s.grade_max) || '?'}` : '<span class="text-muted">–</span>';
    const when = st === 'open' && s.invite?.expires_at ? `<div class="text-xs text-muted">Until ${esc(fmtDate(s.invite.expires_at))}</div>` : '';
    const btn = !canWriteSchools() ? '' : !s.contact_email ? '<div class="text-xs text-muted">Add an email to invite</div>'
      : st === 'accepted' ? '' : `<button class="btn-xs" type="button" data-invite="${esc(s.id)}">${st === 'none' ? 'Send invite' : 'Resend'}</button>`;
    return `<tr class="sp-row" data-id="${esc(s.id)}" tabindex="0">
      <td class="col-name">${esc(s.name)}<span class="sc-kind${s.kind === 'student_club' ? ' club' : ''}">${s.kind === 'student_club' ? 'Club' : 'School'}</span>${s.city ? `<div class="text-xs text-muted">${esc(s.city)}</div>` : ''}${ruleChips ? `<div>${ruleChips}</div>` : ''}</td>
      <td class="col-sm">${esc(s.county || '–')}${s.region_name && !SP.region ? `<div class="text-xs text-muted">${esc(s.region_name)}</div>` : ''}</td>
      <td class="col-sm">${grades}</td>
      <td class="col-sm"><i style="display:inline-block;width:9px;height:9px;border-radius:50%;background:${fs.color};margin-right:6px;"></i>${esc(fs.label)}</td>
      <td class="col-sm">${esc(s.contact_name || '')}${s.contact_email ? `<div class="text-xs text-muted">${esc(s.contact_email)}</div>` : '<span class="text-red text-xs">No email</span>'}</td>
      <td><span class="chip ${cls}">${esc(label)}</span>${when}<div style="margin-top:4px;">${btn}</div></td>
    </tr>`;
  }).join('');
  tb.querySelectorAll('tr.sp-row').forEach(tr => {
    tr.addEventListener('click', e => { if (!e.target.closest('[data-invite]')) openSchool(tr.dataset.id); });
    tr.addEventListener('keydown', e => { if (e.key === 'Enter') openSchool(tr.dataset.id); });
  });
  tb.querySelectorAll('[data-invite]').forEach(b => b.addEventListener('click', e => { e.stopPropagation(); inviteFromList(b.dataset.invite); }));
}
window.renderSchools = renderSchools;

/* ── Overview map ──────────────────────────────────────────────── */
function stateCenter() { return (SP.stateCenters && SP.stateCenters[SP.state]) || [39.8, -98.6]; }
function tiles(map) {
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  }).addTo(map);
}
function pinStyle(s) {
  const c = (FS[s.fair_status] || FS.unknown).color;
  return { radius: s.kind === 'student_club' ? 7 : 8, color: s.kind === 'student_club' ? '#7c3aed' : '#fff', weight: 2, fillColor: c, fillOpacity: .95 };
}

function drawSchoolMap() {
  const box = document.getElementById('schoolMap');
  if (typeof L === 'undefined') { box.innerHTML = '<div class="text-sm text-muted" style="padding:16px;">The map did not load. Check your connection and reload; the list below still works.</div>'; return; }
  if (!SC.map) {
    SC.map = L.map(box, { scrollWheelZoom: false }).setView(stateCenter(), 7);
    tiles(SC.map);
    SC.layer = L.layerGroup().addTo(SC.map);
  }
  setTimeout(() => SC.map.invalidateSize(), 50);
  SC.layer.clearLayers();
  const pts = [];
  SC.schools.forEach(s => {
    if (s.latitude == null || s.longitude == null) return;
    const ll = [Number(s.latitude), Number(s.longitude)];
    pts.push(ll);
    const m = L.circleMarker(ll, pinStyle(s)).addTo(SC.layer);
    m.bindTooltip(`${esc(s.name)}${s.kind === 'student_club' ? ' (club)' : ''}<br><small>${esc((FS[s.fair_status] || FS.unknown).label)} · ${esc((SC_INVITE[inviteStatus(s)] || SC_INVITE.none)[1])}</small>`);
    m.on('click', () => openSchool(s.id));
  });
  if (pts.length > 1) SC.map.fitBounds(pts, { padding: [30, 30], maxZoom: 12 });
  else if (pts.length === 1) SC.map.setView(pts[0], 11);
  else if (SP.data?.region && SP.shapes) SC.map.setView(stateCenter(), 8);
}

/* ── Editor ────────────────────────────────────────────────────── */
const scVal = id => document.getElementById(id).value.trim();
const SC_FIELDS = ['name', 'address', 'city', 'county', 'postal_code', 'region_id', 'fair_status', 'grade_min', 'grade_max', 'contact_name', 'contact_email', 'notes', 'latitude', 'longitude'];

function fillCountySelect(current) {
  const sel = document.getElementById('sc_county');
  const names = [...(SP.counties || [])];
  if (current && !names.some(n => ck(n) === ck(current))) names.push(current);
  sel.innerHTML = '<option value="">Not set</option>' + names.sort((a, b) => a.localeCompare(b)).map(n => `<option value="${esc(n)}">${esc(n)}</option>`).join('');
  sel.value = current ? (names.find(n => ck(n) === ck(current)) || current) : '';
}

function fillRegionSelect(current) {
  const grp = document.getElementById('scRegionGroup');
  const coordinator = SP.role === 'regional_coordinator' || !!SP.region;
  grp.style.display = coordinator ? 'none' : '';
  const sel = document.getElementById('sc_region_id');
  sel.innerHTML = '<option value="">Decide from the county</option>' +
    (SP.data?.regions || []).map(r => `<option value="${esc(r.id)}">${esc(r.name)}</option>`).join('');
  sel.value = current || '';
}

function setSchoolKind(kind) {
  SC.kind = kind;
  const club = kind === 'student_club';
  document.getElementById('scKindSchool').classList.toggle('on', !club);
  document.getElementById('scKindClub').classList.toggle('on', club);
  document.getElementById('scClubNote').style.display = club ? '' : 'none';
  document.getElementById('scNameLabel').innerHTML = (club ? 'School where the club meets' : 'School name') + ' <span class="req">*</span>';
  document.getElementById('scContactHead').textContent = club ? 'Student club leader' : 'Fair contact (teacher or coordinator)';
  document.getElementById('scContactNameLabel').textContent = club ? "Student leader's name" : 'Contact name';
  document.getElementById('scContactEmailLabel').innerHTML = (club ? "Student leader's email" : 'Contact email') + ' <span class="req">*</span>';
  if (!SC.editing?.id) document.getElementById('schoolModalTitle').textContent = club ? 'Add a student club' : 'Add a school';
}
window.setSchoolKind = setSchoolKind;

function openSchool(id, kind) {
  const s = id ? SC.schools.find(x => x.id === id) : { kind: kind || 'school', fair_status: 'unknown' };
  if (!s) return;
  SC.editing = s;
  fillStaticSelects();
  fillCountySelect(s.county);
  fillRegionSelect(s.region_id);
  SC_FIELDS.forEach(k => {
    const el = document.getElementById('sc_' + k);
    if (!el || k === 'county' || k === 'region_id') return;
    el.value = s[k] ?? '';
  });
  document.getElementById('sc_lookup').value = '';
  document.getElementById('scResults').style.display = 'none';
  document.getElementById('schoolLink').innerHTML = '';
  document.getElementById('schoolMsg').className = 'msg-strip';
  setSchoolKind(s.kind || 'school');
  const st = inviteStatus(s);
  document.getElementById('schoolModalTitle').textContent = id ? s.name : (s.kind === 'student_club' ? 'Add a student club' : 'Add a school');
  document.getElementById('schoolModalSub').textContent = id
    ? `${(SC_INVITE[st] || SC_INVITE.none)[1]}${s.invite?.created_at ? ' · invited ' + fmtDate(s.invite.created_at) : ''}${s.joined_at ? ' · joined ' + fmtDate(s.joined_at) : ''}`
    : `Pin it on the map, add the contact email, and send the invitation.`;
  document.getElementById('schoolDeleteBtn').style.display = id ? '' : 'none';
  document.getElementById('schoolInviteBtn').style.display = st === 'accepted' ? 'none' : '';
  document.getElementById('schoolInviteBtn').textContent = st === 'none' ? 'Save and send invitation' : 'Save and resend invitation';
  updateSchoolRule();
  openModal('schoolModal');
  setTimeout(initPickMap, 60);
}
window.openSchool = openSchool;

function closeSchool() { closeModal('schoolModal'); }
window.closeSchool = closeSchool;

function initPickMap() {
  const box = document.getElementById('schoolPickMap');
  if (typeof L === 'undefined') { box.style.display = 'none'; document.getElementById('scPinHint').textContent = 'The map did not load. Use "Find" to look up the address instead.'; return; }
  if (!SC.pick) {
    SC.pick = L.map(box).setView(stateCenter(), 7);
    tiles(SC.pick);
    SC.pick.on('click', e => setPin(e.latlng.lat, e.latlng.lng, true));
  }
  SC.pick.invalidateSize();
  if (SC.marker) { SC.marker.remove(); SC.marker = null; }
  const lat = parseFloat(document.getElementById('sc_latitude').value);
  const lng = parseFloat(document.getElementById('sc_longitude').value);
  if (isFinite(lat) && isFinite(lng)) { placeMarker(lat, lng); SC.pick.setView([lat, lng], 15); }
  else if (SC.map && SC.schools.length) SC.pick.fitBounds(SC.map.getBounds());
  else SC.pick.setView(stateCenter(), 7);
}

function placeMarker(lat, lng) {
  if (SC.marker) SC.marker.setLatLng([lat, lng]);
  else {
    SC.marker = L.marker([lat, lng], { draggable: true, title: 'School location' }).addTo(SC.pick);
    SC.marker.on('dragend', () => { const p = SC.marker.getLatLng(); setPin(p.lat, p.lng, true); });
  }
}

/* Puts the pin down. A pin placed by hand looks its address up, so the
   county - and with it any grade rule - is filled in for the director. */
async function setPin(lat, lng, lookup) {
  document.getElementById('sc_latitude').value = lat.toFixed(6);
  document.getElementById('sc_longitude').value = lng.toFixed(6);
  if (SC.pick) placeMarker(lat, lng);
  if (lookup) {
    try {
      const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&addressdetails=1&zoom=18&lat=${lat}&lon=${lng}`, { headers: { Accept: 'application/json' } });
      if (r.ok) applyAddress(await r.json(), false);
    } catch (_) { /* the pin alone is enough to save */ }
  }
}

function applyAddress(res, takeName) {
  const a = res.address || {};
  const street = [a.house_number, a.road].filter(Boolean).join(' ');
  if (street) document.getElementById('sc_address').value = street;
  const city = a.city || a.town || a.village || a.hamlet || a.suburb || '';
  if (city) document.getElementById('sc_city').value = city;
  if (a.postcode) document.getElementById('sc_postal_code').value = String(a.postcode).slice(0, 10);
  if (a.county) fillCountySelect(a.county.replace(/\s+(County|Parish|Borough|Census Area)$/i, ''));
  const nameEl = document.getElementById('sc_name');
  if ((takeName || !nameEl.value.trim()) && res.name && /school|academy|elementary|middle|high|prep|learning/i.test(res.name + ' ' + (res.type || ''))) nameEl.value = res.name;
  const wrongState = a.state && stateName(SP.state) && a.state !== stateName(SP.state);
  if (wrongState) showMsg('schoolMsg', `That spot is in ${a.state}, not ${stateName(SP.state)}. Move the pin if that is a mistake.`, 'info');
  else document.getElementById('schoolMsg').className = 'msg-strip';
  updateSchoolRule();
}

async function lookupAddress() {
  let q = scVal('sc_lookup');
  if (!q) { showMsg('schoolMsg', 'Type the school name or address first.', 'err'); return; }
  const sn = stateName(SP.state);
  if (sn && !new RegExp('\\b(' + sn + '|' + SP.state + ')\\b', 'i').test(q)) q += ', ' + sn;
  const btn = document.getElementById('scLookupBtn');
  btn.disabled = true; btn.textContent = 'Finding…';
  const ul = document.getElementById('scResults');
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&countrycodes=us&limit=6&q=${encodeURIComponent(q)}`, { headers: { Accept: 'application/json' } });
    const list = r.ok ? await r.json() : [];
    if (!list.length) {
      ul.style.display = 'none';
      showMsg('schoolMsg', 'No match. Try the street address, or click the map to drop the pin yourself.', 'info');
      return;
    }
    ul.innerHTML = list.map((x, i) => `<li tabindex="0" data-i="${i}">${esc(x.display_name)}</li>`).join('');
    ul.style.display = '';
    ul.querySelectorAll('li').forEach(li => {
      const pick = () => {
        const x = list[+li.dataset.i];
        ul.style.display = 'none';
        setPin(parseFloat(x.lat), parseFloat(x.lon), false);
        applyAddress(x, true);
        SC.pick?.setView([parseFloat(x.lat), parseFloat(x.lon)], 16);
      };
      li.addEventListener('click', pick);
      li.addEventListener('keydown', e => { if (e.key === 'Enter') pick(); });
    });
  } catch (_) {
    showMsg('schoolMsg', 'Address lookup is not answering right now. Click the map to drop the pin instead.', 'info');
  } finally {
    btn.disabled = false; btn.textContent = 'Find';
  }
}
window.lookupAddress = lookupAddress;

/* The grade rule box: shown the moment the county falls inside a rule. */
function updateSchoolRule() {
  const box = document.getElementById('scRule');
  const rules = rulesFor(document.getElementById('sc_county').value);
  if (!rules.length) { box.style.display = 'none'; return; }
  const gmax = document.getElementById('sc_grade_max').value;
  box.innerHTML = rules.map(r => {
    const none = gmax !== '' && r.grade_min != null && Number(gmax) < r.grade_min;
    return `<strong>${esc(r.short_name)}: only grade ${esc(gradeLabel(r.grade_min))} and above</strong>${esc(r.message)}` +
      (none ? `<br><strong style="display:inline;">None of this school's grades can advance to ${esc(r.short_name)}.</strong> Its students can still hold a school fair.` : '') +
      '<br><span class="text-xs">This notice is added to the invitation automatically, so the school is told.</span>';
  }).join('<hr style="border:none;border-top:1px solid #f0c36d;margin:8px 0;">');
  box.style.display = '';
}
window.updateSchoolRule = updateSchoolRule;

function readSchoolForm() {
  const f = { kind: SC.kind, state_code: SP.state };
  SC_FIELDS.forEach(k => { f[k] = scVal('sc_' + k); });
  return f;
}

async function saveSchool(andInvite) {
  const f = readSchoolForm();
  if (!f.name) { showMsg('schoolMsg', SC.kind === 'student_club' ? 'Enter the school where the club meets.' : 'Give the school a name.', 'err'); return; }
  if (!f.latitude || !f.longitude) { showMsg('schoolMsg', 'Put the school on the map first: look up its address, or click the map.', 'err'); return; }
  if (f.contact_email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.contact_email)) { showMsg('schoolMsg', 'That contact email does not look right.', 'err'); return; }
  if (andInvite && !f.contact_email) { showMsg('schoolMsg', 'Add the contact email - that is where the invitation goes.', 'err'); return; }
  if (f.grade_min && f.grade_max && Number(f.grade_min) > Number(f.grade_max)) { showMsg('schoolMsg', 'The lowest grade is above the highest grade.', 'err'); return; }

  if (!sb) {
    const s = SC.editing.id ? SC.editing : { id: 's' + Date.now(), invite: null };
    Object.assign(s, f, { grade_min: f.grade_min === '' ? null : +f.grade_min, grade_max: f.grade_max === '' ? null : +f.grade_max });
    if (andInvite) s.invite = { status: 'open', created_at: new Date().toISOString(), expires_at: new Date(Date.now() + 30 * 864e5).toISOString(), notices: rulesFor(s.county) };
    if (!SC.editing.id) SC.schools.push(s);
    SC.editing = s;
    renderSchools(); drawSchoolMap();
    showMsg('schoolMsg', 'Preview mode - saved on this screen only.' + (andInvite ? ' No invitation was sent.' : ''), 'info');
    return;
  }

  const btns = ['schoolSaveBtn', 'schoolInviteBtn'].map(id => document.getElementById(id));
  btns.forEach(b => { b.disabled = true; });
  try {
    const { data, error } = await sb.rpc('fg_save_school', { p_id: SC.editing.id || null, p_fields: f });
    if (error) throw new Error(/function .* does not exist|schema cache/i.test(error.message) ? 'Run migration 21 first.' : error.message);
    SC.editing = data;
    const i = SC.schools.findIndex(x => x.id === data.id);
    if (i >= 0) SC.schools[i] = data; else SC.schools.push(data);
    if (andInvite) await doInvite(data);
    else { showMsg('schoolMsg', `Saved ${data.name}.`, 'ok'); setTimeout(closeSchool, 700); }
    await loadSchools();
  } catch (e) {
    showMsg('schoolMsg', e.message || 'Could not save.', 'err');
  } finally {
    btns.forEach(b => { b.disabled = false; });
  }
}
window.saveSchool = saveSchool;

async function doInvite(s) {
  if (typeof fgCreateInvite !== 'function') throw new Error('This page was updated while you had it open. Reload the page, then try again.');
  const send = document.getElementById('scSend').checked;
  const res = await fgCreateInvite({ school_id: s.id, send_email: send });
  const box = document.getElementById('schoolLink');
  const notices = res.notices || [];
  box.innerHTML = `
    <div class="text-sm mt-16"><strong>Invitation link for ${esc(res.email)}</strong> - copy it now. It will not be shown again.</div>
    <div class="sp-link-box">
      <input id="schoolLinkInput" readonly value="${esc(res.link)}" onclick="this.select()"/>
      <button class="btn-primary" type="button" onclick="copyLink('schoolLinkInput', this)">Copy</button>
    </div>
    <div class="form-hint">Works once, only for ${esc(res.email)}, until ${esc(fmtDate(res.expires_at))}.${notices.length ? ` Includes the ${esc(notices.map(n => n.short_name).join(', '))} grade notice.` : ''}${res.kind === 'student_club' ? ' They will be asked to prove they are 13 or older, and if under 18, for a parent\'s permission.' : ''}</div>`;
  showMsg('schoolMsg',
    res.emailed ? `Invitation emailed to ${res.email}.`
      : send ? `${res.email_error || 'Not emailed.'} Copy the link below and send it yourself.`
      : 'Invitation created. Copy the link below and send it yourself.',
    res.emailed ? 'ok' : 'info');
}

async function inviteFromList(id) {
  const s = SC.schools.find(x => x.id === id);
  if (!s) return;
  openSchool(id);
  if (!confirm(`Send ${s.kind === 'student_club' ? 'a club leader' : 'a school'} invitation to ${s.contact_email}?${inviteStatus(s) === 'none' ? '' : '\n\nThe earlier link stops working.'}`)) return;
  if (!sb) { saveSchool(true); return; }
  try { await doInvite(s); await loadSchools(); }
  catch (e) { showMsg('schoolMsg', e.message || 'Could not create the invitation.', 'err'); }
}

async function deleteSchool() {
  const s = SC.editing;
  if (!s?.id) return;
  if (!confirm(`Remove ${s.name}?\n\nIts pin comes off the map and any open invitation link stops working. An account that already joined is not affected.`)) return;
  if (!sb) { SC.schools = SC.schools.filter(x => x.id !== s.id); closeSchool(); renderSchools(); drawSchoolMap(); return; }
  const { error } = await sb.rpc('fg_delete_school', { p_id: s.id });
  if (error) { showMsg('schoolMsg', error.message, 'err'); return; }
  closeSchool();
  fgToast(`Removed ${esc(s.name)}.`);
  await loadSchools();
}
window.deleteSchool = deleteSchool;
