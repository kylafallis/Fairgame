/* Student side of fair registration (migration 27): find a fair by its
   join code, register a project, see where it stands, and fix it when a
   teacher or the fair returns it. Wrapped so nothing here collides with
   portal-student.js. */
(function () {
  let found = null;       // fair returned by fg_fair_by_code
  let mine = [];
  let editing = null;

  const $ = id => document.getElementById(id);
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmtDate = d => {
    if (!d) return '';
    const [y, m, day] = String(d).slice(0, 10).split('-').map(Number);
    return new Date(y, m - 1, day).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' });
  };
  const STATUS = {
    submitted: ['chip-pending', 'Waiting on your teacher'],
    teacher_approved: ['chip-interest', 'Teacher approved, waiting on the fair'],
    accepted: ['chip-verified', 'Accepted'],
    returned: ['chip-unverified', 'Returned for changes'],
    withdrawn: ['chip-declined', 'Withdrawn'],
  };

  function wire() {
    $('frFind').addEventListener('click', findFair);
    $('frCode').addEventListener('keydown', e => { if (e.key === 'Enter') findFair(); });
    $('frSubmit').addEventListener('click', register);
    $('feSave').addEventListener('click', saveEntry);
    $('feSaveMe').addEventListener('click', saveMyDetails);
    $('frMine').addEventListener('click', e => {
      const b = e.target.closest('button[data-entry]');
      if (!b) return;
      if (b.dataset.action === 'edit') openEdit(b.dataset.entry);
      if (b.dataset.action === 'withdraw') withdraw(b.dataset.entry);
    });
  }

  async function loadMine() {
    await fgLoad('frMine', async () => {
      const { data, error } = await sb.rpc('fg_my_fair_entries');
      mine = fgRows({ data, error });
      return mine;
    }, rows => {
      $('frMine').innerHTML = `<table class="data-table"><thead><tr><th>Project</th><th>Fair</th><th>Team</th><th>Status</th><th></th></tr></thead><tbody>${
        rows.map(e => {
          const [cls, label] = STATUS[e.status] || ['', e.status];
          const note = e.director_note || e.teacher_note;
          const needsMe = !e.my_grade || !e.my_guardian_email;
          return `<tr>
            <td class="col-name">${esc(e.title)}${e.category ? `<div class="col-sm text-muted">${esc(e.category)}</div>` : ''}
              ${note ? `<div class="col-sm">Note: ${esc(note)}</div>` : ''}
              ${needsMe && e.status !== 'withdrawn' ? '<div class="col-sm" style="color:var(--amber);">Add your grade and guardian under Details.</div>' : ''}</td>
            <td class="col-sm">${esc(e.fair_name)}${e.fair_date ? `<br>${esc(fmtDate(e.fair_date))}` : ''}</td>
            <td class="col-sm">${(e.team || []).map(esc).join('<br>')}</td>
            <td><span class="chip ${cls}">${esc(label)}</span></td>
            <td style="white-space:nowrap;">
              ${e.status !== 'withdrawn' ? `<button class="btn-xs" type="button" data-entry="${esc(e.id)}" data-action="edit">Details</button>` : ''}
              ${e.is_lead && e.status !== 'withdrawn' && e.status !== 'accepted' ? `<button class="btn-xs danger" type="button" data-entry="${esc(e.id)}" data-action="withdraw">Withdraw</button>` : ''}
            </td></tr>`;
        }).join('')}</tbody></table>`;
    }, { empty: "You haven't registered for a fair yet." });
  }

  async function findFair() {
    const code = $('frCode').value.trim().toUpperCase();
    $('frFormCard').style.display = 'none';
    if (!/^[A-Z0-9]{6}$/.test(code)) { showMsg('frFindMsg', 'Join codes are 6 letters and numbers.', 'err'); return; }
    const { data, error } = await sb.rpc('fg_fair_by_code', { p_code: code });
    if (error) { showMsg('frFindMsg', error.message, 'err'); return; }
    if (!data) { showMsg('frFindMsg', 'No fair uses that code. Check it with your teacher.', 'err'); return; }
    found = { ...data, code };
    if (!data.open) {
      const when = data.registration_opens ? ` Registration opens ${fmtDate(data.registration_opens)}.` : '';
      showMsg('frFindMsg', `${data.name} isn't taking registrations right now.${when}`, 'err');
      return;
    }
    showMsg('frFindMsg', '', 'ok');
    $('frFairName').textContent = data.name;
    const bits = [];
    if (data.fair_date) bits.push(`Fair day: ${fmtDate(data.fair_date)}`);
    if (data.registration_deadline) bits.push(`Register by ${fmtDate(data.registration_deadline)}`);
    bits.push(`Grades ${data.grade_min} to ${data.grade_max}`);
    $('frFairInfo').textContent = bits.join(' · ');
    $('frCategory').innerHTML = '<option value="">Choose a category</option>' +
      (data.categories || []).map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('');
    const divs = data.divisions || [];
    $('frDivisionWrap').style.display = divs.length ? '' : 'none';
    $('frDivision').innerHTML = '<option value="">Choose a division</option>' + divs.map(d => `<option>${esc(d)}</option>`).join('');
    $('frTeamWrap').style.display = data.max_team_size > 1 ? '' : 'none';
    if (!$('frName').value && typeof currentUser !== 'undefined' && currentUser) {
      $('frName').value = currentUser.user_metadata?.name || '';
    }
    $('frFormCard').style.display = '';
  }

  async function register() {
    if (!found) return;
    const v = id => $(id).value.trim();
    const grade = parseInt(v('frGrade'), 10);
    const team = v('frTeam').split(/[\s,;]+/).filter(Boolean);
    const missing = [];
    if (v('frTitle').length < 3) missing.push('a project title');
    if (!v('frName')) missing.push('your name');
    if (!(grade >= 1 && grade <= 12)) missing.push('your grade');
    if (!v('frTeacher').includes('@')) missing.push("your teacher's email");
    if (!v('frGuardian') || !v('frGuardianEmail').includes('@')) missing.push("your parent or guardian's name and email");
    if ((found.divisions || []).length && !v('frDivision')) missing.push('a division');
    if (missing.length) { showMsg('frMsg', 'Please add ' + missing.join(', ') + '.', 'err'); return; }
    if (team.length + 1 > found.max_team_size) { showMsg('frMsg', `Teams in this fair can have at most ${found.max_team_size} students.`, 'err'); return; }
    $('frSubmit').disabled = true;
    showMsg('frMsg', 'Registering…', 'info');
    const { error } = await sb.rpc('fg_register_entry', {
      p_code: found.code, p_title: v('frTitle'), p_category: v('frCategory') || null,
      p_division: v('frDivision') || null, p_abstract: v('frAbstract') || null,
      p_full_name: v('frName'), p_grade: grade, p_school: v('frSchool') || null,
      p_guardian_name: v('frGuardian'), p_guardian_email: v('frGuardianEmail'),
      p_teacher_email: v('frTeacher'), p_teammate_emails: team,
    });
    $('frSubmit').disabled = false;
    if (error) { showMsg('frMsg', error.message, 'err'); return; }
    ['frTitle', 'frAbstract', 'frTeam', 'frCode'].forEach(id => { $(id).value = ''; });
    $('frFormCard').style.display = 'none';
    found = null;
    fgToast('Your project is registered. Your teacher will look at it next.');
    loadMine();
  }

  function openEdit(id) {
    editing = mine.find(e => e.id === id);
    if (!editing) return;
    $('frEditTitle').textContent = editing.title;
    $('frEditLead').style.display = editing.can_edit ? '' : 'none';
    $('feTitle').value = editing.title || '';
    $('feAbstract').value = editing.abstract || '';
    $('feGrade').value = editing.my_grade || '';
    $('feGuardian').value = editing.my_guardian_name || '';
    $('feGuardianEmail').value = editing.my_guardian_email || '';
    $('frEditCard').style.display = '';
    $('frEditCard').scrollIntoView({ behavior: 'smooth' });
  }

  async function saveEntry() {
    if (!editing) return;
    const { error } = await sb.rpc('fg_update_my_entry', {
      p_entry: editing.id, p_title: $('feTitle').value.trim(), p_abstract: $('feAbstract').value.trim(),
    });
    if (error) { showMsg('feMsg', error.message, 'err'); return; }
    showMsg('feMsg', 'Saved and sent to your teacher again.', 'ok');
    loadMine();
  }

  async function saveMyDetails() {
    if (!editing) return;
    const grade = parseInt($('feGrade').value, 10);
    if (!(grade >= 1 && grade <= 12)) { showMsg('feMsg', 'Add your grade from 1 to 12.', 'err'); return; }
    const { error } = await sb.rpc('fg_update_my_member_details', {
      p_entry: editing.id, p_grade: grade,
      p_guardian_name: $('feGuardian').value.trim(), p_guardian_email: $('feGuardianEmail').value.trim(),
    });
    if (error) { showMsg('feMsg', error.message, 'err'); return; }
    showMsg('feMsg', 'Your details are saved.', 'ok');
    loadMine();
  }

  async function withdraw(id) {
    if (!confirm('Withdraw this project from the fair? Your teammates will be withdrawn too.')) return;
    const { error } = await sb.rpc('fg_decide_entry', { p_entry: id, p_action: 'withdraw', p_note: null });
    if (error) { fgToast(esc(error.message), 'err'); return; }
    loadMine();
  }

  if (!document.getElementById('sec-fairreg')) return;
  wire();
  onSectionLoad('fairreg', loadMine);
})();
