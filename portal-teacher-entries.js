/* Teacher side of fair registration (migration 27): projects whose
   students named this teacher. Approve sends the project on to the fair;
   return sends it back to the student with a note. */
(function () {
  const $ = id => document.getElementById(id);
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const STATUS = {
    submitted: ['chip-pending', 'Waiting on you'],
    teacher_approved: ['chip-interest', 'Sent to the fair'],
    accepted: ['chip-verified', 'Accepted by the fair'],
    returned: ['chip-unverified', 'Returned to student'],
    withdrawn: ['chip-declined', 'Withdrawn'],
  };

  async function load() {
    await fgLoad('teFairRows', async () => {
      const { data, error } = await sb.rpc('fg_teacher_fair_entries');
      const rows = fgRows({ data, error });
      const waiting = rows.filter(r => r.status === 'submitted').length;
      const badge = $('navFairEntryBadge');
      if (badge) { badge.textContent = waiting; badge.style.display = waiting ? '' : 'none'; }
      return rows;
    }, rows => {
      $('teFairRows').innerHTML = rows.map(e => {
        const [cls, label] = STATUS[e.status] || ['', e.status];
        const acts = e.status === 'submitted'
          ? `<button class="btn-xs approve" type="button" data-entry="${esc(e.id)}" data-action="teacher_approve">Approve</button>
             <button class="btn-xs" type="button" data-entry="${esc(e.id)}" data-action="return">Return</button>` : '';
        return `<tr>
          <td class="col-name">${esc(e.title)}${e.category ? `<div class="col-sm text-muted">${esc(e.category)}</div>` : ''}
            ${e.abstract ? `<details class="col-sm"><summary>Summary</summary>${esc(e.abstract)}</details>` : ''}
            ${e.teacher_note ? `<div class="col-sm">Your note: ${esc(e.teacher_note)}</div>` : ''}</td>
          <td class="col-sm">${(e.students || []).map(esc).join('<br>')}</td>
          <td class="col-sm">${esc(e.fair_name)}</td>
          <td><span class="chip ${cls}">${esc(label)}</span></td>
          <td style="white-space:nowrap;">${acts}</td></tr>`;
      }).join('');
    }, { empty: 'No student has named you on a fair registration yet.' });
  }

  async function decide(id, action) {
    let note = null;
    if (action === 'return') {
      note = prompt('What should the student fix? They will see this note.');
      if (note === null) return;
    }
    const { error } = await sb.rpc('fg_decide_entry', { p_entry: id, p_action: action, p_note: note });
    if (error) { fgToast(esc(error.message), 'err'); return; }
    load();
  }

  if (!$('teFairRows')) return;
  $('teFairRows').addEventListener('click', e => {
    const b = e.target.closest('button[data-entry]');
    if (b) decide(b.dataset.entry, b.dataset.action);
  });
  onSectionLoad('fairentries', load);
})();
