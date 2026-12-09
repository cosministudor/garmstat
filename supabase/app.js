(() => {
    let url = '';
    let anonKey = '';
    let client = null;
    let liveActivities = [];

    function showNotice(title, message) {
        const notice = document.querySelector('.notice');
        if (!notice) return;
        notice.querySelector('strong')?.remove();
        notice.innerHTML = `<strong>ⓘ</strong><div><strong>${title}</strong><span>${message}</span></div>`;
    }

    function formatDuration(seconds) {
        const minutes = Math.round((Number(seconds) || 0) / 60);
        if (minutes >= 60) return `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, '0')}m`;
        return `${minutes} min`;
    }

    function formatDate(value) {
        return new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(value));
    }

    function mapActivity(activity) {
        return [
            activity.name,
            activity.sport,
            formatDate(activity.started_at),
            activity.distance_m == null ? '—' : `${(Number(activity.distance_m) / 1000).toFixed(1)} km`,
            formatDuration(activity.duration_seconds),
            activity.avg_heart_rate == null ? '—' : `${activity.avg_heart_rate} bpm`,
            String(activity.calories ?? 0)
        ];
    }

    function renderLive() {
        const sport = document.querySelector('#sport')?.value;
        const search = document.querySelector('#search')?.value.toLowerCase() || '';
        const all = liveActivities.map(mapActivity).filter(activity =>
            (sport === 'Toate sporturile' || activity[1] === sport) &&
            activity.join(' ').toLowerCase().includes(search)
        );

        document.querySelector('#rows').innerHTML = all.map(activity => `<tr>
      <td><span class="sport"><i class="dot" style="background:${({ Alergare: '#a18eff', Ciclism: '#5cc2ad', Drumeții: '#d6a45e', Înot: '#65a9e8', 'Sală / Fitness': '#e58c9a' })[activity[1]] || '#9aa6b2'}"></i>${activity[0]} <small style="color:#788498">· ${activity[1]}</small></span></td>
      <td>${activity[2]}</td><td>${activity[3]}</td><td>${activity[4]}</td><td>${activity[5]}</td><td>${activity[6]} kcal</td>
    </tr>`).join('') || '<tr><td colspan="6">No activities found for the selected filters.</td></tr>';

        document.querySelector('#count').innerHTML = all.length;
        const km = all.reduce((total, activity) => total + (parseFloat(activity[3]) || 0), 0);
        document.querySelector('#distance').innerHTML = km.toFixed(1) + '<small>km</small>';
        document.querySelector('#calories').innerHTML = all.reduce((total, activity) => total + Number(activity[6]), 0).toLocaleString('en-US') + '<small>kcal</small>';
    }

    async function loadLiveActivities() {
        const { data, error } = await client
            .from('activities')
            .select('name,sport,started_at,duration_seconds,distance_m,calories,avg_heart_rate')
            .order('started_at', { ascending: false });

        if (error) {
            showNotice('Database connection unavailable', error.message);
            return;
        }

        liveActivities = data || [];
        window.render = renderLive;
        renderLive();
        showNotice('Live Supabase data', `${liveActivities.length} activities visible under your account's RLS policies.`);
    }

    function syncAccount(session) {
        const bottom = document.querySelector('.bottom');
        const demoBadge = document.querySelector('.demo');
        const garminSection = document.querySelector('#garmin-section');
        const garminNavButton = document.querySelector('#garmin-nav-button');
        const garminWelcomeButton = document.querySelector('#garmin-welcome-button');
        if (!bottom || !demoBadge) return;

        if (session?.user) {
            garminSection?.classList.remove('hidden');
            garminNavButton?.classList.remove('hidden');
            garminWelcomeButton?.classList.remove('hidden');
            bottom.innerHTML = `◉ &nbsp; ${session.user.email || 'Signed in'}<br><small style="color:#68758a">Live account</small>`;
            demoBadge.innerHTML = '● LIVE DATA';
            document.querySelector('#auth-signout')?.classList.remove('hidden');
        } else {
            garminSection?.classList.add('hidden');
            garminNavButton?.classList.add('hidden');
            garminWelcomeButton?.classList.add('hidden');
            bottom.innerHTML = '◉ &nbsp; Guest Account<br><small style="color:#68758a">Demonstration account</small>';
            demoBadge.innerHTML = '● DEMO MODE';
        }
    }

    function openAuthModal() {
        let modal = document.querySelector('#auth-modal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'auth-modal';
            modal.className = 'modal hidden';
            modal.innerHTML = `<div class="dialog"><button type="button" class="close auth-close" onclick="closeAuthModal()">×</button><h2>Garmin Stats Account</h2><div class="auth-tabs"><button id="auth-tab-signin" class="auth-tab active" type="button">Sign in</button><button id="auth-tab-register" class="auth-tab" type="button">Register</button></div><div id="auth-message"></div><div id="auth-signin-form"><input id="auth-email" type="email" placeholder="Email" autocomplete="email"><input id="auth-password" type="password" placeholder="Password" autocomplete="current-password"><button id="auth-signin" class="btn" type="button">Sign in</button><button id="auth-reset" class="btn secondary" type="button">Forgot password</button></div><div id="auth-register-form" class="hidden"><input id="auth-name" type="text" placeholder="Display name" autocomplete="name"><input id="auth-register-email" type="email" placeholder="Email" autocomplete="email"><input id="auth-register-password" type="password" placeholder="Password (minimum 6 characters)" autocomplete="new-password"><input id="auth-register-confirm" type="password" placeholder="Confirm password" autocomplete="new-password"><button id="auth-signup" class="btn" type="button">Create account</button></div><button id="auth-signout" class="btn secondary hidden" type="button">Sign out</button></div>`;
            document.body.appendChild(modal);

            document.querySelector('#auth-tab-signin').addEventListener('click', () => setAuthMode('signin'));
            document.querySelector('#auth-tab-register').addEventListener('click', () => setAuthMode('register'));
            document.querySelector('#auth-signin').addEventListener('click', () => authenticate('signin'));
            document.querySelector('#auth-signup').addEventListener('click', () => authenticate('signup'));
            document.querySelector('#auth-reset').addEventListener('click', resetPassword);
            document.querySelector('#auth-signout').addEventListener('click', signOut);
        }
        modal.classList.remove('hidden');
    }

    function setAuthMode(mode) {
        const signinTab = document.querySelector('#auth-tab-signin');
        const registerTab = document.querySelector('#auth-tab-register');
        const signinForm = document.querySelector('#auth-signin-form');
        const registerForm = document.querySelector('#auth-register-form');
        const message = document.querySelector('#auth-message');

        signinTab?.classList.toggle('active', mode === 'signin');
        registerTab?.classList.toggle('active', mode === 'register');
        signinForm?.classList.toggle('hidden', mode !== 'signin');
        registerForm?.classList.toggle('hidden', mode !== 'register');
        if (message) {
            message.textContent = '';
            message.className = '';
        }
    }

    window.closeAuthModal = function () {
        document.querySelector('#auth-modal')?.classList.add('hidden');
    };

    window.startGarminConnection = async function () {
        if (!client) {
            openModal();
            return;
        }

        const { data: { session } } = await client.auth.getSession();
        if (!session) {
            openAuthModal();
            return;
        }

        const { data, error } = await client.functions.invoke('garmin-oauth', {
            body: { action: 'start' }
        });

        if (error) {
            showNotice('Garmin connection unavailable', error.message);
            openModal();
            return;
        }

        showNotice('Garmin connected', 'Personal API authorization completed. Synchronizing recent activities...');

        const { data: syncData, error: syncError } = await client.functions.invoke('garmin-oauth', {
            body: { action: 'sync' }
        });

        if (syncError) {
            showNotice('Garmin sync unavailable', syncError.message);
            return;
        }

        showNotice('Garmin synchronized', `${syncData?.synced ?? 0} recent activities imported.`);
        await loadGarminConnection();
        await loadLiveActivities();
    };

    async function loadGarminConnection() {
        const { data, error } = await client
            .from('garmin_connections')
            .select('status,last_sync_at')
            .eq('provider', 'garmin_personal')
            .maybeSingle();

        if (error || !data) return;

        const status = document.querySelector('.connection .status');
        const button = document.querySelector('.connection .btn');
        if (status) {
            status.textContent = data.status === 'connected'
                ? '● Connected'
                : '● Connection pending';
        }
        if (button && data.status === 'connected') {
            button.textContent = 'Sync Garmin →';
        }
    }

    async function authenticate(mode) {
        const name = mode === 'signup'
            ? document.querySelector('#auth-name').value.trim()
            : '';
        const email = mode === 'signup'
            ? document.querySelector('#auth-register-email').value.trim()
            : document.querySelector('#auth-email').value.trim();
        const password = mode === 'signup'
            ? document.querySelector('#auth-register-password').value
            : document.querySelector('#auth-password').value;
        const message = document.querySelector('#auth-message');
        if (mode === 'signup') {
            const confirmPassword = document.querySelector('#auth-register-confirm').value;
            if (!name) {
                message.textContent = 'Enter a display name.';
                message.className = 'auth-error';
                return;
            }
            if (password !== confirmPassword) {
                message.textContent = 'Passwords do not match.';
                message.className = 'auth-error';
                return;
            }
        }

        const options = mode === 'signup' && name
            ? { data: { display_name: name } }
            : undefined;
        const result = mode === 'signin'
            ? await client.auth.signInWithPassword({ email, password })
            : await client.auth.signUp({ email, password, options });

        if (result.error) {
            const duplicate = /already|exists|registered|duplicate|identity/i.test(`${result.error.message} ${result.error.code ?? ''}`);
            if (mode === 'signup' && duplicate) {
                message.innerHTML = 'This email is already registered. <button id="auth-existing-login" type="button">Login instead</button>';
                message.className = 'auth-error auth-existing';
                document.querySelector('#auth-existing-login')?.addEventListener('click', () => {
                    setAuthMode('signin');
                    document.querySelector('#auth-email').value = email;
                    document.querySelector('#auth-password').focus();
                });
            } else {
                message.textContent = result.error.message;
                message.className = 'auth-error';
            }
            return;
        }

        if (mode === 'signup' && result.data?.user?.identities?.length === 0) {
            message.innerHTML = 'This email is already registered. <button id="auth-existing-login" type="button">Login instead</button>';
            message.className = 'auth-error auth-existing';
            document.querySelector('#auth-existing-login')?.addEventListener('click', () => {
                setAuthMode('signin');
                document.querySelector('#auth-email').value = email;
                document.querySelector('#auth-password').focus();
            });
            return;
        }

        message.textContent = mode === 'signup'
            ? 'Account created. Confirm the email if confirmation is enabled.'
            : 'Signed in successfully.';
        message.className = 'auth-success';
    }

    async function resetPassword() {
        const email = document.querySelector('#auth-email').value.trim();
        const message = document.querySelector('#auth-message');
        if (!email) {
            message.textContent = 'Enter your email address first.';
            message.className = 'auth-error';
            return;
        }

        const redirectTo = `${window.location.origin}/`;
        const { error } = await client.auth.resetPasswordForEmail(email, { redirectTo });
        message.textContent = error ? error.message : 'Password reset email sent.';
        message.className = error ? 'auth-error' : 'auth-success';
    }

    async function updatePassword() {
        const password = document.querySelector('#auth-password').value;
        const message = document.querySelector('#auth-message');
        const { error } = await client.auth.updateUser({ password });
        message.textContent = error ? error.message : 'Password updated successfully.';
        message.className = error ? 'auth-error' : 'auth-success';
    }

    async function signOut() {
        await client.auth.signOut();
        window.location.reload();
    }

    async function init() {
        try {
            const configResponse = await fetch('/api/config', { headers: { Accept: 'application/json' } });
            if (configResponse.ok) {
                const config = await configResponse.json();
                url = config.supabaseUrl || '';
                anonKey = config.supabasePublishableKey || '';
            }
        } catch {
            // Vercel config is unavailable in local static-preview mode.
        }

        if (!url || !anonKey) {
            try {
                const localConfigResponse = await fetch('/supabase/runtime-config.json', { headers: { Accept: 'application/json' } });
                if (localConfigResponse.ok) {
                    const localConfig = await localConfigResponse.json();
                    url = localConfig.supabaseUrl || '';
                    anonKey = localConfig.supabasePublishableKey || '';
                }
            } catch {
                // Demo mode remains available when no runtime config is present.
            }
        }

        if (!document.querySelector('#auth-modal-styles')) {
            const styles = document.createElement('style');
            styles.id = 'auth-modal-styles';
            styles.textContent = `
                #auth-modal.modal{position:fixed;inset:0;z-index:1000;background:#000b;display:grid;place-items:center;padding:20px}
                #auth-modal .dialog{width:min(380px,100%);position:relative;display:grid;gap:12px;padding:24px;border:1px solid #293243;border-radius:8px;background:#171e2a}
                #auth-modal h2{margin:0 0 4px;font:700 20px Manrope}
                #auth-modal input{width:100%;border:1px solid #293243;border-radius:6px;background:#111722;color:#f2f4fa;padding:11px}
                #auth-modal .close{position:absolute;top:10px;right:10px;border:0;background:none;color:#9aa4b6;font-size:20px;cursor:pointer}
                #auth-modal .secondary{background:#293243}
                #auth-modal.auth-gate .auth-close{display:none}
                #auth-modal .auth-tabs{display:grid;grid-template-columns:1fr 1fr;gap:6px;padding:4px;border:1px solid #293243;border-radius:8px}
                #auth-modal .auth-tab{height:36px;border:0;border-radius:5px;background:transparent;color:#9aa4b6;font-weight:700;cursor:pointer}
                #auth-modal .auth-tab.active{background:#292641;color:#c5baff}
                #auth-modal #auth-signin-form,#auth-modal #auth-register-form{display:grid;gap:12px}
                #auth-message.auth-error{color:#f29aa7;font-size:12px}#auth-message.auth-success{color:#8ed0c2;font-size:12px}
                #auth-message.auth-existing button{border:0;border-bottom:1px solid currentColor;background:none;color:#c5baff;padding:0;font-weight:700;cursor:pointer}
            `;
            document.head.appendChild(styles);
        }

        if (!url || !anonKey || url.includes('YOUR_') || anonKey.includes('YOUR_')) {
            showNotice('Demo mode', 'Configure the Vercel API config or local runtime config to enable live Supabase data.');
            return;
        }

        client = window.supabase.createClient(url, anonKey);
        const { data: { session } } = await client.auth.getSession();
        syncAccount(session);

        client.auth.onAuthStateChange((event, nextSession) => {
            syncAccount(nextSession);

            if (event === 'PASSWORD_RECOVERY') {
                openAuthModal();
                document.querySelector('#auth-signin-form').className = 'hidden';
                document.querySelector('#auth-register-form').className = 'hidden';
                document.querySelector('#auth-tab-signin').className = 'auth-tab hidden';
                document.querySelector('#auth-tab-register').className = 'auth-tab hidden';
                document.querySelector('#auth-signin-form').innerHTML = '<input id="auth-password-recovery" type="password" placeholder="New password (minimum 6 characters)" autocomplete="new-password"><button id="auth-reset" class="btn" type="button">Update password</button>';
                document.querySelector('#auth-reset').addEventListener('click', updatePassword);
                document.querySelector('#auth-message').textContent = 'Enter a new password and choose Update password.';
                document.querySelector('#auth-message').className = 'auth-success';
            } else if (nextSession) {
                document.querySelector('#auth-modal')?.classList.remove('auth-gate');
                document.querySelector('#auth-modal')?.classList.add('hidden');
                loadLiveActivities();
                loadGarminConnection();
                const signOutButton = document.querySelector('#auth-signout');
                if (signOutButton) signOutButton.classList.remove('hidden');
            } else {
                window.render = undefined;
            }
        });

        const accountButton = document.querySelector('.bottom');
        accountButton?.addEventListener('click', openAuthModal);

        if (session) {
            document.querySelector('#auth-modal')?.classList.remove('auth-gate');
            document.querySelector('#auth-modal')?.classList.add('hidden');
            await loadLiveActivities();
            await loadGarminConnection();
        } else {
            openAuthModal();
            document.querySelector('#auth-modal')?.classList.add('auth-gate');
        }

        if (new URLSearchParams(window.location.search).get('garmin') === 'connected') {
            showNotice('Garmin connected', 'Personal API authorization completed successfully.');
        }
    }

    init();
})();
