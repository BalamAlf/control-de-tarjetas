# Guía visual de Tarjetas y finanzas personales

Capturas del código actual, generadas el 14 de diciembre de 2026 en un entorno de demostración. Todos los nombres, compras e importes que aparecen en las imágenes son ejemplos ficticios.

## Elegir el mes y consultar una persona

El selector de la cabecera define el mes de pago previsto. Pulsa una persona para ver cuánto le corresponde y cómo se distribuye entre sus tarjetas. Pulsa una tarjeta del detalle para abrir sus conceptos. **Compartir** prepara el resumen en imagen para enviarlo.

En este ejemplo, los cargos de todas las personas suman $3,000. La persona seleccionada tiene $2,000, repartidos entre BBVA Oro y AMEX.

![Personas y desglose por tarjeta con datos ficticios](images/guia/01-personas.webp)

## Ver todos los movimientos de una tarjeta

Abre **Tarjetas → Ver movimientos**. La ventana muestra el total del mes seleccionado, los conceptos incluidos y el subtotal de cada persona. Las secciones desplegables muestran los cargos que no aplican ese mes y los pendientes de revisar cuando existen.

El ejemplo de BBVA Oro suma $2,350. Se compone de $1,350 de una persona y $1,000 de otra.

![Movimientos mensuales de BBVA Oro agrupados por persona](images/guia/02-movimientos.webp)

Para comparar con un estado de cuenta, comprueba que sus cargos correspondan al mes seleccionado en la aplicación. **Revisar corte** permite anotar el importe del banco y ver la diferencia. **Marcar pagada al banco** actualiza el estado de esa tarjeta para ese mes.

## Corregir el calendario de una compra a MSI

1. En **Compras**, localiza la compra. También puedes abrirla desde el detalle del pago de una persona.
2. Pulsa **Recorrer MSI**.
3. Elige el **Primer mes correcto de pago**.
4. Revisa la fecha final y las cuotas de la vista previa.
5. Pulsa **Confirmar cambio**.

En el ejemplo se propone un calendario de seis cuotas de $900, desde enero hasta junio de 2027. La corrección desplaza el calendario completo y sus ajustes mensuales. Las compras importadas pasan a tener un calendario explícito desde el primer mes elegido.

![Vista previa para recorrer una compra a MSI](images/guia/03-recorrer-msi.webp)

**Editar mensualidad** permite indicar qué número de cuota corresponde a un mes de referencia. **No aplica este mes** excluye el cargo de ese periodo; para mover su calendario utiliza **Recorrer MSI**.

## Entender Finanzas

La sección **Finanzas** reúne tus ingresos, tus gastos personales y la parte que tienes asignada de los gastos compartidos. **Clasificar mis cargos** permite elegir su categoría. Las compras con tarjeta se toman de Tarjetas, utilizando la cuota correspondiente al mes.

![Resumen de Finanzas, categorías y avisos automáticos](images/guia/04-finanzas.webp)

El margen se calcula con los importes registrados:

**Ingresos confirmados − gastos y compromisos − depósitos netos del mes en ahorro y emergencia.**

En la captura, $25,000 − $5,140 − $500 = **$19,360** de margen. Los retiros de los fondos reducen los depósitos netos. Los saldos iniciales aportan al fondo acumulado y quedan fuera de ese descuento mensual.

**¿Qué puedo revisar este mes?** se actualiza al cambiar de mes o guardar datos. Muestra hasta tres avisos. Detecta aumentos en recurrentes con importes verificados en ambos meses y grupos de compras pequeñas en las categorías admitidas. Abre **Ver cargos** para consultar qué suma cada aviso.

Los indicadores de revisión permiten saber qué información del mes has comprobado. Cuando faltan datos, interpreta el resultado como parcial.

## Disponible en débito, ahorro y emergencia

En **Disponible en débito**, registra cada cuenta con el importe disponible para gastar y la fecha en que lo consultaste. Para modificarlo, pulsa **Actualizar saldo**. Excluye al capturarlo el dinero que ya reservaste si sigue dentro de esa misma cuenta.

En **Registrar movimiento** puedes elegir un saldo inicial, depósito o retiro de ahorro o emergencia, además de ingresos y gastos personales. El saldo inicial corresponde al dinero que ya tenías apartado.

![Saldo de débito y fondos de ahorro y emergencia](images/guia/05-saldos-fondos.webp)

La captura muestra $7,200 disponibles en débito, $3,500 de ahorro y $5,000 de emergencia. Cada cifra tiene su propia fecha o periodo de referencia. El margen de $19,360 de la captura anterior es el resultado del presupuesto mensual registrado.

## Usarlo desde el iPhone

La navegación se adapta a la parte inferior de la pantalla. Puedes elegir el mes, abrir una persona y registrar una compra. El enlace con **?nuevo=1** abre el formulario de Nueva compra después del acceso.

![Vista de Personas en una pantalla del tamaño de un iPhone](images/guia/06-iphone.webp)

## Conectar Muse o Polilla

La aplicación dispone de cuatro conexiones independientes:

| Conexión | Uso |
| --- | --- |
| Tarjetas Reader | Consultar personas, tarjetas, compras, cuotas y resúmenes. |
| Tarjetas Propuestas | Preparar compras normales o MSI. El propietario revisa y confirma la propuesta en la página. Las nuevas propuestas duran 12 horas. |
| Finanzas Reader | Consultar el resumen mensual, las categorías y los avisos. |
| Finanzas — Edición | Consultar movimientos y registrar o corregir ingresos, gastos personales, fondos y saldos de débito mediante instrucciones del titular. |

Muse aporta la conversación, la interpretación de voz y el canal de WhatsApp. Las APIs reciben las consultas o cambios autorizados y devuelven sus resultados.

Para conectar Finanzas — Edición, solicita un conector con su propio Bearer mediante el formulario seguro de Muse. Prueba **GET /connection** y **GET /state** antes del primer cambio. La guía técnica explica cómo obtener una revisión reciente y mantener el mismo identificador al reintentar una solicitud.

Después de un cambio desde otro dispositivo o asistente, pulsa **Actualizar Finanzas** en la página.

[Conexión de Muse y Tarjetas](MUSE.md) · [API de Finanzas y ejemplos](FINANCE-API.md) · [OpenAPI](finance-openapi.json)

## Dónde se guarda y cómo se actualiza

| Componente | Función | Cómo se actualiza |
| --- | --- | --- |
| Página en Netlify | Formularios, navegación y pantallas. | Publicar la versión de frontend. |
| Supabase | Compras, Finanzas, usuarios, permisos y APIs. | Los movimientos se guardan desde la página o la API autorizada. Las funciones y migraciones se despliegan aparte. |
| GitHub | Código, documentación e imágenes de esta guía. | Publicar los cambios en el repositorio. |

La publicación de código en GitHub y el despliegue de las funciones de Supabase son pasos distintos. La página muestra las funciones de la versión de frontend que esté publicada en Netlify.

[Respaldos y recuperación de datos](BACKUPS.md) · [Guía de Finanzas](FINANZAS.md) · [README del proyecto](../README.md)
