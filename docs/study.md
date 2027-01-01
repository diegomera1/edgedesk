# EdgeDesk · guía para Diego

## Sigue una solicitud de principio a fin

1. En `worker/identity.ts` localiza el estado de autorización, la comprobación del código, el token de identidad y la sesión. El proveedor es una implementación local para practicar el flujo. Explica qué reemplazarías al conectar un proveedor externo.
2. En `worker/queries.ts` encuentra el predicado que convierte una membresía en una consulta. Comprueba la diferencia entre un cliente de otra organización y un segundo cliente de la misma organización.
3. Sigue un `PATCH` desde `src/Thread.tsx` hasta `worker/tickets.ts`. Dibuja dos cambios sobre una misma versión. La versión y el identificador de escritura evitan registrar una auditoría para el perdedor.
4. Lee el disparador en `migrations/0002_consistency.sql`. Solo ciertos eventos generan una fila de salida. La notificación lleva el identificador del evento, no el contenido del mensaje.
5. Comprueba cómo `worker/files.ts` localiza primero el ticket autorizado, luego la referencia del archivo y finalmente los bytes. Explica el caso de una caída entre R2 y D1.
6. En `src/App.tsx` y `src/Thread.tsx` revisa cómo se evita mezclar el borrador del cliente con una nota interna o una conversación diferente.

## Cambios que debes implementar tú

- Añade un filtro de casos urgentes sin asignar. Escribe pruebas para un administrador de la empresa A, un cliente de A y otro de B. El recuento debe coincidir con los resultados autorizados antes de aplicar el límite.
- Crea una regla que exija un comentario de cierre. Decide si el cambio de estado, el comentario y la notificación deben quedar en un lote. Documenta qué pasará al repetir la solicitud.
- Simula una interrupción de la cola mediante un doble de prueba. Comprueba que la fila de salida sigue pendiente y que la recuperación no genera dos correos.
- Abre ambos tickets 1048 en perfiles distintos. Explica por qué el número corto no sirve como mecanismo de autorización.

## Preguntas de entrevista

| Pregunta | Respuesta que conviene preparar |
| --- | --- |
| Why do you keep permissions out of KV? | La caché admite desfases. Las decisiones de acceso usan la membresía de la base y la identidad de sesión. |
| What if the HTTP response is lost? | Explica la clave de comando, la huella de creación, el reintento de un mensaje y la deduplicación por evento. |
| How do you stop a private note from reaching customers? | Autorización antes de escribir, filtro de lectura, exclusión del buzón y borradores separados. |
| What did you test with real services? | Se ejecutaron los bindings locales de Cloudflare y navegadores reales. La identidad y el envío de correo son simulaciones. |

## Ensayo en inglés

“Two companies can both have a ticket numbered 1048. A session resolves to a current membership, and the database query scopes each lookup to that organization. Even a valid attachment ID is useless without access to its parent ticket.”

Completa [el registro de revisión](AI-ASSISTANCE.md) con un cambio propio y una prueba que puedas explicar paso a paso.
