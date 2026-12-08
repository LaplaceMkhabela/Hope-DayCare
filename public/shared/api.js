/** Tiny fetch wrapper: JSON in/out, session header, 401 -> login. */
window.api = async function (method, path, body) {
  var session = null;
  try { session = JSON.parse(localStorage.getItem('hdc_session')); } catch (e) {}

  var headers = {};
  if (body) headers['Content-Type'] = 'application/json';
  if (session && session.id) headers['X-User-Id'] = session.id;

  const res = await fetch('/api' + path, {
    method,
    credentials: 'include',
    headers,
    body: body ? JSON.stringify(body) : undefined
  });
  if (res.status === 401) { location.replace('../login/Login.html'); throw new Error('Session expired'); }
  const data = res.status === 204 ? null : await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data && (data.error || data.message)) || 'Request failed (' + res.status + ')');
  return data;
};
