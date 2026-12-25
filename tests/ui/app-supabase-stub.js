// The whole app without a login (see tests/ui/README.md, «Стенд всего приложения»).
// A signed-in test user and a backend that answers every request with nothing: each screen
// opens in its empty state. Every rpc call is kept in window.__rpcCalls.
const calls = (window.__rpcCalls = []);

function answer(result) {
  const chain = new Proxy(function () {}, {
    get(_, key) {
      if (key === 'then') return (resolve) => resolve(result);
      if (key === 'single' || key === 'maybeSingle') return () => answer({ data: null, error: null });
      return () => chain;
    },
    apply() { return chain; },
  });
  return chain;
}

const session = { user: { id: '00000000-0000-4000-8000-000000000001', email: 'stand@example.com' }, access_token: 'stand' };

export const isSupabaseConfigured = true;
export const isSupabaseReachable = async () => true;
// Issue #207: this stand is never without a connection.
export const readStoredSession = () => null;
export const setOfflinePerson = () => {};
export const forgetKeptReads = async () => {};
export const supabase = {
  auth: {
    getSession: async () => ({ data: { session }, error: null }),
    getUser: async () => ({ data: { user: session.user }, error: null }),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
    signOut: async () => ({ error: null }),
  },
  from: () => answer({ data: [], error: null }),
  rpc: (name, args) => {
    calls.push({ name, args });
    return answer({ data: [], error: null });
  },
  storage: { from: () => ({ createSignedUrl: async () => ({ data: null, error: null }), getPublicUrl: () => ({ data: { publicUrl: '' } }), upload: async () => ({ data: null, error: null }), download: async () => ({ data: null, error: { message: 'Object not found' } }), list: async () => ({ data: [], error: null }), remove: async () => ({ data: [], error: null }) }) },
  functions: { invoke: async () => ({ data: null, error: null }) },
  channel: () => answer({}),
  removeChannel: () => {},
};
