# Finanzas personales de Alonso y hogar

Primera versión: diagnóstico mensual. Fabiola participa exclusivamente mediante aportaciones al hogar y acuerdos de reparto. No se registran sus ingresos ni sus gastos privados.

## Uso

1. Abrir **Finanzas** junto al selector Tarjetas e iniciar sesión con la cuenta existente.
2. Confirmar el registro de Alonso en el directorio de tarjetas.
3. Abrir **Clasificar tarjetas**: elegir Personal, Hogar u Otra persona, categoría y, para Hogar, el porcentaje de Alonso. La parte restante corresponde a Fabiola. La clasificación pertenece al concepto y se usa en todos los meses de Finanzas; no cambia la compra original.
4. Registrar ingresos netos de Alonso, gastos fuera de tarjetas y aportaciones al hogar. Introducir fecha e importe reales; marcar Previsto cuando no esté confirmado.
5. Revisar el diagnóstico parcial y confirmar la cobertura del mes únicamente cuando corresponda.

La vista muestra los gastos personales de Alonso más la parte acordada de cada gasto del hogar. Los ingresos del resumen corresponden a Alonso.

## Débito, ahorro y emergencia

- **Disponible en débito** suma los últimos saldos capturados por cuenta y muestra la fecha de consulta. Anota únicamente el dinero disponible para gastar, descontando antes cualquier reserva que siga dentro de la cuenta. El selector del mes controla el presupuesto mensual y los fondos; el saldo de débito permanece visible como referencia.
- **Ahorro y emergencia** muestran el saldo registrado de cada fondo. Usa «Saldo inicial» para dinero apartado con anterioridad. Los depósitos y retiros confirmados del mes ajustan el margen.
- Captura y actualiza estos saldos en **Finanzas**. Polilla conserva las consultas y propuestas de compras de tarjetas.

Las aportaciones no acreditan quién pagó cada gasto. No hay seguimiento de reembolsos personales ni liquidación de saldos entre ambos. Los porcentajes expresan el reparto acordado.

## Reglas de cálculo

- Importe en centavos enteros; porcentaje en puntos básicos. La parte de Alonso se redondea al centavo más cercano. La parte restante es importe completo menos parte de Alonso.
- Las tarjetas se consultan mediante `report` y referencias al ID de compra, sin duplicarlas en el registro de Finanzas. Se usa únicamente la cuota o cargo del mes, no el importe completo de una compra MSI.
- Pagar una tarjeta al banco no genera otro gasto. Su estado pagada/pendiente no transforma un cargo previsto en un movimiento de caja confirmado.
- Ingresos previstos quedan fuera del margen. El margen es ingreso confirmado menos gastos y compromisos incluidos, no un saldo bancario conciliado.
- Compras de terceros no se incluyen automáticamente. Las no asignadas y las sin periodo confirmado se advierten; no se inventan fechas ni importes.
- No aplica este mes, finalizaciones y papelera de Tarjetas conservan las reglas existentes. Excluir una cuota no cancela la obligación ante el banco ni constituye ahorro.
- Las categorías ajustables son puntos de revisión, no recomendaciones automáticas de recorte ni ahorros conseguidos.

## Guardado y seguridad

`ct_finances` contiene un documento por propietario. RLS impide el acceso de otros dueños y de anónimos. La función de escritura usa SECURITY INVOKER, validación en servidor y revisión esperada. Una escritura desactualizada se rechaza; un reintento idéntico no duplica el movimiento.

No se extienden los permisos de Muse/Polilla: los conectores existentes siguen sin acceder a Finanzas. No se necesita otro usuario para Fabiola, otro proyecto de base de datos ni otra aplicación.

La actualización SQL está en `supabase/migrations/20261107040311_personal_household_finances.sql`, con versión emitida por el historial del entorno de ensayo. No ejecutar indiscriminadamente todos los archivos SQL antiguos sobre una base en uso. La CLI oficial no pudo iniciar por el acceso restringido a su carpeta de configuración; el esquema se comprobó en Postgres aislado y se instaló con la herramienta conectada de migraciones.

## Respaldos

Finanzas tiene descarga y recuperación independientes, identificadas con formato `ct-finances`, versión y dueño. La recuperación muestra cuántos registros faltan antes de aplicar; solo añade faltantes y conserva los registros existentes, incluidos los descartados. Rechaza archivos de otras cuentas y formatos incompatibles.

Un respaldo de Tarjetas no incluye Finanzas. Su restauración no borra ni reemplaza Finanzas. Para una copia completa, descargar ambos respaldos. El sistema no sustituye una copia descargada fuera de la aplicación.

## Alcance pendiente

Presupuestos por categoría, comparación entre meses completos, escenarios de ahorro, reservas anuales, cuentas y conciliación bancaria, automatización de Finanzas por voz e invitaciones a usuarios no forman parte de esta primera versión. La base inicial debe completarse con datos confirmados antes de personalizar recortes.

## Verificación

Pruebas de cálculo con datos ficticios: aportaciones sin duplicados, repartos exactos, exclusión de terceros, ingresos previstos, cobertura parcial y recuperación de respaldos. Pruebas de Postgres: aislamiento entre dueños, anónimo sin acceso, fechas y estructuras inválidas, revisiones y reintentos. Pruebas de navegador: registro, edición, descarte/restauración, clasificación, vistas, descarga/importación, conflictos, cierre de sesión y pantalla de iPhone.
