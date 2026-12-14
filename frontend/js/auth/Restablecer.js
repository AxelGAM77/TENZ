
const formulario = document.getElementById("resetPasswordForm");
const password = document.getElementById("password");
const repetirPassword = document.getElementById("Repeat-password");
const mensaje = document.getElementById("resetMessage");

const boton = formulario.querySelector('button[type="submit"]');

let sesionRecuperacionValida = false;

// Detectar cuando Supabase recibe el enlace de recuperación.
const { data: authListener } =
    window.supabaseClient.auth.onAuthStateChange(
        (event, session) => {

            if (event === "PASSWORD_RECOVERY" && session) {
                sesionRecuperacionValida = true;
                boton.disabled = false;

                mensaje.textContent =
                    "Enlace válido. Ya puedes establecer tu nueva contraseña.";
            }
        }
    );

// Comprobar si existe una sesión válida.
async function comprobarSesion() {
    try {
        const { data, error } =
            await window.supabaseClient.auth.getSession();

        if (error) throw error;

        if (data.session) {
            sesionRecuperacionValida = true;
            boton.disabled = false;

            mensaje.textContent =
                "Ya puedes establecer tu nueva contraseña.";

        } else {
            mensaje.textContent =
                "No hay una sesión de recuperación válida. Solicita un nuevo correo.";

            boton.disabled = true;
        }

    } catch (error) {
        console.error(error);

        mensaje.textContent =
            "No se pudo verificar el enlace de recuperación.";

        boton.disabled = true;
    }
}

comprobarSesion();

// Procesar el cambio de contraseña.
formulario.addEventListener("submit", async (e) => {
    e.preventDefault();

    const nuevaPassword = password.value;
    const confirmarPassword = repetirPassword.value;

    mensaje.textContent = "";

    if (nuevaPassword.length < 8) {
        mensaje.textContent =
            "La contraseña debe tener al menos 8 caracteres.";
        return;
    }

    if (nuevaPassword !== confirmarPassword) {
        mensaje.textContent =
            "Las contraseñas no coinciden.";
        return;
    }

    if (!sesionRecuperacionValida) {
        mensaje.textContent =
            "Tu enlace no es válido o ha expirado. Solicita uno nuevo.";
        return;
    }

    boton.disabled = true;
    boton.textContent = "Actualizando...";

    try {
        const { error } =
            await window.supabaseClient.auth.updateUser({
                password: nuevaPassword
            });

        if (error) throw error;

        mensaje.textContent =
            "¡Contraseña actualizada correctamente! Redirigiendo al inicio de sesión...";

        formulario.reset();

        await window.supabaseClient.auth.signOut();

        setTimeout(() => {
            window.location.href = "/login.html";
        }, 2500);

    } catch (error) {
        console.error("Error al actualizar contraseña:", error);

        mensaje.textContent =
            error.message || "No se pudo actualizar la contraseña.";

    } finally {
        boton.disabled = false;
        boton.textContent = "Cambiar Contraseña";
    }
});