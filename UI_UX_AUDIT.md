# Auditoría UI/UX de CashGo

Se recorrió el router local con Chromium en 1440 y 390 px. El recorrido utilizó un negocio de demostración, bloqueó escrituras en las rutas auditadas y evitó las solicitudes de la API fuera del entorno local. La autenticación inicial utilizó el acceso de desarrollo. En pruebas específicas, las respuestas simuladas se limitaron al navegador.

## Indicadores y flujo en Movimientos

- Balance, Ventas totales y Egresos operativos ocupan la primera fila. Entradas, salidas, por cobrar y por pagar aparecen inmediatamente debajo. Todos quedan arriba de los filtros de período, la gráfica y el registro.
- La gráfica se construye con los registros de caja identificables que devuelve el backend, agrupados según la fecha de Bogotá. Tiene vista de entradas y salidas, flujo neto y cifras diarias accesibles. Se ofrece comparación de balance cuando el período anterior tiene actividad.
- Una venta a crédito se presenta como venta y solo aporta al flujo el importe cobrado en la venta. Los abonos posteriores figuran por separado. Se excluyen obligaciones pendientes y movimientos de inventario. Las transferencias y movimientos de reserva se consultan aparte.
- El backend conserva sus fórmulas. Sus saldos pendientes son actuales para todo el negocio. Existen casos en los que el balance incluye registros que la respuesta de listado no desglosa. La interfaz señala esta diferencia. El riesgo de duplicar documentos y asientos auxiliares cuando tienen fechas distintas está descrito en [la revisión financiera](docs/modernizacion.md).
- El rango personalizado admite validación de fechas, y los filtros activos de búsqueda y clasificación se pueden quitar. Los movimientos y transferencias abren detalle con su importe y medio de pago. El formulario presenta el tipo y un resumen antes de registrar. La descarga en Excel usa el reporte existente del servidor y sus criterios de exportación.

## Sistema de diseño

La base utiliza los tokens de `src/shared/styles/global.css`, la cabecera reutilizable de `WorkspaceVisual`, `RetailTableShell` y los paneles compartidos. Las vistas que comparten estos componentes reciben las mejoras de foco y espaciado. La navegación móvil oculta del teclado la barra lateral cerrada. Clientes y Proveedores usan los mismos accesos por sección. Las preferencias de movimiento reducido se conservan en los paneles e indicadores.

Administración CashGo usa el ancho disponible para la cabecera, el listado de empresas y la ficha comercial. La navegación de restaurante y la navegación genérica también usan todo el ancho del área principal, con los márgenes del contenedor común. Las pantallas públicas y los paneles flotantes conservan sus propios tamaños.

Se verificó el ancho y el desbordamiento horizontal de 17 rutas principales del comercio en 390, 768 y 1920 px. Se comprobó Configuraciones en negocios de restaurante y de navegación genérica en 390 y 1920 px, y Administración CashGo con datos simulados en 320 y 1920 px.

En `/platform-admin?tab=ai-usage`, solo los superadministradores consultan los eventos de IA registrados desde la activación. Los filtros cubren fecha, negocio y función. El panel muestra llamadas, tokens, respuestas locales y costos estimados. El registro conserva métricas de uso y omite el contenido de las consultas, archivos y transcripciones.

El Asistente CashGo admite grabaciones de hasta 20 segundos desde su panel. El audio se transcribe en una llamada que cuenta para los límites de IA existentes. El usuario revisa el texto antes de enviarlo y puede cancelar la grabación. Se verificaron la captura, la liberación del micrófono y el envío del texto en Chromium a 390 y 1440 px con el proveedor simulado.

## Hojas de cálculo

| Rutas | Archivo | Revisión |
| --- | --- | --- |
| `/products`, `/inventory` | Plantilla de productos | La hoja de instrucciones incluye el logo, el nombre del negocio y los tres tipos de producto. La hoja de datos mantiene los códigos como texto e incluye ejemplos y listas para tipo y unidad. Las variantes se agrupan por nombre de producto y se asignan al grupo existente si es único. Para medidas se conserva la unidad de venta del catálogo. Los archivos anteriores siguen admitidos. |
| `/inventory`, `/billing`, `/customers`, `/movements`, `/cash-register` | Inventario, facturación, cartera, balance, deudas y cierres de caja | Las descargas en Excel comparten cabecera, logo, filtros y filas alternadas. Los reportes usan los datos y filtros que entrega la API CSV. Cada columna conserva su tipo al abrir el archivo. |
| `/inventory` en panaderías | Cierre diario | El Excel formatea las cantidades como números, destaca la fila de totales y mantiene los filtros en las filas de productos. |

Si el logo está vacío o la imagen no carga, la cabecera conserva el nombre del negocio activo. El servidor aplica las reglas CORS que ya usa la API antes de servir imágenes públicas. Se validó la plantilla con un logo de prueba y se comprobó que vuelve a importar. Las pruebas de navegador comprobaron la descarga y los tipos de celda con respuestas aisladas de inventario, facturación, cartera, movimientos y cierres de caja. El cierre de panadería se probó en 390 px.

Se importaron los tres tipos desde la plantilla descargada en una base MySQL aislada, en 390 y 1440 px. Se verificaron la unidad y el precio del producto con medidas, el grupo compartido por dos variantes, el ajuste de stock al volver a importar y el rechazo de una carga incompleta sin guardar las demás filas. También se comprobó la carga con los encabezados anteriores.

## Rutas

La columna de verificación describe el recorrido de carga en ambas resoluciones. El recorrido revisó errores de JavaScript y desbordamiento horizontal del documento. Los flujos transaccionales requieren las pruebas específicas indicadas.

| Ruta | Chromium 1440 / 390 px | Revisión y alcance |
| --- | --- | --- |
| `/` | Redirección registrada | Redirección al ingreso o Inicio según la sesión. Se verificó con sesión de demostración. |
| `/auth` | Carga registrada | Entrada al producto. Se verificó acceso de desarrollo. Pendientes Google y código por correo. |
| `/restablecer-contrasena` | Carga registrada | Se verificó la entrada al formulario. Pendiente ciclo con correo de pruebas. |
| `/invitacion-empleado` | Carga registrada | Entrada sin token. Pendiente invitación válida de pruebas. |
| `/invitacion-propietario` | Carga registrada | Entrada sin token. Pendiente invitación válida de pruebas. |
| `/catalogo/cashgo-numeric-demo-1` | Carga registrada | Catálogo por comercio. Carrito, entrega y pedido cubiertos con API interceptada. |
| `/quote/cashgo-audit-invalid-link` | Carga registrada | Cotización pública por token. Se usó un enlace inválido. Pendiente enlace válido. |
| `/platform-admin` | Carga registrada | Se verificó el mensaje de acceso restringido con la cuenta de demostración. Pendientes operaciones con un administrador de plataforma autorizado. |
| `/dashboard` | Carga registrada | Cabecera y acciones del espacio operativo. Pendientes estados y permisos de otros comercios. |
| `/products` | Carga registrada | Se revisó el catálogo adaptable. Pendientes importación y edición persistente. |
| `/inventory` | Carga registrada | El resumen de existencias volvió encima del listado. Se verificó la vista adaptable. Pendientes conteos, stock y flujos por tipo de negocio. |
| `/inventory/purchase-orders` | Carga registrada | Se verificó la entrada a órdenes. Pendientes aprobaciones y recepción persistente. |
| `/sales` | Carga registrada | El resumen y los medios de pago volvieron encima del historial. Se verificó la vista adaptable. Pendientes devoluciones con datos aislados. |
| `/sales/new` | Carga registrada | Se verificó la entrada al POS adaptable. Pendientes otros tipos de negocio y pruebas con escáner físico. |
| `/sales/1` | Carga registrada | Se comprobó el estado de venta inexistente para este negocio. Pendientes cobros, correcciones y anulaciones. |
| `/deliveries` | Carga registrada | Se verificó el módulo en ambas resoluciones. Pendiente flujo de entrega completo. |
| `/movements` | Carga registrada | Indicadores arriba, gráfica, filtros, panel de detalle, creación y reporte. Ver validaciones específicas. |
| `/cash-register` | Carga registrada | Se revisó turno e historial. Pendientes apertura, cierre, arqueo y transferencias persistentes. |
| `/billing` | Carga registrada | El resumen de Facturación y la numeración aparecen encima del registro de documentos. Pendiente emisión, nota crédito y documentos reales en entorno autorizado. |
| `/quotes` | Carga registrada | Se verificó el listado. Pendiente flujo de cotización a venta. |
| `/quotes/new` | Carga registrada | Se verificaron las opciones de creación. |
| `/quotes/new/products` | Carga registrada | Se verificó la entrada al formulario por productos. |
| `/quotes/new/free` | Carga registrada | Se verificó la entrada al formulario libre. |
| `/expenses` | Carga registrada | Se revisaron los indicadores, filtros y listado adaptable. Pendientes pagos y anulaciones. |
| `/customers` | Carga registrada | Accesos directos al directorio, la cartera y la agenda. Pendientes abonos y consulta real de adquirentes. |
| `/suppliers` | Carga registrada | Accesos directos a buscar y al directorio. Pendientes compras y pagos persistentes. |
| `/employees` | Carga registrada | Se revisó el equipo y su distribución. Pendientes permisos e invitaciones válidas. |
| `/money` | Redirección registrada | Los perfiles genérico, restaurante y comercio excluyen esta ruta. La vista tiene botones sin acción asociada. |
| `/reports` | Carga registrada | Se verificó la vista de Estadísticas. Pendientes descargas y comparativas en otros conjuntos de datos. |
| `/settings` | Carga registrada | Se revisaron secciones y cabecera. Pendientes guardar preferencias y confirmar configuraciones fiscales en pruebas. |
| `/help` | Carga registrada | Se verificó la página de ayuda con la sesión de demostración. |
| `/terms` | Carga registrada | Se verificó el contenido legal en ambos tamaños. |
| `/privacy` | Carga registrada | Se verificó el contenido legal en ambos tamaños. |
| `/cashgo-audit-route-not-found` | Carga registrada | Se verificó la ruta de respaldo del router sin sesión. |

## Validaciones

- Playwright verificó el orden de los siete indicadores, una venta con cobro parcial y su abono, la exclusión de obligaciones e inventario, las cifras diarias, el detalle, el rango personalizado, la comparación y los filtros. El archivo descargado del reporte de balance se comprobó en otra prueba.
- Las rutas operativas se probaron a 390, 768 y 1366 px. Se verificó que el resumen de Ventas, Inventario y Facturación preceda a cada listado en las tres resoluciones. El control de desbordamiento móvil se ejecutó también a 320 px. Las pruebas del catálogo cubrieron el carrito y la creación de pedidos contra respuestas simuladas.
- Las dos pruebas de unidad del servicio de movimientos pasaron, incluido el caso cubierto de deduplicación de compras y caja. Se validó el foco de los accesos directos de Clientes y Proveedores en escritorio y móvil.
- Se guardaron capturas y resultados de cada recorrido en `/tmp/cashgo-ui-audit/before` y `/tmp/cashgo-ui-audit/after`. Incluyen archivos separados por ruta y ancho. Las capturas con datos de demostración en Movimientos están en `/tmp/cashgo-ui-audit/interactions`. Esos artefactos se mantienen fuera de Git.
- TypeScript, ESLint, compilación de producción y `git diff --check` se ejecutaron en el frontend. Vite conserva los avisos sobre anotaciones del paquete Zod.

## Alcance pendiente

Completar el recorrido por roles y tipos de negocio. Para `/money`, los perfiles disponibles excluyen la ruta y el flujo de datáfonos aún carece de acciones conectadas. Faltan los flujos que requieren invitaciones válidas, servicios externos, datos aislados de otro negocio o cambios persistentes de stock y caja. La aplicación no generó ventas, facturas electrónicas ni transacciones financieras reales durante esta auditoría.

## Segunda revisión de interfaces

Se volvieron a recorrer las 34 rutas de la tabla a 320, 390, 768 y 1440 px. La revisión amplió el recorrido a las pestañas de panadería (producción, merma, recetas, cierre y rentabilidad), las dos vistas alternativas de Estadísticas, Configuración fiscal, Impresión, los formularios de contraseña y código, y el sandbox de Alanube. Un segundo negocio de demostración de tipo minimercado permitió verificar las principales pantallas de operación con otra configuración. Las capturas se guardaron con las escrituras a la API bloqueadas.

| Área | Hallazgo y ajuste |
| --- | --- |
| Estadísticas | El encabezado usaba texto claro sobre un fondo claro. La variante visual ahora prevalece sobre el fondo predeterminado y el título y las pestañas recuperan contraste. |
| Cotizaciones | El ancho mínimo de la tabla recortaba el mensaje y la acción en móvil. Los estados de carga y lista vacía ocupan el ancho disponible. Con resultados, el listado presenta tarjetas etiquetadas en pantallas estrechas. |
| Crear cotización | Los campos de cantidad y precio se montaban dos veces en el formulario libre. Ahora tienen una sola ubicación y los controles de edición, búsqueda e impresión tienen nombres accesibles. Se retiró un botón sin acción que duplicaba el acceso a productos. |
| Facturación, Cotizaciones y Estadísticas | Los filtros de búsqueda, cliente, estado y fechas identifican su propósito ante lectores de pantalla cuando corresponden. |
| Navegación móvil | Al abrir el menú, el foco entra al panel y permanece dentro con Tab. Escape lo cierra y devuelve el foco al control que lo abrió. Los accesos flotantes a nueva venta, actividad y asistente se agrupan en un botón desplegable en pantallas estrechas. |
| Selectores con búsqueda | La lista calcula el espacio disponible arriba y abajo y ajusta su ancho a los límites del viewport. Conserva el retorno de foco al cerrar con Escape. |
| Detalle de venta | Con una venta válida del negocio de demostración se encontró que el ancho de la tabla recortaba el panel móvil. Las líneas se presentan como tarjetas con cantidad, precio y subtotal dentro del panel. |
| Inventario de panadería | Rentabilidad desbordaba a 320 px después de cargar las tarjetas de costos. La cuadrícula admite tarjetas del ancho disponible y el encabezado de cada tarjeta puede saltar de línea. |

El recorrido final registró 184 vistas en panadería, 44 en minimercado y cuatro capturas adicionales del detalle de una venta válida. No registró excepciones de JavaScript ni desbordamiento horizontal del documento. El recorrido de accesibilidad comprobó el nombre de botones, enlaces y controles de formulario visibles. No equivale a una certificación de accesibilidad. La ruta `/money` está declarada en el router, pero queda fuera de los perfiles de navegación actuales. La revisión confirmó su redirección con panadería y minimercado. La administración de plataforma conserva la pantalla restringida con la cuenta de demostración disponible.

- Evidencia visual inicial en `/tmp/cashgo-ui-audit/round2-before`. Revisión ampliada en `/tmp/cashgo-ui-audit/round2-verified`. Segundo negocio en `/tmp/cashgo-ui-audit/round2-retail`. Detalle de venta con registros en `/tmp/cashgo-ui-audit/round2-sale-detail` y `/tmp/cashgo-ui-audit/round2-sale-detail-final`.
- Permanecen pendientes la aceptación de invitaciones válidas, accesos con otros roles, Google y correo reales, y operaciones con un proveedor fiscal en producción. Las validaciones transaccionales de esta revisión utilizaron respuestas simuladas o lecturas de datos de demostración.

## Interfaces pendientes de intervención visual

Se revisaron las vistas públicas y operativas restantes que tenían estados o formularios pendientes de intervención. Las capturas se tomaron a 320, 768 y 1440 px con datos de demostración y respuestas de prueba.

| Interfaz | Ajuste | Verificación |
| --- | --- | --- |
| Cotización compartida | Encabezado y estados acordes con CashGo. Los productos aparecen como tarjetas etiquetadas en móvil. La fecha de vigencia muestra el mismo día elegido en el formulario. | Cotización disponible, respuesta aceptada, error recuperable y enlace inexistente con API interceptada. |
| Recuperación de contraseña | Usa la misma estructura que las invitaciones. Los dos campos permiten mostrar u ocultar su contenido. | Confirmación de contraseñas, aviso de error y guardado con respuesta simulada. |
| Invitación de empleado | Adopta la presentación común, retira el aviso de coincidencia al corregir el formulario y ofrece volver al ingreso desde un enlace inválido. | Enlace incompleto, formulario y activación con un correo de prueba. |
| Invitación de propietario | Adopta la presentación común para los estados de validación, formulario y acceso concedido. | Alta simulada y foco en la confirmación. |
| Administración de plataforma | Encabezado y tarjetas de acceso restringido o error. En móvil, seleccionar una empresa lleva al editor con foco de teclado. | Permiso y empresa simulados para comprobar búsqueda y acceso al editor. |
| Órdenes de compra | Cabecera de Abastecimiento, historial con filtros, acceso a todas las órdenes devueltas por la API y reintento cuando falla la carga. | Filtros comprobados con más de seis órdenes. El formulario de nueva orden sigue disponible. |
| Domicilios | Indicadores de pedidos en preparación y reparto arriba del tablero, con enlaces que desplazan el foco a cada etapa. | Navegación de etapa y diseño adaptable con el negocio de demostración. |

El recorrido final generó 33 capturas sin excepciones de JavaScript ni desbordamiento de página. Pasaron 12 pruebas seleccionadas de Playwright, además de TypeScript, ESLint y la compilación de producción. Las capturas iniciales están en `/tmp/cashgo-ui-audit/remaining-before` y las finales en `/tmp/cashgo-ui-audit/remaining-verified`. Se conserva la configuración de permisos y emisión. Los flujos con cuentas reales, proveedores externos y cambios persistentes de caja o inventario siguen pendientes de un entorno autorizado.

## Catálogo, gastos, equipo y operación diaria

Esta etapa se centró en las pantallas principales de gestión y sus paneles de trabajo. El recorrido revisó las vistas antes y después a 320, 768 y 1440 px. Las escrituras de las capturas se bloquearon mediante Playwright.

| Interfaz | Ajuste |
| --- | --- |
| Productos | El catálogo informa el total visible y permite quitar filtros de búsqueda, categoría y stock. El estado vacío ofrece restablecer el catálogo cuando hay filtros. Se conservaron la paginación y las acciones de edición. |
| Gastos | La búsqueda incluye el proveedor y los nombres de los medios de pago. Los filtros activos se pueden quitar uno por uno y las fechas cruzadas se señalan antes de mostrar resultados. El formulario separa el concepto de las notas opcionales y utiliza el campo ya admitido por la API. |
| Empleados | El filtro de rol se combina con búsqueda y estado de acceso. La lista distingue activación pendiente de falta de celular. Se ajustó el selector de roles del formulario para mostrar nombres largos en móvil. |
| Configuraciones | La cabecera usa el mismo ancho y alineación que Estadísticas. General, Facturación electrónica e Impresión usan el área de trabajo compartida. Facturación electrónica presenta dos columnas en escritorio y apila las tarjetas en móvil. Las pestañas se pueden abrir con enlaces como `/settings?tab=print`. |
| Caja | El encabezado permite ir al turno actual o al historial. El conteo muestra por medio de pago la diferencia calculada por el arqueo y marca los importes inválidos antes de confirmar. La regla existente exige valores contados no negativos. |
| Centro de ayuda | En móvil se puede seleccionar la categoría sin desplazamiento horizontal. Al elegir un tutorial, el foco pasa al reproductor y el desplazamiento respeta la preferencia de movimiento reducido. |

La segunda pasada de esta etapa verificó seis flujos específicos y cuatro comprobaciones de regresión con Playwright. La evidencia inicial está en `/tmp/cashgo-ui-audit/operations-before`, con la captura inicial de Ayuda en `/tmp/cashgo-ui-audit/round2-verified`. La evidencia final está en `/tmp/cashgo-ui-audit/operations-final`. Las pruebas del formulario de gastos interceptaron la escritura. La prueba de Caja llega a la revisión del arqueo y termina antes de confirmar el cierre.

## Fichas de contactos y carga masiva

| Ruta | Interfaz | Ajuste y comprobación |
| --- | --- | --- |
| `/customers` | Creación, edición y ficha | El nombre y los datos de contacto aparecen antes de la foto opcional. Las pestañas Resumen, Por cobrar, Abonos y Compras admiten flechas, Inicio y Fin, y tienen un panel etiquetado. Se verificó en el navegador la apertura, el cambio de pestaña y el recorrido del foco. |
| `/suppliers` | Creación, edición y ficha | Se agruparon identificación y contacto. El saldo por pagar y la última compra quedan arriba, seguidos del contacto y la actividad. Se verificaron el acceso al correo y las pestañas Compras, Por pagar y Pagos con el mismo componente de teclado. |
| `/products?mode=import` | Carga de catálogo | La interfaz indica Archivo, Vista previa y Resultado. La vista previa permite buscar por nombre, SKU o código de barras, muestra los resultados y conserva la importación del archivo completo. Se probaron archivos CSV y XLSX de dos filas, una búsqueda sin resultados y envíos interceptados que conservan ambas filas. |

Se tomaron 15 capturas iniciales y 15 finales a 320, 768 y 1440 px. Los recorridos finalizaron sin excepciones de JavaScript ni desbordamiento horizontal de la página. Evidencia en `/tmp/cashgo-ui-audit/management-before` y `/tmp/cashgo-ui-audit/management-final`. Pasaron seis pruebas de Playwright, TypeScript, ESLint, la compilación de producción y `git diff --check`. La persistencia se verificó en la etapa de MySQL aislado que aparece más abajo.

## Estadísticas y cotización interna

Antes del ajuste, Estadísticas sustituía con ceros la respuesta anterior durante la carga o ante un error. Además, mostraba un crecimiento de 100 % si el valor anterior era cero y el actual era positivo. Esto afecta la interpretación de la comparación. Los importes, los rangos consultados y las reglas de cálculo del backend quedan fuera de esta corrección de presentación.

En la ficha de cotización, los valores de cliente, empleado y fecha se superponían a sus etiquetas a 320 px. El panel de conversión distinguía el modo de pago solo por color y la ficha no mostraba el vínculo con la venta ya registrada.

| Ruta | Ajustes | Validación |
| --- | --- | --- |
| `/reports` | Los indicadores muestran una variación solo si existe una base positiva. La gráfica identifica las fechas de cada serie y omite la serie anterior si falta su detalle. El reporte ofrece un estado de carga y un reintento si falla. Los resultados de productos, gastos y empleados usan filas etiquetadas en móvil. | Ventas con y sin base comparable, recuperación tras error del servidor y navegación de pestañas. |
| `/quotes` | La ficha reúne número, estado, total y vigencia. Cliente, fecha y responsable tienen rótulos separados. Se muestran los productos, notas y condiciones, con descarga del documento y acceso a la venta convertida. El registro pagado o a crédito indica la opción seleccionada y asocia el error al cliente cuando es obligatorio. | Descarga de PDF simulado. Conversión a crédito en móvil y pagada por transferencia en escritorio con la API interceptada. Se verificó el acceso a la venta resultante. |

Capturas iniciales en `/tmp/cashgo-ui-audit/reports-quotes-before` y finales en `/tmp/cashgo-ui-audit/reports-quotes-verified`. La revisión usó 320, 390 y 1440 px y cubrió fichas con datos representativos. Quedan pendientes las validaciones con impresión física y roles adicionales. La conversión persistente se comprobó en la etapa siguiente. La descarga comprobada en esta etapa corresponde al PDF de cotización.

La pasada final produjo 12 capturas sin desbordamiento horizontal del documento ni excepciones de JavaScript. Pasaron siete pruebas seleccionadas de Playwright, TypeScript, ESLint, la compilación de producción y `git diff --check`. Se actualizaron los selectores de la prueba de Inicio y Movimientos para la estructura vigente.

## Conversión de cotizaciones con base aislada

La reproducción inicial con MySQL y el backend local mostró dos respuestas exitosas para la misma cotización al enviar dos conversiones simultáneas. El producto ficticio pasó de 12 a 8 unidades, aunque la cotización incluía solo dos. La respuesta inmediata también podía omitir la venta vinculada. La venta se escribía en una transacción distinta de la que marcaba la cotización convertida.

El backend ahora bloquea la fila de la cotización y guarda la venta, el movimiento de inventario y el vínculo en la misma transacción. Al repetir el caso concurrente, una solicitud creó la venta y la segunda recibió 400 por cotización ya convertida. Las existencias pasaron de 12 a 10 y la respuesta exitosa ya incluía el número de venta. La prueba de navegador también detectó que la API entregaba identificadores numéricos que el formulario esperaba como texto y que la copia de clientes podía quedar desactualizada al recargar. Se normalizaron los identificadores y la lista local se actualiza al volver a consultar el servidor.

| Ruta | Verificación y ajustes |
| --- | --- |
| `/quotes/new/products` y `/quotes` | El catálogo ofrece acceso directo al carrito en móvil, recuperación de búsquedas vacías y foco en el formulario al avanzar. Se separaron el importe y el botón final para evitar superposición. En 320 px se creó una cotización y se convirtió a crédito. En 1440 px se creó otra y se convirtió como pagada por transferencia. Ambas usaron dos unidades con total de $ 2.400, quedaron enlazadas a su venta y descontaron las existencias una sola vez. La cuenta por cobrar y el pago se comprobaron mediante la API real. |
| `/products?mode=import` | El resultado recibe el foco y los contadores se acomodan en pantallas estrechas. En 320 px un CSV creó un producto con cuatro unidades. En 1440 px un XLSX actualizó el mismo SKU a siete unidades. Se verificaron el inventario persistido y la identidad del producto. |

Se aplicaron las 101 migraciones en un contenedor MySQL dedicado a esta auditoría. La API de pruebas se ejecutó con notificaciones y emisión desactivadas. Se consultaron las tablas de facturación para las ventas de las cotizaciones y no se encontraron documentos asociados. Las pruebas persistentes requieren `CASHGO_ISOLATED_AUDIT=1` y una API de pruebas. Evidencia inicial y final del formulario en `/tmp/cashgo-ui-audit/isolated-before` y `/tmp/cashgo-ui-audit/isolated-verified`. Las capturas de las operaciones persistentes están en `/tmp/cashgo-isolated-complete`.

Quedan pendientes la impresión física, otros perfiles de acceso y las operaciones que requieran servicios externos.

Pasaron nueve pruebas de Playwright y 29 pruebas de unidad de los servicios. También pasaron TypeScript, ESLint de frontend, ESLint de los servicios modificados, las compilaciones de backend y frontend y `git diff --check`.

## Auditoría integral del 9 de diciembre de 2026

Se revisó el frontend `c856687` en Chromium con MySQL local aislado. Se recorrieron 33 rutas a 320, 390, 768 y 1440 px para un total de 132 vistas. El recorrido verificó la carga, los destinos de navegación, el desbordamiento horizontal del documento y las excepciones de JavaScript. Se analizaron 43 vistas con axe y se tomaron capturas en móvil, tablet y escritorio. Las respuestas de DIAN y los fallos de API se simularon para verificar sus estados. Las operaciones de las pruebas usaron la base de demostración.

### Hallazgos y orden de corrección

| Prioridad | Flujo | Evidencia | Criterio para darlo por resuelto |
| --- | --- | --- | --- |
| Alta | Caja y lector de barras | En el campo enfocado aparece `7701234567890`. Una pausa de 115 ms durante la lectura hace que Enter lance la búsqueda con `4567890` y el producto no se agregue. Pegar el código completo y pulsar Enter sí funciona. La escucha global captura Enter y puede usar su búfer parcial antes que el campo. | Con el buscador enfocado, resolver el valor completo ingresado. Probar escritura, pegado y lectura con pausas, y verificar que la canasta aumente una sola vez. [Lector](src/shared/barcode/use-hardware-barcode-scanner.ts#L47) |
| Alta | Caja y disponibilidad de factura electrónica | Con un HTTP 502 simulado en la consulta de disponibilidad, Caja muestra «Emisión desactivada para este negocio». El mensaje atribuye el problema a la configuración sin que se haya podido leer. | Distinguir verificación en curso, permiso desactivado y fallo temporal. Dar una forma de reintentar la comprobación y conservar la venta en curso. [Disponibilidad en Caja](src/modules/sales/hooks/use-checkout-invoice.ts#L19) |
| Alta | Facturación y recuperación de errores | Con HTTP 500 en el listado, el historial presenta «Todavía no hay comprobantes registrados» y carece de un botón de reintento. Se comprobó que Productos, Estadísticas y el catálogo de Caja sí dan reintento en la misma situación. | El historial muestra estados diferentes de carga, error y lista vacía. El error ofrece reintentar con los filtros actuales y el resumen evita mostrar totales de cero por falta de datos. [Historial](src/modules/billing/pages/BillingPage.tsx#L486) |
| Alta | Registro y consulta de documentos legales | Sin sesión, `/terms` y `/privacy` redirigen al ingreso en los tres tamaños. Con sesión, ambas páginas abren. El formulario de registro pide aceptar los términos en una casilla con texto. | Abrir los documentos desde el registro sin iniciar sesión y permitir volver al formulario con los datos ya escritos. [Rutas](src/routes/app-router.tsx#L363) [Registro](src/modules/auth/components/RegistrationWizard.tsx#L419) |
| Media | Contraste y lectura en operación | Axe señaló contraste insuficiente en nueve rutas a 390 px. Ejemplos reproducibles en el texto secundario de Inventario (4,02:1), las etiquetas de Abastecimiento (2,99:1) y el detalle de Movimientos (3,87:1). También se detectaron incidencias en Facturación, detalle de venta, cotización por productos, Clientes, Proveedores y Ayuda. | Ajustar los colores de texto secundario y badges con los tokens compartidos. Repetir la medición en filas, tarjetas y datos reales de demostración. [Inventario](src/modules/inventory/components/RetailInventoryWorkspace.module.css#L396) |
| Media | Lectores de pantalla y jerarquía | El contenedor compartido de notificaciones tiene un nombre ARIA en un elemento genérico. Las entradas de nueva cotización tampoco exponen un encabezado principal. Se observaron saltos de nivel en pantallas de Abastecimiento, Empleados y Proveedores. | Validar la semántica de notificaciones y dar un encabezado principal a cada vista de creación. Revisar anuncios, foco y orden de lectura con un lector de pantalla. [Notificaciones](src/shared/components/ui/ToastProvider.tsx#L184) [Nueva cotización](src/modules/quotes/pages/CreateQuotationPage.tsx#L54) |
| Media | Navegación y guía visual en móvil | En 390 px, el lanzador flotante se superpone visualmente a la tarjeta de alerta de stock. Se ve también sobre el borde de contenido en Estadísticas de escritorio. En Configuraciones, las pestañas ocupan dos filas antes del primer bloque. | Reservar espacio para las acciones flotantes, revisar que ninguna acción primaria quede debajo al tocar o desplazar y compactar pestañas de Configuraciones en teléfonos pequeños. |
| Media | Accesos por rol | Con una cuenta de cajero, POS y Caja abren normalmente. Al entrar por URL a Configuraciones o Empleados, se vuelve a Inicio sin explicación. Administración de Plataforma sí muestra una pantalla de acceso restringido. | Explicar por qué un enlace directo no se puede abrir y ofrecer volver a la pantalla de trabajo del usuario. [Control de rutas](src/routes/guards/ModuleAccessRoute.tsx) |
| Media | Movimiento reducido y estados de espera | La consulta DIAN conserva su texto y la respuesta al usar movimiento reducido. En la comprobación móvil, las dos animaciones CSS se desactivaron. El carrito también consulta esa preferencia. Catálogo público, documentos legales e Inventario incluyen desplazamientos suaves solicitados explícitamente desde JavaScript. | Aplicar la misma preferencia en los desplazamientos de JavaScript. Reutilizar el patrón de espera, resultado y recuperación para la verificación fiscal, la lectura del RUT y el asistente de IA. Mantener el mensaje visible y anunciado durante la espera. [Consulta DIAN](src/modules/customers/components/QuickCreateCustomerDrawer.module.css#L182) [Catálogo](src/modules/catalog/pages/PublicCatalogPage.tsx#L439) |

### Tratamiento de animaciones

| Situación | Patrón recomendado |
| --- | --- |
| Consultas a la DIAN, lectura del RUT y transcripción | Indicador indeterminado junto con el nombre de la operación. Mantener la zona activa y dejar visibles las acciones que pueden usarse durante la espera. Presentar el resultado o el reintento en la misma posición. |
| Carga de páginas, históricos y filtros | Estado de carga local donde aparecerán los datos. Si ya se cargó un resultado, conservarlo mientras se actualiza e indicar que la consulta sigue en curso. Mostrar una vista vacía cuando el servidor confirme que no hay resultados. |
| Cobro, cierre de caja, importación y guardado | Durante la escritura, indicar la acción específica en el control principal y prevenir envíos repetidos. Al finalizar, confirmar con el importe, número o resultado que permita al usuario verificar lo ocurrido. |
| Apertura de paneles, navegación y foco | Usar transiciones breves y conservar el destino del foco. Con movimiento reducido, el cambio visual puede ser inmediato y el mensaje debe conservarse. |

### Cobertura y alcance

- Las 132 vistas cargaron sin desbordamiento horizontal del documento ni excepciones de JavaScript. La inspección visual sí detectó superposiciones locales. El análisis de accesibilidad se limitó a las comprobaciones indicadas.
- Se recorrieron Inicio, Ventas, POS, Caja, Movimientos, Inventario, Abastecimiento, Productos, Facturación, Cotizaciones, Domicilios, Gastos, Clientes, Proveedores, Empleados, Estadísticas, Configuraciones, Ayuda, Administración y las pantallas públicas de acceso, invitación y catálogo. La ruta de dinero redirigió a Inicio para el perfil consultado. Términos y Privacidad también se abrieron con sesión.
- Con respuestas simuladas se verificaron los estados de carga, datos encontrados y sin datos de la consulta DIAN. En Configuraciones, POS, Productos y Estadísticas se comprobó el reintento ante un fallo de carga. El estado con movimiento reducido de la consulta DIAN se probó en móvil.
- La cuenta de cajero se probó con sesión local. En Administración se simuló el acceso de superadministrador y se verificó en 320 px el enfoque del editor de empresa al seleccionarla.
- Queda pendiente validar en dispositivos físicos el lector USB, la impresora y la cámara, y ampliar la revisión manual con lector de pantalla y Safari. La emisión fiscal, el envío real de invitaciones y los servicios de IA de producción quedaron fuera del entorno de prueba.
- Pasaron las 22 pruebas dirigidas de Playwright que cubrieron navegación y foco, adaptabilidad, RUT, consulta DIAN, cotizaciones, catálogo público, Estadísticas, cuentas e invitaciones simuladas.
- Se interrumpió la suite general tras registrar 12 pruebas exitosas y nueve fallidas. Quedaron una prueba interrumpida y 54 sin ejecutar. La suite reprodujo el fallo del escáner. Otros fallos surgieron en pruebas de Caja que buscan un menú que ya no aparece y en selectores ambiguos o desactualizados de ventas, Inventario, compras y Proveedores. Esas pruebas deben seguir el recorrido y los nombres accesibles actuales para volver a verificar cobros, cierres y devoluciones de principio a fin.
- El orden propuesto es corregir primero Caja y Facturación, abrir los enlaces legales del registro y después unificar contraste, estados, foco y animaciones. La evidencia de esta pasada está en `/tmp/cashgo-interface-audit.gdhV9j`.
