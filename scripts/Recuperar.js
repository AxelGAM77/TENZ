const formulario = document.getElementById("resetRequestForm");
const mensaje = document.getElementById("resetMessage");

formulario.addEventListener("submit", async (e) => {
    e.preventDefault();

    const email = document.getElementById("email").value.trim();
    const boton = formulario.querySelector('button[type="submit"]');

    mensaje.textContent = "";
    boton.disabled = true;
    boton.textContent = "Enviando...";

    try {
        const { error } = await window.supabaseClient.auth
            .resetPasswordForEmail(email, {
                redirectTo: `${window.location.origin}/Restablecer.html`
            });

        if (error) {
            throw error;
        }

        mensaje.textContent =
            "Si el correo está registrado, recibirás un enlace para restablecer tu contraseña.";

        formulario.reset();

    } catch (error) {
        console.error("Error al solicitar recuperación:", error);

        mensaje.textContent =
            "No se pudo enviar la solicitud. Intenta nuevamente.";

    } finally {
        boton.disabled = false;
        boton.textContent = "Enviar Correo";
    }
});
