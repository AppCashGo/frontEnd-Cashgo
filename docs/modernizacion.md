# Modernización de CashGo

## Inventario de la plataforma

El frontend usa React, TypeScript, React Router, CSS Modules, TanStack Query y Zustand. El router carga las vistas por módulo y el layout del negocio adapta la navegación al tipo de comercio, al rol y al plan. Los servicios HTTP adjuntan el negocio activo a las solicitudes que lo requieren. NestJS y Prisma implementan las operaciones y el acceso a datos. La revisión inicial comprobó el uso de controles de autenticación y rol en los controladores de ventas, inventario y facturación. Cada módulo aún requiere una verificación completa de permisos y operaciones.

| Área | Rutas y flujos identificados | Estado |
| --- | --- | --- |
| Acceso y activación | Inicio de sesión, registro, restablecimiento, invitaciones de propietario y empleado, puesta en marcha del negocio | Inventariados. Pendiente revisar formularios, recuperación y onboarding con diferentes roles. |
| Operación | Inicio, ventas, POS, detalle de venta, caja, movimientos, gastos y domicilios | Inicio, ventas y navegación de movimientos intervenidos. POS de comercio modernizado en la etapa anterior. Pendiente revisar la caja completa, gastos, domicilios y los POS de otros tipos de negocio. |
| Inventario y abastecimiento | Inventario, productos, categorías, órdenes, compras, proveedores y operación de panadería | Acciones de inventario y teclado del lector intervenidos. Órdenes y vistas de panadería incluidas en la comprobación adaptable. Pendiente revisar edición de productos, conteos, recepción, devoluciones e importación. |
| Clientes y equipo | Clientes, cartera, proveedores, empleados, roles e invitaciones | Reciben los cambios de layout, paneles y controles compartidos donde se usan. Pendiente revisar cada flujo de principio a fin. |
| Finanzas e integraciones | Facturación, notas crédito, reportes, estadísticas, cotizaciones, métodos de pago | Resumen fiscal, acciones móviles y vista previa de documentos de prueba de Facturación intervenidos. Pendiente recorrer cada flujo fiscal y financiero, incluida la configuración por negocio y la validación con proveedores en un entorno autorizado. |
| Administración | Configuraciones, perfil, suscripciones, planes, negocios, notificaciones y administración general | Inventariados. Pendiente probar roles, estados comerciales y cambio de negocio. |
| Interfaces públicas | Catálogo por comercio, carrito, cotización compartida, ayuda, términos y privacidad | Rutas inventariadas. Se corrigió la carga del catálogo cuando la respuesta omite calificaciones o configuración de pago manual. El carrito público se incluye en las pruebas de navegación y pantalla. Pendiente revisión de todos los estados públicos y seguimientos de pedidos. |

## Cambios de esta etapa

- El espacio autenticado ofrece un acceso «Ir al contenido» por teclado. El layout de comercio comparte el punto principal de navegación con el resto de la aplicación.
- Los paneles y confirmaciones compartidos administran el foco inicial, el recorrido con Tab y el regreso al control que abrió el panel. Escape respeta la confirmación de descarte y el estado de una operación en curso. Los selectores con búsqueda conservan su manejo de Escape dentro de un panel.
- Los tokens compartidos definen el encabezado de las vistas operativas y la curva de movimiento. Inicio, Ventas y POS utilizan esta base. Los estados de actualización de las tablas compartidas se anuncian mientras las solicitudes siguen en curso.
- Inicio prioriza registrar una venta, reponer inventario y cobrar pendientes. El resumen del negocio aparece antes de la lista de puesta en marcha.
- Ventas prioriza el historial, permite limpiar los filtros conservando el período y mantiene los controles de detalle en la vista de tarjetas.
- Inventario organiza las acciones frecuentes en una cuadrícula en pantallas estrechas. Un Enter ya consumido por el lector conserva una sola ejecución.
- Movimientos muestra un control de vistas con la selección visible. Facturación presenta la numeración y resolución antes de los listados, con acciones e indicadores compactos para móvil.
- El detalle de Alanube abre el PDF de la factura y de sus notas crédito dentro del panel. La vista previa utiliza el ZIP protegido que ya sirve CashGo. La descarga original sigue disponible.
- En el catálogo público, una respuesta sin calificaciones conserva el catálogo visible. La ausencia de configuración de pago manual mantiene ese medio desactivado.
- Las pruebas cubren foco y confirmaciones anidadas, teclado del POS, filtros del historial, rutas adaptables, la entrada correcta al formulario de órdenes, el carrito público y la vista previa de los documentos de prueba.

## Rediseño de las vistas operativas

- La barra superior indica el comercio y el módulo activo en las rutas del espacio autenticado.
- Inicio agrupa ventas y cobros, estado del negocio y acciones diarias. Ventas ubica el resumen del período y los medios de pago arriba del historial en todas las resoluciones.
- Inventario presenta el resumen encima de las existencias, con accesos directos a la operación de panadería cuando corresponde. Movimientos agrupa el registro y separa el resumen del período. Caja muestra el turno junto al historial de cierres en pantallas amplias.
- Facturación separa Documentos y Pruebas de Alanube. El detalle de prueba tiene vistas de Factura y Notas crédito y devoluciones. La acción principal «Ver factura» abre su PDF y permanece disponible desde las dos vistas.

## Orden de las siguientes etapas

1. Terminar la revisión operativa de caja, gastos, inventario y abastecimiento, incluidos los movimientos que modifican saldos o stock.
2. Revisar clientes y cartera, proveedores, equipo y configuración. Validar el cambio entre negocios con cuentas autorizadas de pruebas. La revisión estática encontró consultas con claves compartidas que se invalidan al cambiar de negocio. Falta verificar la visualización durante la transición. Un cambio en la estrategia de caché multiempresa requiere una decisión explícita sobre su alcance.
3. Recorrer facturación, notas crédito, cotizaciones y reportes con los estados y permisos correspondientes. Mantener desactivada la emisión real durante las validaciones.
4. Completar acceso, onboarding, administración general, planes, perfil, notificaciones, variantes de POS y flujos públicos. Verificar cada familia en escritorio, móvil y con teclado.

Los cambios de esta etapa pertenecen al frontend local. Las comprobaciones del servidor, DIAN y pasarelas corresponden a etapas de validación independientes.

## Revisión financiera de Movimientos

- `salesTotal` suma las ventas registradas del período, incluidas las ventas a crédito. El balance existente usa los pagos de esas ventas, los abonos a cartera y los movimientos efectivos por separado.
- `expensesTotal` representa egresos operativos pagados e incluye compras pagadas a proveedores. Los abonos a préstamos afectan el flujo de efectivo, pero el backend los excluye del indicador de egresos operativos. Los saldos de cartera y obligaciones se calculan para todo el negocio al momento de consultar.
- Las transferencias internas entre medios se guardan por separado. La pestaña de transferencias también incluye otros movimientos de reserva, como pagos a proveedores y reintegros. Esa lista no se debe sumar nuevamente al flujo.
- Se detectó un riesgo de doble contabilización al consultar fechas distintas para un gasto o financiamiento y su asiento auxiliar de caja. La exclusión anterior comparaba los IDs de documentos encontrados en el rango. Queda pendiente reproducir el caso con datos de prueba y decidir el tratamiento de los vínculos que cruzan el límite del rango. Se conservó el cálculo original del backend.
- Para conservar la conciliación con el balance, la serie temporal mantiene las fechas operativas vigentes. Los pagos originales de una venta se atribuyen a su fecha de venta, los abonos a cartera a su fecha de registro. Conviene verificar cómo deben tratarse las ventas retroactivas, la fecha de pago de gastos y las conciliaciones de reserva antes de cambiar la base temporal.
