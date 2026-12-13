/**
 * Hope Day Care — shared auth logic + Alpine components.
 * Load this with a plain <script> BEFORE the (deferred) Alpine script.
 *
 * Accounts live in PostgreSQL behind the Express API (`/users`). Only the
 * signed-in session is cached in localStorage — passwords never are.
 */
(function () {
  'use strict';

  var KEYS = { session: 'hdc_session' };
  // Paths are relative to /pages/<name>/ — login and signup sit at the same depth.
  var ROUTES = {
    login: '../login/Login.html',
    signup: '../signup/CreateAccount.html',
    dashboards: {
      parent: '../dashboard/parent_dashboard.html',
      staff: '../dashboard/staff_dashboard.html'
    }
  };

  function dashboardFor(role) {
    return ROUTES.dashboards[role] || ROUTES.dashboards.parent;
  }

  /* ---------- storage ---------- */
  function read(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key)) || fallback; } catch (e) { return fallback; }
  }
  function write(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); }
    catch (e) { throw new Error('Could not save data in this browser (storage is blocked).'); }
  }

  /* ---------- helpers ---------- */
  function normalizePhone(raw) {
    var s = String(raw || '').replace(/[\s\-()]/g, '');
    if (s.indexOf('+27') === 0) s = '0' + s.slice(3);
    else if (/^27\d{9}$/.test(s)) s = '0' + s.slice(2);
    return s;
  }
  // POST JSON to the API and turn non-2xx responses into Error objects.
  function api(path, body) {
    return fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (payload) {
        if (!res.ok) {
          var err = new Error(payload.error || 'Request failed (' + res.status + ').');
          err.status = res.status;
          throw err;
        }
        return payload;
      });
    }, function () {
      throw new Error('Could not reach the server. Check your connection and try again.');
    });
  }

  /* ---------- validation (shared by both forms) ---------- */
  var rules = {
    firstName:       function (v) { return v.trim() ? '' : 'Enter your first name.'; },
    surname:         function (v) { return v.trim() ? '' : 'Enter your surname.'; },
    phone:           function (v) { return /^0\d{9}$/.test(normalizePhone(v)) ? '' : 'Enter a valid SA phone number, e.g. 081 456 5643.'; },
    email:           function (v) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim()) ? '' : 'Enter a valid email address.'; },
    street:          function (v) { return v.trim() ? '' : 'Enter your street address.'; },
    province:        function (v) { return v ? '' : 'Select a province.'; },
    city:            function (v) { return v.trim() ? '' : 'Enter your city.'; },
    postalCode:      function (v) { return /^\d{4}$/.test(v.trim()) ? '' : 'Postal code is 4 digits.'; },
    emergencyName:   function (v) { return v.trim() ? '' : 'Enter an emergency contact.'; },
    emergencyPhone:  function (v, d) {
      if (rules.phone(v)) return 'Enter a valid SA phone number.';
      return normalizePhone(v) === normalizePhone(d.phone) ? 'Use a different number from your own.' : '';
    },
    password:        function (v) { return v.length >= 8 ? '' : 'Use at least 8 characters.'; },
    confirmPassword: function (v, d) { return v && v === d.password ? '' : 'Passwords do not match.'; }
  };

  function validate(fields, data) {
    var errors = {};
    fields.forEach(function (f) {
      var msg = rules[f](data[f] == null ? '' : String(data[f]), data);
      if (msg) errors[f] = msg;
    });
    return errors;
  }

  /* ---------- auth service ---------- */
  var Auth = {
    ROUTES: ROUTES,

    currentUser: function () { return read(KEYS.session, null); },

    dashboardFor: dashboardFor,

    logout: function () { try { localStorage.removeItem(KEYS.session); } catch (e) {} },

    register: function (data) {
      return api('/users', {
        phone: normalizePhone(data.phone),
        email: data.email.trim() || null,
        password: data.password,
        // Public self-registration creates parent accounts; staff are added by an admin.
        portalRole: 'parent',
        firstName: data.firstName.trim(),
        surname: data.surname.trim(),
        address: data.address || null,
        emergencyName: data.emergencyName ? data.emergencyName.trim() : null,
        emergencyPhone: data.emergencyPhone ? normalizePhone(data.emergencyPhone) : null
      }).then(Auth._startSession);
    },

    resetPassword: function (phoneRaw, email, newPassword) {
      return api('/users/reset-password', {
        phone: normalizePhone(phoneRaw),
        email: email.trim(),
        newPassword: newPassword
      });
    },

    login: function (phoneRaw, password) {
      return api('/users/login', {
        phone: normalizePhone(phoneRaw),
        password: password
      }).then(Auth._startSession);
    },

    _startSession: function (user) {
      var session = {
        id: user.id,
        name: [user.firstName || user.first_name, user.surname].filter(Boolean).join(' '),
        phone: user.phone,
        role: user.portalRole || user.portal_role
      };
      write(KEYS.session, session);
      return session;
    }
  };
  window.HopeAuth = Auth;

  /* ---------- Alpine components ---------- */
  document.addEventListener('alpine:init', function () {

    // Shared behaviour for both forms: loading/error state + password reveal.
    function baseForm() {
      return {
        errors: {}, formError: '', loading: false, showPassword: false,
        clearError: function (e) { if (e.target && e.target.name) delete this.errors[e.target.name]; this.formError = ''; },
        goToDashboard: function (roleOrSession) {
          var role = roleOrSession && typeof roleOrSession === 'object' ? roleOrSession.role : roleOrSession;
          if (!role) {
            var user = Auth.currentUser();
            role = user && user.role;
          }
          window.location.href = dashboardFor(role);
        }
      };
    }

    Alpine.data('loginForm', function () {
      return Object.assign(baseForm(), {
        phone: '', password: '',
        routes: ROUTES,

        init: function () {
          var user = Auth.currentUser();
          if (user) window.location.replace(dashboardFor(user.role));
        },

        submit: function () {
          var self = this;
          self.errors = validate(['phone'], { phone: self.phone });
          if (!self.password) self.errors.password = 'Enter your password.';
          if (Object.keys(self.errors).length) return;

          self.loading = true; self.formError = '';
          Auth.login(self.phone, self.password)
            .then(function (session) { self.goToDashboard(session); })
            .catch(function (err) { self.formError = err.message; self.loading = false; });
        }
      });
    });

    Alpine.data('signupForm', function () {
      var steps = [
        { label: 'Personal info',     title: 'Create account',        fields: ['firstName', 'surname'] },
        { label: 'Contact details',   title: 'How to reach you',      fields: ['phone', 'email'] },
        { label: 'Home address',      title: 'Where you live',        fields: ['street', 'province', 'city', 'postalCode'] },
        { label: 'Emergency contact', title: 'In case of emergency',  fields: ['emergencyName', 'emergencyPhone'] },
        { label: 'Security',          title: 'Set your password',     fields: ['password', 'confirmPassword'] }
      ];
      return Object.assign(baseForm(), {
        routes: ROUTES,
        steps: steps,
        step: 1,
        provinces: [
          { code: 'EC', name: 'Eastern Cape' }, { code: 'FS', name: 'Free State' }, { code: 'GP', name: 'Gauteng' },
          { code: 'KZN', name: 'KwaZulu-Natal' }, { code: 'LP', name: 'Limpopo' }, { code: 'MP', name: 'Mpumalanga' },
          { code: 'NC', name: 'Northern Cape' }, { code: 'NW', name: 'North West' }, { code: 'WC', name: 'Western Cape' }
        ],
        data: {
          firstName: '', surname: '', phone: '', email: '',
          street: '', province: '', city: '', postalCode: '',
          emergencyName: '', emergencyPhone: '', password: '', confirmPassword: ''
        },

        get total() { return steps.length; },
        get meta() { return steps[this.step - 1]; },
        get isLast() { return this.step === steps.length; },
        get provinceName() {
          var match = this.provinces.find(function (p) { return p.code === this.data.province; }, this);
          return match ? match.name : this.data.province;
        },

        init: function () {
          var user = Auth.currentUser();
          if (user) window.location.replace(dashboardFor(user.role));
        },

        back: function () { if (this.step > 1) { this.step--; this.formError = ''; } },

        next: function () {
          this.errors = validate(this.meta.fields, this.data);
          if (Object.keys(this.errors).length) return;
          if (!this.isLast) { this.step++; return; }
          this.submit();
        },

        submit: function () {
          var self = this;
          var address = [self.data.street, self.data.city, self.provinceName, self.data.postalCode]
            .filter(Boolean)
            .join(', ');
          self.loading = true; self.formError = '';
          Auth.register(Object.assign({}, self.data, { address: address }))
            .then(function (session) { self.goToDashboard(session); })
            .catch(function (err) {
              self.formError = err.message; self.loading = false;
              // Duplicate phone/email lives on step 2 — take the user back to fix it.
              if (err.status === 409) self.step = 2;
            });
        }
      });
    });

    // Forgot-password screen
    Alpine.data('resetForm', function () {
      return Object.assign(baseForm(), {
        routes: ROUTES,
        phone: '', email: '', password: '', confirmPassword: '', success: false,

        init: function () {
          var user = Auth.currentUser();
          if (user) window.location.replace(dashboardFor(user.role));
        },

        submit: function () {
          var self = this;
          self.errors = validate(
            ['phone', 'email', 'password', 'confirmPassword'],
            {
              phone: self.phone,
              email: self.email,
              password: self.password,
              confirmPassword: self.confirmPassword
            }
          );
          if (Object.keys(self.errors).length) return;

          self.loading = true; self.formError = '';
          Auth.resetPassword(self.phone, self.email, self.password)
            .then(function () { self.success = true; })
            .catch(function (err) { self.formError = err.message; })
            .finally(function () { self.loading = false; });
        }
      });
    });

    // Loading screen on index.html
    Alpine.data('loader', function () {
      var stages = [
        { pct: 24,  text: 'Prefetching resources...',  delay: 0 },
        { pct: 52,  text: 'Connecting to databases...', delay: 900 },
        { pct: 80,  text: 'Syncing centre records...',  delay: 1850 },
        { pct: 100, text: 'Ready!',                     delay: 2750 }
      ];
      return {
        pct: 24, text: stages[0].text,
        get done() { return this.pct === 100; },
        init: function () {
          var self = this;
          stages.slice(1).forEach(function (s) {
            setTimeout(function () { self.pct = s.pct; self.text = s.text; }, s.delay);
          });
        }
      };
    });
  });
})();