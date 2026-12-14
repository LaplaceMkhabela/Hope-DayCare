/** Alpine app for the single-page dashboard. Hash routes: #/dashboard, #/attendance, ... */
document.addEventListener('alpine:init', () => {
  const SESSION_KEY = 'hdc_session';
  const readSession = () => {
    try { return JSON.parse(localStorage.getItem(SESSION_KEY)); } catch { return null; }
  };
  const session = readSession();
  if (!session) { location.replace('../login/Login.html'); return; }
  if (session.role !== 'staff') { location.replace('../dashboard/parent_dashboard.html'); return; }
  const NAV = [
    { id: 'dashboard', label: 'Dashboard',  icon: 'dashboard' },
    { id: 'attendance', label: 'Attendance', icon: 'fact_check' },
    { id: 'children',  label: 'Children',   icon: 'face' },
    { id: 'payments',  label: 'Payments',   icon: 'payments' },
    { id: 'staff',     label: 'Staff',      icon: 'badge' },
    { id: 'fees',      label: 'Fees',       icon: 'tune' },
    { id: 'ai',        label: 'AI Assist',  icon: 'auto_awesome' }
  ];
  const today = () => new Date().toISOString().slice(0, 10);
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const emptyChild = () => ({
    firstName: '', surname: '', dob: '', sex: 'female', status: 'enrolled',
    allergies: '', parentId: '', relation: 'guardian'
  });

  Alpine.data('app', () => ({
    nav: NAV, view: 'dashboard', menu: false, loading: false, error: '', toast: '',
    // per-view state
    d: null, trend: 'daily',
    enrollOpen: false, enrollLoading: false, pendingKids: [], enrollingId: null,
    date: today(), roll: [], q: '', dirty: false, saved: false,
    status: 'enrolled', kids: { items: [], counts: {}, parents: [] },
    child: emptyChild(), childSaving: false,
    month: today().slice(0, 7), pay: { summary: {}, records: [], yearly: [] }, payFilter: 'all', recordQuery: '',
    monthNames: MONTHS, pickerOpen: false, pickerYear: Number(today().slice(0, 4)),
    generating: false, generated: false,
    staff: { items: [], counts: {} },
    staffForm: { open: false, id: null, firstName: '', surname: '', phone: '', email: '', jobTitle: '', password: '', isActive: true },
    staffSaving: false,
    fees: { baseFee: 0, discountPct: 0 },
    chat: [{ role: 'ai', text: "Hi! Ask me about attendance, unpaid fees, staff or parent messages." }], msg: '', thinking: false,

    init() {
      const go = () => { this.view = (location.hash.replace('#/', '') || 'dashboard'); this.menu = false; this.load(); };
      window.addEventListener('hashchange', go); go();
    },
    get title() {
      if (this.view === 'payment-records') return 'Payment Records';
      if (this.view === 'add-child') return 'Add Child';
      return (NAV.find(n => n.id === this.view) || NAV[0]).label;
    },
    money: n => 'R ' + Number(n || 0).toLocaleString('en-ZA', { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
    initials: n => (n || '').split(' ').map(w => w[0]).slice(0, 2).join('').toUpperCase(),
    flash(t) { this.toast = t; setTimeout(() => this.toast = '', 2500); },

    async run(fn) {
      this.loading = true; this.error = '';
      try { await fn(); } catch (e) { this.error = e.message; } finally { this.loading = false; }
    },
    load() {
      const v = this.view;
      return this.run(async () => {
        if (v === 'dashboard')  this.d = await api('GET', '/dashboard/summary');
        if (v === 'attendance') { this.roll = (await api('GET', '/attendance?date=' + this.date)).items; this.dirty = false; this.saved = false; }
        if (v === 'children')   this.kids = await api('GET', `/children?status=${this.status}&q=${encodeURIComponent(this.q)}`);
        if (v === 'add-child')  this.kids = await api('GET', '/children?status=enrolled&q=');
        if (v === 'payments' || v === 'payment-records') this.pay = await api('GET', '/payments?month=' + this.month);
        if (v === 'staff')      this.staff = await api('GET', '/staff');
        if (v === 'fees')       this.fees = await api('GET', '/fees');
      });
    },

    // dashboard
    get bars() { return this.d ? (this.trend === 'daily' ? this.d.attendanceDaily : this.d.attendanceMonthly) : []; },
    get todayLabel() {
      return new Date().toLocaleDateString('en-GB', { weekday: 'long' }) + ' · ' + today();
    },
    get todayShort() { return new Date().toLocaleDateString('en-GB', { weekday: 'short' }); },
    trendHeight(pct) {
      const n = Number(pct) || 0;
      return n > 0 ? Math.max(3, Math.min(100, n)) : 0;
    },
    get ringOuter() {
      const expected = Number((this.d && this.d.expectedYtd) || 0);
      const pct = expected ? Math.max(0, Math.min(1, Number(this.d.revenueYtd || 0) / expected)) : 0;
      return Math.round(264 * pct) + ' 264';
    },
    get ringInner() {
      const best = Number((this.d && this.d.bestMonth) || 0);
      const pct = best ? Math.max(0, Math.min(1, Number(this.d.avgMonthly || 0) / best)) : 0;
      return Math.round(170 * pct) + ' 170';
    },
    async openEnroll() {
      this.error = '';
      this.enrollOpen = true;
      this.enrollLoading = true;
      try {
        this.pendingKids = (await api('GET', '/children?status=pending&q=')).items;
      } catch (e) {
        this.error = e.message;
      } finally {
        this.enrollLoading = false;
      }
    },
    closeEnroll() { this.enrollOpen = false; },
    async enrollChild(k) {
      if (this.enrollingId) return;
      this.enrollingId = k.id;
      this.error = '';
      try {
        await api('PATCH', '/children/' + k.id, { status: 'enrolled' });
        this.pendingKids = this.pendingKids.filter((c) => c.id !== k.id);
        this.d = await api('GET', '/dashboard/summary');
        this.flash(k.name + ' enrolled');
        if (!this.pendingKids.length) this.enrollOpen = false;
      } catch (e) {
        this.error = e.message;
      } finally {
        this.enrollingId = null;
      }
    },

    // attendance
    get filteredRoll() { return this.roll.filter(r => r.name.toLowerCase().includes(this.q.toLowerCase())); },
    get presentCount() { return this.roll.filter(r => r.present).length; },
    toggle(r) { r.present = !r.present; this.dirty = true; },
    saveAttendance() {
      return this.run(async () => {
        await api('PUT', '/attendance?date=' + this.date, { records: this.roll.map(r => ({ childId: r.childId, present: r.present })) });
        this.roll = (await api('GET', '/attendance?date=' + this.date)).items;
        this.dirty = false; this.saved = true;
        this.flash('Attendance saved');
      });
    },

    // children
    relationLabel(r) {
      return r ? r.charAt(0).toUpperCase() + r.slice(1) : 'Guardian';
    },
    statusDot(s) {
      return s === 'enrolled' ? 'bg-success' : (s === 'pending' ? 'bg-secondary' : 'bg-outline');
    },
    avatarTone(i) {
      const tones = [
        'bg-secondary-container text-on-secondary-container',
        'bg-tertiary-container text-on-tertiary-container',
        'bg-primary-container text-on-primary-container'
      ];
      return tones[i % tones.length];
    },
    async enrollChildInList(k) {
      if (this.enrollingId) return;
      this.enrollingId = k.id;
      this.error = '';
      try {
        await api('PATCH', '/children/' + k.id, { status: 'enrolled' });
        this.kids.items = this.kids.items.filter((c) => c.id !== k.id);
        this.kids.counts.pending = Math.max(0, Number(this.kids.counts.pending || 0) - 1);
        this.kids.counts.enrolled = Number(this.kids.counts.enrolled || 0) + 1;
        this.flash(k.name + ' enrolled');
      } catch (e) {
        this.error = e.message;
      } finally {
        this.enrollingId = null;
      }
    },
    newChild() {
      this.error = '';
      this.child = emptyChild();
    },
    async saveChild() {
      const f = this.child;
      this.childSaving = true; this.error = '';

      try {
        const created = await api('POST', '/children', {
          firstName: f.firstName.trim(),
          surname: f.surname.trim(),
          dob: f.dob,
          sex: f.sex,
          status: f.status,
          allergies: f.allergies.trim() || null,
          parentId: f.parentId || null,
          relation: f.relation
        });
        this.status = created.status === 'pending' ? 'pending' : 'enrolled';
        this.child = emptyChild();
        this.flash('Child profile created');
        location.hash = '#/children';
      } catch (e) {
        this.error = e.message;
      } finally {
        this.childSaving = false;
      }
    },

    // payments
    get monthLabel() {
      const [year, month] = this.month.split('-');
      return MONTHS[Number(month) - 1] + ' ' + year;
    },
    openPicker() { this.pickerYear = Number(this.month.slice(0, 4)); this.pickerOpen = true; },
    closePicker() { this.pickerOpen = false; },
    shiftYear(delta) { this.pickerYear += delta; },
    selectMonth(index) {
      this.month = this.pickerYear + '-' + String(index + 1).padStart(2, '0');
      this.pickerOpen = false;
      return this.load();
    },
    get yearBars() { return this.pay.yearly || []; },
    get chartStep() {
      const peak = Math.max(0, ...this.yearBars.map(m => Number(m.collected) || 0));
      return Math.max(1000, Math.ceil(peak / 4 / 1000) * 1000);
    },
    get chartMax() { return this.chartStep * 4; },
    get chartTicks() {
      return [4, 3, 2, 1, 0].map(n => n === 0 ? '0' : (n * this.chartStep / 1000) + 'k');
    },
    barHeight(value) {
      const pct = Math.round((Number(value || 0) / this.chartMax) * 100);
      return value > 0 ? Math.max(2, Math.min(100, pct)) : 0;
    },
    get balanceRemaining() {
      return Math.max(0, Number(this.pay.summary.expected || 0) - Number(this.pay.summary.collected || 0));
    },
    get paidPct() {
      const expected = Number(this.pay.summary.expected || 0);
      return expected ? Math.round((Number(this.pay.summary.collected || 0) / expected) * 100) : 0;
    },
    get records() { return this.pay.records || []; },
    get paidCount() { return this.records.filter(r => r.status === 'paid').length; },
    get unpaidCount() { return this.records.filter(r => r.status !== 'paid').length; },
    get filteredRecords() {
      const q = this.recordQuery.trim().toLowerCase();
      return this.records.filter(r => {
        const matchesStatus = this.payFilter === 'all' || r.status === this.payFilter;
        const haystack = (r.parent + ' ' + (r.phone || '')).toLowerCase();
        return matchesStatus && (!q || haystack.includes(q));
      });
    },
    markPaid(r) {
      return this.run(async () => {
        await api('PATCH', '/payments/' + r.id, { status: 'paid' });
        this.pay = await api('GET', '/payments?month=' + this.month);
        this.flash('Marked as paid');
      });
    },
    generate() {
      if (this.generating) return;
      return this.run(async () => {
        this.generating = true;
        this.generated = false;
        try {
          await api('POST', '/payments/generate', { month: this.month });
          this.pay = await api('GET', '/payments?month=' + this.month);
          this.generated = true;
          this.flash('Payments generated');
          setTimeout(() => { this.generated = false; }, 2000);
        } finally {
          this.generating = false;
        }
      });
    },

    // fees
    get preview() {
      const out = []; let f = this.fees.baseFee, sum = 0;
      for (let n = 1; n <= 5; n++) { sum += f; out.push({ n, total: sum }); f = f * (1 - this.fees.discountPct / 100); }
      return out;
    },
    saveFees() { return this.run(async () => { this.fees = await api('PUT', '/fees', this.fees); this.flash('Fee settings saved'); }); },

    // staff
    newStaff() {
      this.error = '';
      this.staffForm = { open: true, id: null, firstName: '', surname: '', phone: '', email: '', jobTitle: '', password: '', isActive: true };
    },
    editStaff(s) {
      this.error = '';
      this.staffForm = {
        open: true, id: s.id,
        firstName: s.firstName || '', surname: s.surname || '', phone: s.phone || '',
        email: s.email || '', jobTitle: s.jobTitle || '', password: '', isActive: s.isActive !== false
      };
    },
    closeStaff() { this.staffForm.open = false; },
    async saveStaff() {
      const f = this.staffForm;
      const body = {
        firstName: f.firstName.trim(), surname: f.surname.trim(), phone: f.phone.trim(),
        email: f.email.trim(), jobTitle: f.jobTitle.trim(), isActive: f.isActive
      };
      if (f.password) body.password = f.password;

      this.staffSaving = true; this.error = '';
      try {
        if (f.id) await api('PATCH', '/staff/' + f.id, body);
        else await api('POST', '/staff', body);
        this.staff = await api('GET', '/staff');
        this.closeStaff();
        this.flash(f.id ? 'Staff member updated' : 'Staff member added');
      } catch (e) {
        this.error = e.message;
      } finally {
        this.staffSaving = false;
      }
    },

    // AI
    async ask(text) {
      text = (text || this.msg).trim(); if (!text) return;
      const history = this.chat
        .filter(m => m.role === 'me' || m.role === 'ai')
        .slice(-8)
        .map(m => ({ role: m.role === 'me' ? 'user' : 'assistant', content: m.text }));
      this.chat.push({ role: 'me', text }); this.msg = ''; this.thinking = true;
      try { this.chat.push({ role: 'ai', text: (await api('POST', '/ai/chat', { message: text, history })).reply }); }
      catch (e) { this.chat.push({ role: 'ai', text: 'Sorry — ' + e.message }); }
      finally { this.thinking = false; }
    },

    async logout() {
      try { await api('POST', '/auth/logout'); } catch (e) { /* backend session not wired yet */ }
      try { localStorage.removeItem(SESSION_KEY); } catch (e) {}
      location.href = '../login/Login.html';
    }
  }));
});