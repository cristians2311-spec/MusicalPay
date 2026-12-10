# Plan de acceso y recuperación

## 1. Correo y contraseña

- El formulario de inicio de sesión ofrece correo y contraseña con autocompletado. Google queda como respaldo durante la transición.
- El servidor comprueba el correo autorizado y el perfil activo del propietario. La activación de la contraseña se hace sobre el usuario existente de Supabase para conservar su identificador, agrupación y permisos.
- Pruebas de aceptación. Inicio con la cuenta autorizada, rechazo de credenciales incorrectas y de cuentas sin perfil activo, y cierre de sesión desde Configuración.

## 2. Códigos de recuperación

- Agregar **Configuración → Seguridad**. Después de verificar nuevamente la identidad, el propietario puede generar cinco códigos aleatorios. Se muestran una sola vez y quedan disponibles para imprimir o guardar.
- Conservar únicamente huellas criptográficas, limitar intentos en el servidor y registrar eventos sin incluir los códigos. Generar un nuevo juego invalida el anterior.
- **Olvidé mi contraseña** abre el formulario de recuperación por código. Tras verificar el código, permitir únicamente el cambio de contraseña. Coordinar el consumo de los códigos y la revocación de sesiones para que dos solicitudes simultáneas no permitan dos cambios y se pueda recuperar un cambio interrumpido.
- Verificar uso sin correo ni teléfono, rotación, reutilización, intentos simultáneos y caducidad del permiso para cambiar la contraseña.

## 3. Sesión recordada y desbloqueo con contraseña

- Ofrecer **Recordar este dispositivo** con un máximo inicial de siete días. Bloquear la aplicación tras diez minutos de inactividad. El bloqueo debe cubrir páginas privadas, peticiones de datos, formularios y descargas. El navegador también debe ocultar los datos que ya estaban en pantalla.
- Pedir la contraseña para desbloquear la sesión y conservar su vencimiento original.
- Validar el bloqueo, el desbloqueo, el vencimiento y el cierre de sesión en Chrome en el iPhone físico. Incluir pestañas abiertas y retorno desde segundo plano.
