// ==========================================
// REGISTRO DE USUARIOS
// ==========================================

const registerForm = document.getElementById("registerForm");

if (registerForm) {
    registerForm.addEventListener("submit", async (event) => {
        event.preventDefault();

        const usuario = document.getElementById("userName").value.trim();
        const correo = document.getElementById("email").value.trim();
        const contraseña = document.getElementById("password").value;
        const repetirContraseña = document.getElementById("Repeat-password").value;

        // Validaciones
        if (usuario.length < 2) {
            alert("El nombre debe tener al menos 2 caracteres.");
            return;
        }

        if (contraseña !== repetirContraseña) {
            alert("Las contraseñas no coinciden.");
            return;
        }

        if (contraseña.length < 8) {
            alert("La contraseña debe tener al menos 8 caracteres.");
            return;
        }

        const boton = registerForm.querySelector('button[type="submit"]');

        try {
            boton.disabled = true;
            boton.textContent = "Creando cuenta...";

            const response = await fetch("/api/auth/register", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                credentials: "same-origin",
                body: JSON.stringify({
                    name: usuario,
                    email: correo,
                    password: contraseña
                })
            });

            const resultado = await response.json();

            if (!response.ok) {
                throw new Error(
                    resultado.error || "No se pudo crear la cuenta."
                );
            }

            if (resultado.requiresConfirmation) {
                alert(
                    "¡Registro creado correctamente! " +
                    "Revisa tu correo para confirmar tu cuenta."
                );
            } else {
                alert("¡Cuenta creada correctamente!");
            }

            window.location.href = "/login.html";

        } catch (error) {
            console.error("Error al registrar:", error);
            alert("Error al registrarse: " + error.message);

        } finally {
            boton.disabled = false;
            boton.textContent = "Crear Cuenta";
        }
    });
}



// ==========================================
// INICIO DE SESIÓN
// ==========================================


const loginForm = document.getElementById("loginForm");

if (loginForm) {
    loginForm.addEventListener("submit", async (event) => {
        event.preventDefault();

        const correo = document.getElementById("loginUser").value.trim();
        const contraseña = document.getElementById("loginPassword").value;

        const boton = loginForm.querySelector('button[type="submit"]');

        try {
            boton.disabled = true;
            boton.textContent = "Iniciando sesión...";

            const response = await fetch("/api/auth/login", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                credentials: "same-origin",
                body: JSON.stringify({
                    email: correo,
                    password: contraseña
                })
            });

            const resultado = await response.json();

            if (!response.ok) {
                throw new Error(resultado.error || "No se pudo iniciar sesión.");
            }

            window.location.href = "/index.html";

        } catch (error) {
            console.error("Error al iniciar sesión:", error);
            alert(error.message);

        } finally {
            boton.disabled = false;
            boton.textContent = "Iniciar Sesión";
        }
    });
}
