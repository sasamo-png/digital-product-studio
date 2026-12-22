# Digital Product Studio · uso y mantenimiento

## Para trabajar

En Windows abre **Digital Product Studio** en el escritorio. El acceso inicia un proceso Node minimizado y abre [el estudio](http://127.0.0.1:3320/). El QNAP almacena el trabajo. El proceso local conecta al NAS por HTTPS con un certificado específico. Cualquier usuario o programa con acceso local a este puerto puede utilizar el estudio. Usa esta modalidad en un ordenador personal de confianza. No publiques el puerto.

1. Abre Conexiones. OpenAI se configura en Ajustes y conserva la clave en el navegador hasta eliminarla. Las claves de OpenRouter y ElevenLabs duran la sesión de la pestaña. Nunca las escribas en el chat, los agentes ni la memoria.
2. Crea un producto en Productos y pulsa «Abrir en el estudio». Puedes seleccionar el agente, usar la memoria de marca y adjuntar una imagen o un PDF. Los agentes y la memoria se comparten en este espacio privado.
3. «Comparar» consulta de dos a cuatro modelos y cada consulta puede generar un cargo. Elige la respuesta que debe seguir en el contexto. «Razonar» selecciona GPT-5 mini cuando se parte de un modelo directo sin razonamiento. Los modelos de terceros dependen de la cuenta y de los formatos que admiten.
4. Para preparar un documento, usa PDF y después el botón PDF de la respuesta. Elige «Guardar como PDF» al imprimir. Código permite descargar el HTML. Por seguridad la vista previa estática bloquea los scripts. Revisa el código antes de ejecutarlo.
5. En «Más» están música, efectos, transcripción, cambio de voz, doblaje y estudio. Para voz puedes indicar el identificador de la voz que permite tu proveedor. El dictado usa la función del navegador. Usa solo voces y materiales para los que dispones de permiso.
6. La Biblioteca permite buscar conversaciones y medios. El chat temporal omite el guardado en el estudio. El proveedor sigue recibiendo la entrada. No presupone que el proveedor elimine sus propios registros.
7. Flujos permite ordenar hasta doce bloques. Se transmite el texto anterior y, cuando es compatible, la imagen inmediatamente anterior. El resultado de cada bloque se guarda por separado. El botón «En este navegador» utiliza las claves del navegador y requiere mantener la pestaña abierta. Para ejecutar sin ordenador, abre Flujos de trabajo en el NAS, revisa que indique «NAS en línea» y guarda las claves necesarias en «Claves para ejecución automática». El paso Plantilla funciona sin claves y sustituye {{fecha}} y {{hora}} por el instante programado en UTC. Todos los pasos de IA pueden generar cargos del proveedor.
8. En Recursos IA puedes buscar prompts, rellenar los campos entre corchetes, elegir agente y habilidad para el chat o añadir sus instrucciones a un paso. El catálogo es privado y se almacena en la base de cada instalación. Exporta el JSON como respaldo. Importar de nuevo omite las coincidencias de tipo, nombre y texto. Las fichas son instrucciones para el modelo y no instalan herramientas, conectores, cuentas, archivos de referencia ni permisos de Cosmos. Revisa las instrucciones antes de usarlas.

## Ejecución sin ordenador

En Vercel o en el NAS, abre Flujos de trabajo y define los pasos. Usa «Guardar y ejecutar en NAS» para pedir una ejecución inmediata. Si solo quieres programar el flujo, escoge una fecha en la hora local del navegador y pulsa «Guardar flujo». Un flujo guardado sin fecha queda como borrador. El botón «Ejecutar en NAS» de un flujo guardado permite lanzarlo sin cambiar su próximo turno.

El NAS mantiene la conexión saliente mediante HTTPS y suele consultar la cola cada 24 segundos. Procesa un flujo a la vez. Puedes cerrar la pestaña y apagar el ordenador. El NAS debe permanecer encendido, con Internet y acceso a Vercel. Si se pierde la conexión antes de la reserva, la ejecución espera a que se restablezca. El acceso a la app en la nube permite solicitar ejecuciones con cargo a las claves guardadas en el NAS. Mantén privada la contraseña de la app.

Los cambios del mismo flujo en ambas instalaciones se protegen por revisión. Para cancelar un envío inmediato aún pendiente utiliza «Cancelar envío al NAS». Eliminar un flujo o retirar una fecha evita turnos futuros. Un trabajo ya reservado puede terminar y consumir saldo. Si hay conflicto, vuelve a abrir el flujo desde la lista. Se puede consultar el historial en las dos instalaciones.

Se puede elegir una única ejecución o intervalos de 1, 24 o 168 horas. Los intervalos son fijos, así que la hora local puede cambiar con el horario de verano. Vacía la fecha y actualiza para detener futuras ejecuciones.

La reserva compartida avanza la programación e incluye una copia de los pasos en la misma escritura condicional en Vercel Blob. El NAS guarda una copia de los flujos en PostgreSQL, identifica cada turno por flujo y fecha y reintenta la entrega de los resultados si falta confirmación. El historial de los flujos locales anteriores al enlace queda en el NAS. Después de una desconexión se recupera un solo turno vencido. Un turno ya reservado no se reenvía si falla o se interrumpe, para evitar cargos duplicados. Tras 15 minutos sin actividad y al siguiente ciclo aparece como interrumpido. Comprueba el historial, la Biblioteca y los posibles cargos antes de repetir. El historial muestra las 30 últimas ejecuciones.

Las claves del ejecutor se cifran con AES-256-GCM y una clave independiente de 32 bytes representada por 64 caracteres hexadecimales en keys/automation. En una instalación nueva genera ese archivo con aleatoriedad criptográfica y restringe el acceso antes de iniciar el contenedor. Guárdalo aparte del respaldo de PostgreSQL. Si se pierde, hay que volver a configurar las claves. No se devuelve su contenido al navegador. La programación de IA requiere internet y saldo del proveedor.

## Capacidad y dependencias

La pantalla de inicio y las rutas de negocio comparten PostgreSQL. El estudio vuelve a leer la biblioteca al recuperar el foco y cada 30 segundos. Los cambios en un chat abierto se protegen por revisión. Ante un conflicto recarga la conversación desde Biblioteca. El módulo de productos requiere recargar para ver ediciones externas. La base del PC para desarrollo es independiente y no se vuelca al NAS.

- OpenAI atiende las herramientas originales y la generación directa de texto, PDF, código, imagen y voz. OpenRouter aporta el catálogo dinámico, chat multimodelo, imágenes y vídeo. ElevenLabs cubre audio y doblaje. Las suscripciones de otras aplicaciones no se transfieren. El catálogo no garantiza acceso a cada modelo.
- Se permiten adjuntos de hasta 11 MB en el QNAP y salidas multimedia de hasta 50 MB. Los originales de entrada se remiten al proveedor en la solicitud. La biblioteca guarda el resultado y el texto. El historial enviado al modelo se limita a los doce mensajes recientes que correspondan.
- Google requiere un cliente web de OAuth, las API habilitadas y un origen autorizado para la aplicación. Para el puente local registra el origen exacto http://127.0.0.1:3320. Guarda el ID público de cliente, sin secreto, como archivo de texto sin saltos en keys/google-client en el NAS y reinicia el servicio web. En Conexiones, elige una aplicación y autoriza. Se usa el token del navegador en memoria. Las operaciones de escritura se confirman de forma individual. Los conectores se accionan desde el formulario. No hay ejecución autónoma sobre Google. Gmail muestra extractos, Calendar consulta los siguientes quince eventos y Drive usa el ámbito drive.file.
- El Radar enlazado usa una cola privada en Vercel y un navegador incluido en el paquete NAS. El QNAP recoge las búsquedas por HTTPS y comunica progreso y resultados. El estudio guarda la última búsqueda y ejecuta una a la vez. Puedes cerrar la pestaña y recuperar el estado en Radar de Anuncios. Detener búsqueda libera el navegador al recibir la siguiente actualización.
- No hay plazo global ni límite de fichas para alcanzar el mínimo (50 por defecto). El lector solo consulta anuncios activos. Si Meta deja de añadir fichas, cambia de formato y, para la consulta mundial, de país. Si se agota la muestra, libera el navegador y vuelve a consultar con pausas de 1 a 15 minutos hasta alcanzar el mínimo o cancelar. Empieza cada pasada con recuentos nuevos para evitar acumular anuncios caducados. El resultado corresponde a una muestra, con deduplicación por identificador y agrupación por página o, si falta el ID, por nombre. El límite de envío puede reducir los medios incluidos en resultados muy grandes.
- La clasificación opcional con OpenAI requiere que la pestaña reciba el resultado. Las claves del usuario no se guardan en la cola. El modo sin emparejamiento permite configurar un microservicio JP Radar independiente mediante RADAR_URL y RADAR_SECRET.

## Despliegue del NAS

Configura la IPv4 privada del NAS en la variable `DPS_NAS_HOST` antes de usar Docker Compose. El puente de escritorio y los scripts de Windows también admiten un archivo local `release/keys/nas-host` con esa dirección en una línea. No lo subas a GitHub.

El archivo scripts/nas.yml reproduce la aplicación de Container Station. Se usa un volumen Docker para PostgreSQL, independiente de los paquetes. La carpeta compartida Container/digital-product-studio tiene dos subcarpetas. Restringe el acceso a administradores de confianza, especialmente la escritura en releases y la lectura de keys. No compartas esta carpeta con terceros.

- keys contiene los archivos password, postgres, automation, server.pem y server.key. Las contraseñas son independientes y aleatorias. El usuario web es studio. El escritorio usa la copia local en release/keys y comprueba el certificado. El certificado local es autofirmado. Antes de su vencimiento renueva el par en el NAS y el certificado de confianza del puente. No desactives la verificación TLS. Para acceso directo desde otros dispositivos configura un certificado de confianza o un proxy HTTPS privado.
- releases contiene start.sh, los paquetes Linux por huella SHA-256 y el archivo current con la versión elegida. Cada arranque verifica la huella y aplica las migraciones antes de servir. La base de datos no expone puertos a la red. El servidor web escucha en el puerto 33443 de la IP local del NAS.
- Haz una copia de PostgreSQL antes de modificar el esquema. Desde la consola de db se puede ejecutar `pg_dump -U studio -d studio -Fc -f /tmp/studio.dump`. Extrae el archivo y guárdalo fuera del contenedor en almacenamiento privado. Prueba la restauración en otra base. La actualización del código no crea copias de los datos.
- Para volver a una versión compatible, detén el puente de actualización, conserva una copia de current, escribe en current la huella del paquete anterior ya verificado y comprueba la salud. No se revierten cambios de esquema automáticamente. Mantén los paquetes anteriores hasta verificar la copia de seguridad.

## Sincronización con GitHub

El proceso de escritorio consulta origin/main cada cinco minutos con Git mientras esté abierto y tenga acceso a la red. Se requiere Git, Docker Desktop y permiso de escritura en la carpeta compartida. La sincronización solo actúa en la rama main limpia y en el repositorio previsto. Si tu copia local está adelantada o las historias difieren, conserva el trabajo local. No hace push. No envía datos, claves ni archivos de usuario a GitHub.

Cuando main avanza de forma lineal, el proceso actualiza la carpeta con fast-forward, compila el paquete de Docker y verifica la copia en el NAS. El servicio detecta el nuevo current y se reinicia. El puente comprueba /api/health y vuelve a apuntar al paquete previo si la versión no responde a tiempo. El registro local es release/sync.log. Quita o renombra release/deployed-main para suspender las actualizaciones. La rama main debe admitir únicamente código de confianza. El proceso no espera el resultado de GitHub Actions, así que protege main mediante revisiones y comprobaciones antes de integrar cambios.

Para desarrollar usa Node 22, Docker y Chrome. Desde una copia nueva prepara .env a partir de .env.example. No sobrescribas configuraciones existentes. El desarrollo sirve en 127.0.0.1:3319 y PostgreSQL de desarrollo en 127.0.0.1:55439.

```sh
npm ci
docker compose up -d --wait db
npm run db:migrate
npm run dev
```

Para validar el paquete desde el directorio del proyecto, ejecuta los siguientes comandos. Las pruebas usan un PostgreSQL desechable y un servidor aislado en el puerto 3321. Consumen el paquete creado con package:nas.

```sh
npm run check
npm run lint
npm audit
npm run package:nas
npm test
```

Para instalar manualmente ese paquete validado con el puente abierto, usa `node scripts/sync.cjs --publish`. La primera instalación requiere los archivos privados del NAS y `scripts/stage.ps1` con PowerShell 7. No se debe ejecutar para el uso diario.

## Vercel

En el proyecto de Vercel conectado a GitHub, abre **Deployments**, pulsa **Create Deployment** y selecciona `main` para desplegar la rama de producción. Comprueba antes el resultado de GitHub Actions. Los envíos a GitHub no despliegan automáticamente porque `vercel.json` desactiva esa opción. Conserva el proyecto y sus variables de producción, incluidas `STUDIO_PASSWORD`, `BLOB_STORE_ID` y `DPS_SYNC_SECRET`. El usuario de la aplicación es `studio`. La vinculación local del CLI en `.vercel/project.json` queda fuera de Git.

El perfil privado de Vercel usa un almacén Blob privado con BLOB_STORE_ID y autenticación de la plataforma. Cuando no hay DATABASE_URL, el script de compilación genera el cliente SQLite para ese entorno. Cada operación usa una copia temporal y las escrituras comprueban la versión del archivo. Es una copia independiente para un propietario, con límite de 64 MiB de base completa antes de comprimir. Los límites de petición y respuesta de Vercel pueden impedir archivos multimedia grandes. No conectar una base vacía esperando una migración automática de Blob. Guarda una copia antes de cambiar el esquema o el almacenamiento.

La programación compartida se almacena en el objeto privado `private/automations-v1.json`. El archivo `keys/cloud-sync` del NAS contiene un JSON con los campos `origin` (origen HTTPS del dominio de producción de Vercel, sin barra final) y `secret` (32 bytes aleatorios en hexadecimal). El valor de secret debe coincidir con el secreto de producción `DPS_SYNC_SECRET`. Para rotarlo, cambia los dos valores y despliega de nuevo Vercel. Se necesita un solo ejecutor NAS. No expongas los puertos del NAS en internet. Los indicadores de conexión son temporales. Una pérdida de la caché no borra el registro de flujos.

Se sincronizan las definiciones de los flujos creados tras el enlace, sus horarios, el estado y los resultados de los turnos del NAS. La definición conjunta se limita a 2,4 MB. El original multimedia queda en el NAS. Las salidas de hasta 2,7 MB en formato compatible se copian automáticamente a la biblioteca de Vercel si hay espacio. Las demás quedan disponibles en la biblioteca del NAS. Los chats ajenos a estos flujos, productos, memorias, sesiones y credenciales permanecen en cada instalación. La ejecución desde el navegador solo guarda resultados en esa instalación. Exportar e importar siguen disponibles para crear copias manuales opcionales.

El alojamiento personal depende de las cuotas del plan de Vercel. Si se interrumpe el servicio, revisa la conectividad, las cuotas y la última señal antes de volver a enviar un trabajo. Para ofrecer el producto a otros usuarios se necesitan cuentas separadas, aislamiento por usuario y cuotas.

## Auditoría y alcance

Se utilizaron la descripción [Acerca de Cosmos AI](https://appcosmosai.com/about), la navegación de la cuenta y los contratos públicos de los proveedores como referencia funcional. El código del estudio es propio. Se importaron 45 prompts, 65 habilidades y 43 agentes visibles del catálogo de Cosmos en las dos instalaciones privadas. Se verificaron los textos y los 60 ejemplos disponibles. Las categorías de los prompts se asignaron por tema. Las conversaciones, cuentas y archivos personales quedan fuera del catálogo.

Se comprobaron compilación en Windows y Linux, tipos, lint, auditoría de npm, migraciones, vistas móviles, autorización, revisiones, chat temporal, comparación, guardado de flujos, contratos simulados de proveedores y acceso cifrado al QNAP. Se comprobó que un registro de prueba sobrevivía a una actualización y después se retiró. La prueba de integración no acredita la facturación, el funcionamiento en todos los modelos del catálogo ni los permisos reales de Google.

La adaptación cubre las herramientas principales. No replica la formación de pago, la galería de la comunidad, los planes de créditos, el historial personal de Cosmos ni su selección automática de modelos. El dictado y la lectura en voz alta son independientes. La programación se ejecuta en el NAS. La vista de código es estática.
