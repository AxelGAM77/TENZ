// ==========================================
// AUTENTICACIÓN — TENZ
// El registro y el inicio de sesión usan Supabase Auth desde el navegador.
// La cuenta demo se valida en el API (token firmado) porque no vive en Supabase.
// ==========================================

(() => {
  'use strict';

  const DEMO_EMAIL = 'demo@tenz.mx';
  const DEMO_TOKEN_KEY = 'tenz-demo-token';

  function supabaseClient() {
    if (!window.supabaseClient) {
      throw new Error('La autenticación no está configurada. Revisa /js/config.js.');
    }
    return window.supabaseClient;
  }

  function authMessage(error) {
    const message = String((error && error.message) || '');
    const code = String((error && error.code) || '');

    if (code === 'invalid_credentials' || /invalid login credentials/i.test(message)) {
      return 'Correo o contraseña incorrectos.';
    }
    if (code === 'email_not_confirmed' || /email not confirmed/i.test(message)) {
      return 'Confirma tu correo antes de entrar.';
    }
    if (
      code === 'user_already_exists' ||
      /already registered|already been registered/i.test(message)
    ) {
      return 'Ya existe una cuenta con ese correo.';
    }
    if (code === 'weak_password' || /password should be at least/i.test(message)) {
      return 'La contraseña necesita al menos 8 caracteres.';
    }
    if (code === 'over_email_send_rate_limit' || /rate limit|too many/i.test(message)) {
      return 'Demasiados intentos. Espera un momento e intenta de nuevo.';
    }
    return message || 'No pudimos completar la operación. Intenta de nuevo.';
  }

  /* ---------------------------------------------------------------------- */
  /*  Registro                                                              */
  /* ---------------------------------------------------------------------- */

  const registerForm = document.getElementById('registerForm');

  if (registerForm) {
    registerForm.addEventListener('submit', async (event) => {
      event.preventDefault();

      const usuario = document.getElementById('userName').value.trim();
      const correo = document.getElementById('email').value.trim().toLowerCase();
      const contrasena = document.getElementById('password').value;
      const repetirContrasena = document.getElementById('Repeat-password').value;

      if (usuario.length < 2) {
        alert('El nombre debe tener al menos 2 caracteres.');
        return;
      }
      if (contrasena !== repetirContrasena) {
        alert('Las contraseñas no coinciden.');
        return;
      }
      if (contrasena.length < 8) {
        alert('La contraseña debe tener al menos 8 caracteres.');
        return;
      }

      const boton = registerForm.querySelector('button[type="submit"]');

      try {
        boton.disabled = true;
        boton.textContent = 'Creando cuenta…';

        const { data, error } = await supabaseClient().auth.signUp({
          email: correo,
          password: contrasena,
          options: {
            data: { name: usuario },
            emailRedirectTo: `${window.location.origin}/login.html`,
          },
        });

        if (error) throw error;

        // Supabase oculta los correos ya registrados con un usuario sin identidades.
        if (
          Array.isArray(data.user && data.user.identities) &&
          data.user.identities.length === 0 &&
          !data.session
        ) {
          throw new Error('Ya existe una cuenta con ese correo.');
        }

        try {
          window.localStorage.removeItem(DEMO_TOKEN_KEY);
        } catch (error) {
          /* sin almacenamiento local */
        }

        if (data.session) {
          alert('¡Cuenta creada correctamente!');
          window.location.href = '/index.html';
        } else {
          alert(
            '¡Registro creado correctamente! Revisa tu correo para confirmar tu cuenta.'
          );
          window.location.href = '/login.html';
        }
      } catch (error) {
        console.error('Error al registrar:', error);
        alert('Error al registrarse: ' + authMessage(error));
      } finally {
        boton.disabled = false;
        boton.textContent = 'Crear Cuenta';
      }
    });
  }

  /* ---------------------------------------------------------------------- */
  /*  Inicio de sesión                                                      */
  /* ---------------------------------------------------------------------- */

  const loginForm = document.getElementById('loginForm');

  if (loginForm) {
    loginForm.addEventListener('submit', async (event) => {
      event.preventDefault();

      const correo = document.getElementById('loginUser').value.trim().toLowerCase();
      const contrasena = document.getElementById('loginPassword').value;
      const boton = loginForm.querySelector('button[type="submit"]');

      try {
        boton.disabled = true;
        boton.textContent = 'Iniciando sesión…';

        if (correo === DEMO_EMAIL) {
          // Cuenta demo: el API emite un token firmado, sin cookies ni memoria.
          const resultado = await window.TENZ.api('/api/auth/login', {
            method: 'POST',
            body: { email: correo, password: contrasena },
          });

          if (!resultado || !resultado.token) {
            throw new Error('El API no devolvió el token de la cuenta demo.');
          }

          try {
            window.localStorage.setItem(DEMO_TOKEN_KEY, resultado.token);
          } catch (error) {
            throw new Error('Tu navegador bloqueó el almacenamiento local.');
          }

          if (window.supabaseClient) {
            try {
              await window.supabaseClient.auth.signOut();
            } catch (error) {
              /* no había sesión de Supabase */
            }
          }
        } else {
          try {
            window.localStorage.removeItem(DEMO_TOKEN_KEY);
          } catch (error) {
            /* sin almacenamiento local */
          }

          const { error } = await supabaseClient().auth.signInWithPassword({
            email: correo,
            password: contrasena,
          });

          if (error) throw error;
        }

        window.location.href = '/index.html';
      } catch (error) {
        console.error('Error al iniciar sesión:', error);
        alert(authMessage(error));
      } finally {
        boton.disabled = false;
        boton.textContent = 'Iniciar Sesión';
      }
    });
  }
})();
