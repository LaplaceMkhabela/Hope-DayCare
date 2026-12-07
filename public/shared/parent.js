/** Alpine app for the single-page parent portal. Hash routes: #/dashboard, #/profile, #/profile/edit,
 *  #/children, #/children/:id, #/apply, #/payments */
document.addEventListener('alpine:init', () => {
  const SESSION_KEY = 'hdc_session';
  const readSession = () => {
    try { return JSON.parse(localStorage.getItem(SESSION_KEY)); } catch { return null; }
  };
  const session = readSession();
  if (!session) { location.replace('../login/Login.html'); return; }
  if (session.role !== 'parent') { location.replace('../dashboard/staff_dashboard.html'); return; }

  const NAV = [
    { id: 'dashboard', label: 'Dashboard',   icon: 'dashboard' },
    { id: 'profile',   label: 'My profile',  icon: 'person' },
    { id: 'children',  label: 'My children', icon: 'face' },
    { id: 'payments',  label: 'My payments', icon: 'payments' }
  ];
  const blankApp = () => ({ firstName: '', surname: '', dob: '', sex: '', allergies: '', relation: 'guardian' });

  Alpine.data('portal', () => ({
    nav: NAV, route: ['dashboard'], menu: false, loading: false, error: '', toast: '',
    dash: null, me: {}, form: {}, kids: [], child: null, pay: null, showBreakdown: false,
    application: blankApp(), pw: { open: false, current: '', next: '', error: '' },

    init() {
      const go = () => { this.route = (location.hash.replace('#/', '') || 'dashboard').split('/'); this.menu = false; this.load(); };
      window.addEventListener('hashchange', go); go();
    },
    get section() { return this.route[0]; },
    get title() { return ({ dashboard: 'Dashboard', profile: this.route[1] ? 'Edit profile' : 'My profile', children: this.route[1] ? 'Child profile' : 'My children', apply: 'Apply for a space', payments: 'My payments' })[this.section] || ''; },
    money: n => 'R ' + Number(n || 0).toLocaleString('en-ZA', { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
    initials: n => (n || '').split(' ').map(w => w[0]).slice(0, 2).join('').toUpperCase(),
    flash(t) { this.toast = t; setTimeout(() => this.toast = '', 2500); },

    async run(fn) {
      this.loading = true; this.error = '';
      try { await fn(); } catch (e) { this.error = e.message; return false; } finally { this.loading = false; }
      return true;
    },
    load() {
      const [s, id] = this.route;
      return this.run(async () => {
        if (s === 'dashboard') this.dash = await api('GET', '/parent/dashboard');
        if (s === 'profile')   { this.me = await api('GET', '/parent/profile'); this.form = { ...this.me }; }
        if (s === 'children' && !id) this.kids = (await api('GET', '/parent/children')).items;
        if (s === 'children' && id)  this.child = await api('GET', '/parent/children/' + encodeURIComponent(id));
        if (s === 'payments')  { this.pay = await api('GET', '/parent/payments'); this.showBreakdown = false; }
        if (s === 'apply')     this.application = blankApp();
      });
    },

    saveProfile() {
      if (!this.form.firstName || !this.form.surname) return (this.error = 'First name and surname are required.');
      return this.run(async () => {
        this.me = await api('PATCH', '/parent/profile', this.form);
        this.flash('Profile saved'); location.hash = '#/profile';
      });
    },
    async changePassword() {
      const p = this.pw; p.error = '';
      if (!/^(?=.*[A-Za-z])(?=.*\d).{8,}$/.test(p.next)) return (p.error = 'Use 8+ characters with a letter and a number.');
      try { await api('PUT', '/parent/password', { currentPassword: p.current, newPassword: p.next }); }
      catch (e) { return (p.error = e.message); }
      Object.assign(p, { open: false, current: '', next: '' }); this.flash('Password updated');
    },
    sendApplication() {
      const a = this.application;
      if (!a.firstName || !a.surname || !a.dob || !a.sex) return (this.error = 'Please complete all required fields.');
      return this.run(async () => { await api('POST', '/parent/applications', a); this.flash('Application sent to Hope Day Care'); location.hash = '#/children'; });
    },
    async logout() {
      try { await api('POST', '/auth/logout'); } catch (e) { /* backend session not wired yet */ }
      try { localStorage.removeItem(SESSION_KEY); } catch (e) {}
      location.href = '../login/Login.html';
    }
  }));
});