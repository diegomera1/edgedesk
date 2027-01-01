# EdgeDesk

**En desarrollo** · [English](README.md)

[Ver la demo local · 51 s](docs/demo.mp4) · [Subtítulos en español](docs/demo.es.vtt) · [English captions](docs/demo.en.vtt)

Mesa de soporte para dos empresas ficticias. Comparten la aplicación, pero cada una administra sus tickets, personas, archivos, auditoría y notificaciones. La demo se ejecuta en el entorno local de Cloudflare.

![Bandeja de recepción](docs/images/inbox.png)

## Recorrido técnico

![¿Quién puede abrir el ticket 1048?](docs/decision.es.svg)

Abre el mismo número en dos organizaciones. El Worker obtiene la membresía de la sesión y verifica el ticket antes de leer el adjunto. Repite la solicitud con una identidad de la otra empresa.

[Pruebas y resultados](docs/evidence.md) · [Guía de estudio](docs/study.md) · [Asistencia de IA](docs/AI-ASSISTANCE.md)

## Ejecutar

Instala Node 24 LTS. Usa una terminal en la raíz de este proyecto.

```sh
npm ci --ignore-scripts
npm run setup
npm run build
npm run dev
```

Abre [127.0.0.1:6212](http://127.0.0.1:6212). Elige **Morgan Ellis** en Kite Studio para ver el registro de actividad y la administración de usuarios. **Alex Díaz** atiende tickets. **Mila Brooks** solo ve sus propios casos y las respuestas públicas. Sal de la cuenta y entra a Tide Works. Busca el ticket 1048 y compara los contenidos.

El simulador usa sesiones revocables, estado, PKCE y tokens firmados. Las cuentas son seleccionables para probar permisos, sin validación de identidad real. Las notificaciones llegan a un buzón local. No se envían correos ni se crean servicios externos. Usa solo datos y documentos ficticios.

## Evidencia y aprendizaje

Con Chromium de Playwright o la ruta local configurada, ejecuta `npm run lint`, `npm test` y `npm run e2e`. Las pruebas arrancan otra instancia en el puerto 6412 con datos desechables. Se verifica aislamiento cruzado, adjuntos de R2, concurrencia, sesión y notificaciones. En local, el evento de recuperación puede dispararse de forma manual.

[Guía para Diego](docs/study.md) · [Evidencia](docs/evidence.md) · [Contrato](contract/openapi.yaml) · [Revisión de IA](docs/AI-ASSISTANCE.md)
